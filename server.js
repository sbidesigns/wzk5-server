// server.js — Colyseus multiplayer server for WZK5
// Deploy to Railway/Fly.io/Render. Client connects from https://sbidesigns.github.io/wzk5/
//
// Rooms:
//   lobby — pre-game chat + matchmaking
//   race  — authoritative 60Hz physics, 20Hz state patches, 8-16 players
//   hub   — MMO open world, interest-managed, 50 players per shard

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { Server } = require('colyseus');
import { createServer } from 'http';
import express from 'express';
import cors from 'cors';
import { RaceRoom } from './rooms/RaceRoom.js';
import { LobbyRoom } from './rooms/LobbyRoom.js';
import { HubRoom } from './rooms/HubRoom.js';
import { PersistenceService } from './services/PersistenceService.js';

const app = express();
const httpServer = createServer(app);
const port = process.env.PORT || 8080;

// CORS — allow the GitHub Pages client to connect
const CLIENT_ORIGINS = (process.env.CLIENT_ORIGINS || 'https://sbidesigns.github.io,http://localhost:7860,http://127.0.0.1:7860').split(',');
app.use(cors({ origin: CLIENT_ORIGINS, credentials: true }));
app.use(express.json());

// Redis persistence (optional — graceful fallback if no REDIS_URL)
let persistence = null;
if (process.env.REDIS_URL) {
  try {
    persistence = new PersistenceService(process.env.REDIS_URL);
    console.log('[WZK5 Server] Redis persistence enabled');
  } catch (e) {
    console.warn('[WZK5 Server] Redis init failed, continuing without persistence:', e.message);
  }
}

// Colyseus server
const gameServer = new Server({
  server: httpServer,
  express: app
});

// Define rooms
gameServer.define('lobby', LobbyRoom);
gameServer.define('race', RaceRoom);
gameServer.define('hub', HubRoom);

// Inject persistence into rooms that need it
if (persistence) {
  gameServer.onShutdown(() => persistence.disconnect());
}

// HTTP endpoints
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    rooms: gameServer.rooms?.size || 0,
    persistence: !!persistence,
    version: '1.0.0'
  });
});

app.post('/matchmake', async (req, res) => {
  const { mode, track, region, playerId, name } = req.body || {};
  // Find existing race room with available slots matching prefs
  // For now: create a new room (in production, query existing rooms first)
  try {
    const room = await gameServer.createRoom('race', {
      trackId: track || 'downtown',
      modeId: mode || 'circuit',
      createdBy: playerId,
      createdAt: Date.now()
    });
    res.json({ roomId: room.roomId, sessionId: room.sessionId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/rooms', async (req, res) => {
  // List available rooms
  try {
    const rooms = await gameServer.matchMaker.query({});
    res.json({ rooms: rooms.map(r => ({ roomId: r.roomId, name: r.name, clients: r.clients, maxClients: r.maxClients })) });
  } catch (e) {
    res.json({ rooms: [] });
  }
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('[WZK5 Server] SIGTERM received, shutting down...');
  await gameServer.gracefullyShutdown(false);
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('[WZK5 Server] SIGINT received, shutting down...');
  await gameServer.gracefullyShutdown(false);
  process.exit(0);
});

// Start server
gameServer.listen(port).then(() => {
  console.log(`[WZK5 Server] Listening on port ${port}`);
  console.log(`[WZK5 Server] Client origins: ${CLIENT_ORIGINS.join(', ')}`);
  console.log(`[WZK5 Server] Rooms: lobby, race, hub`);
  console.log(`[WZK5 Server] Health: http://localhost:${port}/health`);
  console.log(`[WZK5 Server] WebSocket: ws://localhost:${port}`);
});

export { gameServer };
