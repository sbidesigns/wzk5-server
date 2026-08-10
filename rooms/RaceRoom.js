// server/rooms/RaceRoom.js — Authoritative race room (8-16 players)
// 60Hz physics simulation, 20Hz state patches to clients.
// Client-side prediction: clients predict own vehicle, server corrects.

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { Room } = require('colyseus');
import { RaceState, Player, Vec3, Quaternion } from '../schemas/RaceState.js';

const TICK_RATE = 60;
const PATCH_RATE = 20;
const MAX_PLAYERS = 16;

export class RaceRoom extends Room {
  maxClients = MAX_PLAYERS;

  onCreate(options) {
    console.log('[RaceRoom] Created:', options);
    const state = new RaceState();
    state.trackId = options.trackId || 'downtown';
    state.modeId = options.modeId || 'circuit';
    state.phase = 'waiting';
    state.countdown = 3;
    state.raceTime = 0;
    this.setState(state);

    this._inputs = new Map();      // clientId -> [input frames]
    this._vehicles = new Map();    // clientId -> vehicle physics state

    this.onMessage('input', (client, input) => this._handleInput(client, input));
    this.onMessage('ready', (client) => {
      const p = this.state.players.get(client.sessionId);
      if (p) p.ready = true;
      this._checkAllReady();
    });
    this.onMessage('item', (client, { itemId, targetId }) => {
      this.broadcast('itemUsed', { playerId: client.sessionId, itemId, targetId, timestamp: Date.now() });
    });

    this.setSimulationInterval((dt) => this._update(dt), 1000 / TICK_RATE);
    this.setPatchRate(1000 / PATCH_RATE);
  }

  onJoin(client, options) {
    console.log(`[RaceRoom] ${client.sessionId} joined`);
    const player = new Player();
    player.id = client.sessionId;
    player.name = options.name || `Player${Math.floor(Math.random() * 1000)}`;
    player.vehicleId = options.vehicleId || 'spectre';
    player.characterId = options.characterId || 'ace';
    player.position = new Vec3();
    player.position.x = 0;
    player.position.y = 1;
    player.position.z = 0;
    player.rotation = new Quaternion();
    player.velocity = new Vec3();
    player.ready = false;
    player.lap = 0;
    player.checkpoint = 0;
    player.finished = false;
    player.finishTime = 0;
    player.isBot = options.isBot || false;
    player.ping = 0;
    player.speedKmh = 0;
    player.inputSequence = 0;

    this.state.players.set(client.sessionId, player);
    this._inputs.set(client.sessionId, []);
    this._vehicles.set(client.sessionId, {
      position: { x: 0, y: 1, z: 0 },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      velocity: { x: 0, y: 0, z: 0 },
      speedKmh: 0
    });
  }

  onLeave(client) {
    console.log(`[RaceRoom] ${client.sessionId} left`);
    this.state.players.delete(client.sessionId);
    this._inputs.delete(client.sessionId);
    this._vehicles.delete(client.sessionId);
  }

  onDispose() {
    console.log('[RaceRoom] Disposed');
  }

  _handleInput(client, input) {
    const buf = this._inputs.get(client.sessionId);
    if (buf) {
      buf.push({ ...input, t: Date.now() });
      while (buf.length > 60) buf.shift();
    }
  }

  _checkAllReady() {
    const players = [...this.state.players.values()];
    if (players.length === 0) return;
    const allReady = players.every(p => p.ready);
    if (allReady && this.state.phase === 'waiting') {
      this.state.phase = 'countdown';
      this._startCountdown();
    }
  }

  _startCountdown() {
    [3, 2, 1, 0].forEach((v, i) => {
      this.clock.setTimeout(() => {
        this.state.countdown = v;
        this.broadcast('countdown', { value: v });
        if (v === 0) {
          this.state.phase = 'racing';
          this.state.raceStartTime = Date.now();
        }
      }, i * 1000);
    });
  }

  _update(dt) {
    if (this.state.phase !== 'racing') return;
    this.state.raceTime += dt;

    // Process inputs + update vehicle physics (simplified — real impl would use cannon-es)
    for (const [clientId, buffer] of this._inputs) {
      const player = this.state.players.get(clientId);
      const vehicle = this._vehicles.get(clientId);
      if (!player || !vehicle || player.finished) continue;

      while (buffer.length > 0) {
        const input = buffer.shift();
        this._applyInput(vehicle, input, dt);
      }
      this._stepVehicle(vehicle, dt);

      // Sync to state schema
      player.position.x = vehicle.position.x;
      player.position.y = vehicle.position.y;
      player.position.z = vehicle.position.z;
      player.rotation.x = vehicle.rotation.x;
      player.rotation.y = vehicle.rotation.y;
      player.rotation.z = vehicle.rotation.z;
      player.rotation.w = vehicle.rotation.w;
      player.velocity.x = vehicle.velocity.x;
      player.velocity.y = vehicle.velocity.y;
      player.velocity.z = vehicle.velocity.z;
      player.speedKmh = vehicle.speedKmh;
    }

    // Check race end
    const allFinished = [...this.state.players.values()].every(p => p.finished);
    if (allFinished || this.state.raceTime > 600) {
      this.state.phase = 'finished';
      const results = [...this.state.players.values()]
        .sort((a, b) => a.finishTime - b.finishTime)
        .map(p => ({ id: p.id, name: p.name, finishTime: p.finishTime, lap: p.lap }));
      this.broadcast('raceEnd', { results });
      this.clock.setTimeout(() => this.disconnect(), 5000);
    }
  }

  _applyInput(vehicle, input, dt) {
    // Apply throttle/brake/steer — would call cannon-es methods in full impl
    const throttle = input.throttle || 0;
    const brake = input.brake || 0;
    const steer = input.steer || 0;
    // Simplified: directly modify velocity
    vehicle.velocity.x = steer * 20;
    vehicle.velocity.z = throttle * 50 - brake * 30;
    vehicle.speedKmh = Math.sqrt(vehicle.velocity.x ** 2 + vehicle.velocity.z ** 2) * 3.6;
  }

  _stepVehicle(vehicle, dt) {
    // Would step cannon-es RaycastVehicle here
    vehicle.position.x += vehicle.velocity.x * dt;
    vehicle.position.z += vehicle.velocity.z * dt;
    vehicle.position.y = Math.max(1, vehicle.position.y);
  }
}
