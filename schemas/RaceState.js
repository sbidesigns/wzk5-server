// server/schemas/RaceState.js — Colyseus state schema for race room
// Auto-syncs to all clients at patch rate.
// Uses non-decorator API (defineTypes) so no TypeScript/Babel build step needed.

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { Schema, MapSchema, defineTypes } = require('@colyseus/schema');

class Vec3 extends Schema {}
defineTypes(Vec3, {
  x: 'number',
  y: 'number',
  z: 'number'
});

class Quaternion extends Schema {}
defineTypes(Quaternion, {
  x: 'number',
  y: 'number',
  z: 'number',
  w: 'number'
});

class Player extends Schema {}
defineTypes(Player, {
  id: 'string',
  name: 'string',
  vehicleId: 'string',
  characterId: 'string',
  position: Vec3,
  rotation: Quaternion,
  velocity: Vec3,
  speedKmh: 'number',
  ready: 'boolean',
  lap: 'int32',
  checkpoint: 'int32',
  finished: 'boolean',
  finishTime: 'number',
  isBot: 'boolean',
  ping: 'int32',
  inputSequence: 'int32'
});

export class RaceState extends Schema {}
defineTypes(RaceState, {
  trackId: 'string',
  modeId: 'string',
  phase: 'string',
  countdown: 'int32',
  raceTime: 'number',
  raceStartTime: 'number',
  players: { map: Player }
});

export { Vec3, Quaternion, Player };
