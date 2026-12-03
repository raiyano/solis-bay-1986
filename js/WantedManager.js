// =============================================================================
// WantedManager.js — crimes → heat → 1-5 star wanted level.
//
//   reportCrime(type, pos)  adds heat if the crime is witnessed (see CRIMES).
//   Stars are derived from heat thresholds (STAR_HEAT).
//   Every 0.2 s we test whether any police unit can see the player (range +
//   2D raycast through buildings; the helicopter and boat use a radius).
//   Seen  → lastKnown is updated, cooldown resets.
//   Hidden → the cooldown timer runs; when it fills, the wanted level clears.
//   Busted → standing still next to a stopped cruiser while seen.
//
// Add a new crime by adding a row to CRIMES and calling reportCrime().
// =============================================================================
import * as THREE from 'three';

export const CRIMES = {
  //            heat  witness: 'always' | 'police' (a cop must see it) | 'any' (cop or nearby civilian)
  carjack:      { heat: 25, witness: 'any', label: 'Grand theft auto' },
  stealParked:  { heat: 25, witness: 'police', label: 'Vehicle theft' },
  stealPolice:  { heat: 110, witness: 'always', label: 'Stole a police car' },
  gunfire:      { heat: 20, witness: 'police', label: 'Shots fired near police' },
  trespass:     { heat: 260, witness: 'always', label: 'Trespassing on Fort Calloway' },
  stealPlane:   { heat: 110, witness: 'any', label: 'Aircraft theft' },
  shootPolice:  { heat: 60, witness: 'always', label: 'Assaulting an officer' },
  speeding:     { heat: 22, witness: 'police', label: 'Speeding' },
  hitCar:       { heat: 10, witness: 'police', label: 'Reckless driving' },
  ramPolice:    { heat: 45, witness: 'always', label: 'Ramming a cruiser' },
  destroyCar:   { heat: 60, witness: 'any', label: 'Vehicle destroyed' },
  destroyPolice:{ heat: 160, witness: 'always', label: 'Cop car destroyed' },
  murder:       { heat: 45, witness: 'any', label: 'Murder' },
  runOver:      { heat: 25, witness: 'any', label: 'Hit and run' },
  killCop:      { heat: 180, witness: 'always', label: 'Officer down' },
  gangKill:     { heat: 8, witness: 'police', label: 'Gang violence' },
  robbery:      { heat: 110, witness: 'always', label: 'Armed robbery (silent alarm)' },
  bankRobbery:  { heat: 460, witness: 'always', label: 'Bank robbery' },
};
export const STAR_HEAT = [20, 100, 240, 440, 720]; // heat needed for ★1..★5

export class WantedManager {
  constructor(world, spawner, hooks = {}) {
    this.world = world; this.spawner = spawner; this.hooks = hooks;
    this.heat = 0; this.stars = 0; this.seen = false; this.seenRecently = false;
    this.cooldown = 0; this.lastKnown = new THREE.Vector3(); this._los = 0; this._speedCd = 0;
    this.bustTimer = 0; this.pending = [];
  }
  // Time hidden needed to lose the cops at the current level.
  get cooldownNeeded() { return 6 + this.stars * 3.5; }

  reportCrime(type, pos, opts = {}) {
    const c = CRIMES[type]; if (!c) return;
    let witnessed = c.witness === 'always' || this._copSees(pos, 70);
    // Civilian witnesses don't summon the police instantly: they run and phone it
    // in a few seconds later. Silence the witness (or get out of sight) and it never happens.
    if (!witnessed && c.witness === 'any') {
      const ped = (this.spawner.game?.npcs.list || []).find(n => n.kind === 'ped' && !n.dead && Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 32 && this.world.colliders.raycast(n.pos.x, n.pos.z, pos.x, pos.z) >= 1);
      const car = !ped && this.spawner.vehicles.find(v => v.role === 'civilian' && Math.hypot(v.pos.x - pos.x, v.pos.z - pos.z) < 40);
      if (ped || car) {
        if (!this.pending.some(r => r.type === type && (r.ped === ped))) { this.pending.push({ type, pos: pos.clone(), opts, ped, t: ped ? 6 : 8 }); if (ped) { ped.calling = true; } this.hooks.onWitness?.(ped); }
      }
      return;
    }
    if (!witnessed) return;
    this._apply(type, pos, opts);
  }
  _apply(type, pos, opts = {}) {
    const c = CRIMES[type];
    const before = this.stars;
    this.heat += c.heat * (opts.scale || 1);
    this.stars = Math.max(this.stars, STAR_HEAT.filter(h => this.heat >= h).length);
    if (this.stars > 0) { this.lastKnown.copy(pos); this.cooldown = 0; this.seenRecently = true; }
    if (this.stars > before) this.hooks.onStars?.(this.stars, c.label);
  }

  _copSees(p, range) {
    for (const v of this.spawner.vehicles) {
      if (v.role !== 'police' || v.disabled) continue;
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z);
      if (d < range && this.world.colliders.raycast(v.pos.x, v.pos.z, p.x, p.z) >= 1) return true;
    }
    for (const n of this.spawner.game?.npcs.list || []) if (n.kind === 'cop' && !n.dead && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < range * 0.6 && this.world.colliders.raycast(n.pos.x, n.pos.z, p.x, p.z) >= 1) return true;
    const H = this.spawner.heli; if (H.active && !H.leaving && Math.hypot(H.pos.x - p.x, H.pos.z - p.z) < 70) return true;
    const B = this.spawner.boat; if (B.active && Math.hypot(B.pos.x - p.x, B.pos.z - p.z) < 110) return true;
    return false;
  }

  update(dt, player) {
    const p = player.pos, pv = player.vehicle;
    for (const r of this.pending.slice()) {
      r.t -= dt;
      if (r.ped && r.ped.dead) { this.pending.splice(this.pending.indexOf(r), 1); continue; } // witness silenced
      if (r.t <= 0) { this.pending.splice(this.pending.indexOf(r), 1); if (r.ped) r.ped.calling = false; this._apply(r.type, r.pos, r.opts); this.hooks.onReported?.(CRIMES[r.type].label); }
    }
    if (this.stars === 0) this.heat = Math.max(0, this.heat - dt * 3); // minor heat fades
    // speeding past a cop (only counts when you're not already wanted)
    this._speedCd -= dt;
    if (pv && this.stars === 0 && pv.speed > 30 && this._speedCd <= 0) {
      for (const v of this.spawner.vehicles) if (v.role === 'police' && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 26) { this.reportCrime('speeding', p); this._speedCd = 5; break; }
    }
    if (this.stars === 0) { this.seen = false; this.seenRecently = false; this.cooldown = 0; this.bustTimer = 0; return; }
    this._los -= dt;
    if (this._los <= 0) { this._los = 0.2; this.seen = this._copSees(p, 80 + this.stars * 12); }
    if (this.seen) { this.lastKnown.copy(p); this.cooldown = Math.max(0, this.cooldown - dt * 4); this.seenRecently = true; }
    else {
      this.cooldown += dt;
      this.seenRecently = this.cooldown < 1.5; // brief grace while cops round the corner
      if (this.cooldown >= this.cooldownNeeded) this.clear(true);
    }
    // Busted: on foot beside a stopped cruiser, or boxed in while barely moving
    const nearCop = this.spawner.vehicles.some(v => v.role === 'police' && !v.disabled && v.speed < 3 && Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < (pv ? 6.5 : 4))
      || (!pv && this.stars <= 1 && (this.spawner.game?.npcs.list || []).some(n => n.kind === 'cop' && !n.dead && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < 1.9));
    const still = pv ? pv.speed < 1.5 : true;
    if (this.seen && nearCop && still && !player.dead) { this.bustTimer += dt; if (this.bustTimer > (pv ? 3 : 1.6)) { this.bustTimer = 0; this.hooks.onBusted?.(); } }
    else this.bustTimer = Math.max(0, this.bustTimer - dt * 2);
  }

  clear(evaded) {
    const had = this.stars;
    this.heat = 0; this.stars = 0; this.cooldown = 0; this.pending = []; this.seen = false; this.seenRecently = false; this.bustTimer = 0;
    if (had && evaded) this.hooks.onEvaded?.();
  }
}
