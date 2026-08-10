# WZK5 Server — Multiplayer Backend

Colyseus-based authoritative server for [Warzone Kart (wzk5)](https://github.com/sbidesigns/wzk5).

**Live client:** https://sbidesigns.github.io/wzk5/

## Quick Deploy (pick one)

### Railway (recommended — easiest)

1. Go to https://railway.app/new
2. Connect your GitHub, select `sbidesigns/wzk5-server`
3. Railway auto-detects `railway.json` — just click **Deploy**
4. Wait ~2 min for build + start
5. Copy the Railway URL (e.g. `wzk5-server-production.up.railway.app`)
6. Set environment variable `CLIENT_ORIGINS=https://sbidesigns.github.io` in Railway dashboard
7. Done — server is live

### Fly.io

```bash
npm install -g flyctl
flyctl auth login
cd wzk5-server
flyctl launch --image node:18-alpine
# Follow prompts, accept defaults
flyctl deploy
flyctl apps open
```

### Render

1. Go to https://dashboard.render.com/select-repo?type=web
2. Connect GitHub, select `sbidesigns/wzk5-server`
3. Render auto-detects `render.yaml` — accept defaults
4. Click **Create Web Service**
5. Wait ~3 min for build + deploy
6. Copy the Render URL (e.g. `wzk5-server.onrender.com`)

### Docker (any host)

```bash
docker build -t wzk5-server .
docker run -p 8080:8080 -e CLIENT_ORIGINS=https://sbidesigns.github.io wzk5-server
```

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `PORT` | no | `8080` | Server listen port |
| `CLIENT_ORIGINS` | yes | `https://sbidesigns.github.io,http://localhost:7860` | Comma-separated allowed client origins (CORS) |
| `REDIS_URL` | no | none | Redis connection string for MMO persistence (optional — server runs without it) |

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Health check — returns uptime, room count, persistence status |
| GET | `/rooms` | List active game rooms |
| POST | `/matchmake` | Request matchmaking — body: `{mode, track, playerId, name}` → returns `{roomId}` |
| WS | `/` | WebSocket upgrade for Colyseus client (`client.join('race')`) |

## Rooms

### `lobby` — Pre-game Lobby
- Up to 100 clients
- Chat, matchmaking queue, friend invites

### `race` — Authoritative Race
- 8-16 players per room
- 60Hz physics simulation (server-authoritative)
- 20Hz state patches to clients
- Client-side prediction with server reconciliation
- Input buffering (60 frames for rollback)
- Countdown sequence (3-2-1-GO)
- Lap/checkpoint tracking, race end detection, results broadcast

### `hub` — MMO Hub World
- 50 players per shard (auto-shard for 100+)
- Interest management: players only see others within 100m radius
- Spatial chat: messages only seen within 20m
- 10Hz patch rate (lower than race for performance)
- Redis-backed persistence (if `REDIS_URL` set)

## Wire the Client

After deploying, update the client to point to your server URL.

In `wzk5/network/NetworkManager.js`, find the constructor and change the default:

```js
// Before
this.config = {
  serverUrl: config.serverUrl || 'ws://localhost:8080',
  ...
};

// After (replace with your Railway URL)
this.config = {
  serverUrl: config.serverUrl || 'wss://wzk5-server-production.up.railway.app',
  ...
};
```

Or set it at runtime — the client reads from `config/game.config.json` if you add a `network.serverUrl` field there:

```json
{
  "network": {
    "serverUrl": "wss://wzk5-server-production.up.railway.app"
  }
}
```

Then commit + push to `wzk5` — GitHub Pages auto-redeploys.

## Local Development

```bash
cd wzk5-server
npm install
npm start
# Server runs on http://localhost:8080
# Health: http://localhost:8080/health
```

For local client + server, run both:
- Server: `npm start` in `wzk5-server/`
- Client: `python3 -m http.server 7860` in `wzk5/`
- Client connects to `ws://localhost:8080` by default

## Redis (optional — for MMO persistence)

The server runs fine without Redis (uses in-memory state). For MMO hub world persistence across server restarts:

1. **Railway:** Add Redis plugin → copy `REDIS_URL` → set as env var
2. **Fly.io:** `flyctl redis create` → set `REDIS_URL` env var
3. **Render:** Create Redis instance → copy internal URL → set `REDIS_URL`
4. **Local:** `docker run -p 6379:6379 redis` → set `REDIS_URL=redis://localhost:6379`

Redis stores:
- Player state (level, XP, currency, equipped parts, position in hub)
- Leaderboards (sorted sets per track+mode)
- Friend lists (sets per player)
- Online player tracking
- Shard assignments (consistent hashing)

## Architecture

```
wzk5-server/
├── server.js                    # Entry point, Express + Colyseus setup
├── package.json                 # Dependencies + scripts
├── railway.json                 # Railway deploy config
├── fly.toml                     # Fly.io deploy config
├── render.yaml                  # Render deploy config
├── Dockerfile                   # Docker image (any host)
├── rooms/
│   ├── RaceRoom.js              # Authoritative race (60Hz physics, 20Hz patches)
│   ├── LobbyRoom.js             # Pre-game lobby, matchmaking, chat
│   └── HubRoom.js               # MMO hub (interest-managed, spatial chat)
├── schemas/
│   └── RaceState.js             # Colyseus schema (auto-synced to clients)
└── services/
    └── PersistenceService.js    # Redis wrapper (hydrate, write-through, leaderboards)
```

## Client-Server Protocol

### Client → Server Messages
- `input` — `{throttle, brake, steer, drift, item, sequence}` (60Hz)
- `ready` — player finished loading, ready to race
- `item` — `{itemId, targetId}` use an item
- `move` — `{x, y, z, rx, ry, rz, rw}` (hub only, position update)

### Server → Client Messages
- `countdown` — `{value: 3|2|1|0}` (0 = GO)
- `itemUsed` — `{playerId, itemId, targetId, timestamp}`
- `raceEnd` — `{results: [...]}`
- `chat` — `{playerId, name, msg, timestamp}`

### State Sync (Colyseus auto-patches)
- `players` map: id → {position, rotation, velocity, speedKmh, lap, checkpoint, finished, finishTime}
- `phase`: waiting | countdown | racing | finished
- `countdown`: 3 | 2 | 1 | 0
- `raceTime`: seconds since race start

## Free Tier Limits

| Host | Free Tier | WebSocket | Sleeps? |
|---|---|---|---|
| Railway | $5 credit/month (~500hrs) | ✅ | No |
| Fly.io | 3 shared VMs (always free) | ✅ | No (if min_machines=1) |
| Render | 750hrs/month | ✅ | Yes (sleeps after 15min idle) |

For production with 100+ concurrent players, upgrade to a paid plan.

## Troubleshooting

**Client can't connect:**
- Check `CLIENT_ORIGINS` includes your client URL (with `https://`)
- Check server is running: `curl https://YOUR_URL/health`
- Check WebSocket: browser console should show `wss://` connection attempt

**CORS errors:**
- Add your client origin to `CLIENT_ORIGINS` env var (comma-separated)
- Restart server after changing env vars

**Race room not creating:**
- POST to `/matchmake` with body `{mode: 'circuit', track: 'downtown', playerId: 'test', name: 'Test'}`
- Should return `{roomId: '...'}`

**Redis not connecting:**
- Server runs fine without Redis — check `/health` shows `persistence: false`
- If you want persistence, set `REDIS_URL` and restart
