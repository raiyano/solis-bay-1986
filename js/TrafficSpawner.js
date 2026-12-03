// =============================================================================
// TrafficSpawner.js — civilian traffic, parked cars and police units.
//
//   • Civilians drive the road graph in the right-hand lane, pick a random
//     turn at each intersection, and brake for whatever is ahead.
//   • Police units share the same Vehicle physics but run PursuitAI:
//       - with line of sight they chase a predicted intercept point and,
//         when close behind, aim for the rear quarter of the player's car
//         to attempt a PIT manoeuvre;
//       - without line of sight they A* along the road graph to the last
//         known position reported by WantedManager.
//   • Heat tiers: patrol cruisers (★1-2), undercover vice-squad wedge cars
//     (★3+), SWAT helicopter (★4+), Coast Guard interceptor (★5, near water).
//
// Spawning is player-centred: cars appear on road nodes 110–220 m away and
// are recycled once they drift too far, so the city always feels busy.
// =============================================================================
import * as THREE from 'three';
import { CITY } from './World.js';
import { Vehicle, Plane, Heli, Boat, createVehicle } from './VehiclePhysics.js';

const CIV_COLORS = ['#e8dcc0', '#8a2c3a', '#2f7f86', '#f2efe6', '#9fc3e6', '#d6a35a', '#4b4f7a', '#e07a5f', '#efb7c9', '#2b2b30'];
const CIV_KINDS = ['sedan', 'sedan', 'taxi', 'van', 'pickup', 'muscle', 'sports', 'cabrio', 'sedan', 'moto', 'moto'];
const MAX_CIV = 16;

function angleTo(v, x, z) { // signed angle (+ = target is to the right)
  const dx = x - v.pos.x, dz = z - v.pos.z, f = v.fwdX * dx + v.fwdZ * dz, r = -v.fwdZ * dx + v.fwdX * dz;
  return Math.atan2(r, f);
}

// ---- Civilian lane-following AI --------------------------------------------
class CivilianAI {
  constructor(v, graph, from, to) { this.v = v; this.graph = graph; this.from = from; this.to = to; this.cruise = 11 + Math.random() * 4; this.panic = 0; this.stuck = 0; this.reverseT = 0; }
  laneTarget() {
    const a = this.from, b = this.to, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const rx = -uz, rz = ux; // right of travel direction
    // project car onto segment, look ahead
    const t = Math.max(0, Math.min(L, (this.v.pos.x - a.x) * ux + (this.v.pos.z - a.z) * uz));
    const ahead = Math.min(L - 6, t + 10);
    return { x: a.x + ux * ahead + rx * CITY.laneOff, z: a.z + uz * ahead + rz * CITY.laneOff, remain: L - t };
  }
  update(dt, others) {
    const v = this.v, c = v.control;
    if (this.reverseT > 0) { this.reverseT -= dt; Object.assign(c, { throttle: 0, brake: 1, steer: -Math.sign(c.steer || 1), handbrake: false }); return; }
    let tgt = this.laneTarget();
    if (tgt.remain < 9) { // choose next edge at the intersection
      const opts = this.to.nbrs.filter(n => n !== this.from);
      const next = opts.length ? opts[Math.floor(Math.random() * opts.length)] : this.from;
      this.from = this.to; this.to = next; tgt = this.laneTarget();
    }
    const ang = angleTo(v, tgt.x, tgt.z);
    c.steer = Math.max(-1, Math.min(1, ang * 2.2));
    let want = this.cruise * (this.panic > 0 ? 1.7 : 1) * (Math.abs(ang) > 0.35 ? 0.55 : 1);
    this.panic = Math.max(0, this.panic - dt);
    // brake for anything in front
    for (const o of others) {
      if (o === v) continue;
      const dx = o.pos.x - v.pos.x, dz = o.pos.z - v.pos.z, f = dx * v.fwdX + dz * v.fwdZ;
      if (f > 0 && f < 14) { const side = Math.abs(-v.fwdZ * dx + v.fwdX * dz); if (side < 2.6) want = Math.min(want, Math.max(0, (f - 6) * 0.9)); }
    }
    const sp = v.forwardSpeed;
    c.throttle = sp < want ? 1 : 0; c.brake = sp > want + 2 ? 0.6 : 0; c.handbrake = false; c.nitro = false;
    if (want > 3 && v.speed < 0.6) { this.stuck += dt; if (this.stuck > 2.5) { this.stuck = 0; this.reverseT = 1.2; } } else this.stuck = 0;
  }
}

// ---- Police pursuit AI -------------------------------------------------------
class PursuitAI {
  constructor(v, spawner) { this.v = v; this.sp = spawner; this.path = []; this.repath = 0; this.stuck = 0; this.reverseT = 0; this.pitSide = Math.random() < 0.5 ? -1 : 1; this.pitCd = 0; this.mode = 'pursue'; }
  update(dt, ctx) {
    const v = this.v, c = v.control, P = ctx.playerPos, W = ctx.wanted;
    v.sirenOn = W.stars > 0;
    if (this.reverseT > 0) { this.reverseT -= dt; Object.assign(c, { throttle: 0, brake: 1, steer: -this.lastSteer, handbrake: false, nitro: false }); return; }
    if (W.stars === 0) return this._patrol(dt, ctx);
    // where are we going?
    const seen = W.seenRecently, goal = seen ? P : W.lastKnown;
    const dist = Math.hypot(goal.x - v.pos.x, goal.z - v.pos.z);
    const clear = ctx.world.colliders.raycast(v.pos.x, v.pos.z, goal.x, goal.z) >= 1;
    let tx, tz, urgent = 1;
    if (clear && dist < 90) {
      // direct chase with lead; PIT attempt when close behind a moving car
      const pv = ctx.playerVehicle, lead = Math.min(1.2, dist / 30);
      tx = goal.x + (pv ? pv.vx * lead : 0); tz = goal.z + (pv ? pv.vz * lead : 0);
      this.pitCd -= dt;
      if (pv && seen && dist < 16 && pv.speed > 7) {
        const behind = (v.pos.x - pv.pos.x) * pv.fwdX + (v.pos.z - pv.pos.z) * pv.fwdZ < 0;
        if (behind) {
          // aim at the rear quarter: slightly behind the rear axle, offset sideways
          const rx = -pv.fwdZ * this.pitSide, rz = pv.fwdX * this.pitSide;
          const close = dist < 7;
          tx = pv.pos.x - pv.fwdX * 1.6 + rx * (close ? 0.4 : 2.2) + pv.vx * 0.25;
          tz = pv.pos.z - pv.fwdZ * 1.6 + rz * (close ? 0.4 : 2.2) + pv.vz * 0.25;
          urgent = 1.2; this.pitting = true;
        } else this.pitting = false;
      } else this.pitting = false;
      // on-foot suspect: pull up nearby instead of running them over
      if (!pv && dist < 14) {
        Object.assign(c, { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false });
        // officers bail out and pursue on foot
        const npcs = this.sp.game?.npcs; if (npcs && !this.deployed && v.speed < 2 && W.stars >= 1) {
          this.deployed = true; const n = W.stars >= 4 ? 2 : W.stars >= 2 ? 2 : 1;
          if (v.kind !== 'tank') for (let k = 0; k < n; k++) npcs.spawnCop(v.pos.x + v.fwdZ * (k ? -1.8 : 1.8), v.pos.z - v.fwdX * (k ? -1.8 : 1.8), W.stars >= 4, W.stars >= 5);
          this.sp.game.voice.bark('cop', ['Freeze! Police!', 'Out of the car, go go go!', 'Suspect on foot!'], 'copFreeze', 4);
        }
        return;
      }
    } else {
      this.pitting = false;
      this.repath -= dt;
      if (this.repath <= 0 || !this.path.length) {
        this.repath = 1.2; const p = this.path = this.sp.graph.path(this.sp.graph.nearest(v.pos.x, v.pos.z), this.sp.graph.nearest(goal.x, goal.z));
        // already driving along the first leg? skip the node behind us (prevents U-turn oscillation)
        if (p.length > 1) { const a = p[0], b = p[1], dx = b.x - a.x, dz = b.z - a.z, t = ((v.pos.x - a.x) * dx + (v.pos.z - a.z) * dz) / (dx * dx + dz * dz); if (t > -0.05 && t < 1.05) p.shift(); }
      }
      while (this.path.length > 1 && Math.hypot(this.path[0].x - v.pos.x, this.path[0].z - v.pos.z) < 10) this.path.shift();
      const n = this.path[0] || goal; tx = n.x; tz = n.z;
      if (this.path.length <= 1 && dist < 12 && !seen) { // reached last known spot: idle search circle
        tx = goal.x + Math.cos(ctx.time * 0.5 + v.id) * 25; tz = goal.z + Math.sin(ctx.time * 0.5 + v.id) * 25;
      }
    }
    const ang = angleTo(v, tx, tz); this.lastSteer = Math.sign(ang) || 1;
    c.steer = Math.max(-1, Math.min(1, ang * 2.6));
    const sharp = Math.abs(ang) > 1.1 && v.speed > 16;
    c.throttle = sharp ? 0.3 : 1 * urgent; c.brake = sharp ? 0.5 : 0;
    c.handbrake = Math.abs(ang) > 1.4 && v.speed > 12;
    c.nitro = v.kind === 'vice' && Math.abs(ang) < 0.2 && dist > 30;
    if (Math.abs(ang) > 2.4 && dist < 30) { c.throttle = 0; c.brake = 1; c.steer = -c.steer; } // target behind: reverse-turn
    if (v.speed < 1.0 && c.throttle > 0) { this.stuck += dt; if (this.stuck > 1.4) { this.stuck = 0; this.reverseT = 1.0; } } else this.stuck = 0;
  }
  _patrol(dt, ctx) { // behave like traffic when nobody is wanted
    if (!this.civ) { const g = this.sp.graph, a = g.nearest(this.v.pos.x, this.v.pos.z); this.civ = new CivilianAI(this.v, g, a, a.nbrs[0]); this.civ.cruise = 12; }
    this.civ.update(dt, ctx.vehicles); this.pitting = false;
  }
}

// ---- Helicopter (★4+) and Coast Guard boat (★5) ------------------------------
function buildHeli() {
  const g = new THREE.Group(), m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.2 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1.6, 14, 10), m('#1d2433')); body.scale.set(1, 0.8, 1.6); g.add(body);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 5), m('#1d2433')); tail.position.set(0, 0.2, -3.8); g.add(tail);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.25, 2.5), m('#e8e8e8')); stripe.position.y = -0.2; g.add(stripe);
  const rotor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.06, 0.35), m('#111')); rotor.position.y = 1.45; g.add(rotor);
  const rotor2 = rotor.clone(); rotor2.rotation.y = Math.PI / 2; rotor.add(rotor2);
  for (const sx of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 3), m('#222')); sk.position.set(sx * 1.1, -1.4, 0); g.add(sk); }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.2, 0.2), toneMapped: false })); beacon.position.set(0, -1.1, 1.8); g.add(beacon);
  return { g, rotor, beacon };
}
function buildBoat() {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 10), new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.4 })); hull.position.y = 0.5; g.add(hull);
  const band = new THREE.Mesh(new THREE.BoxGeometry(3.05, 0.35, 6), new THREE.MeshStandardMaterial({ color: '#e5532f' })); band.position.set(0, 0.6, 1); g.add(band);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 3), new THREE.MeshStandardMaterial({ color: '#dfe6ea' })); cab.position.set(0, 1.6, -1); g.add(cab);
  return g;
}
function beamCone() { // visible spotlight cone (additive)
  const geo = new THREE.ConeGeometry(9, 60, 24, 1, true); geo.translate(0, -30, 0);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xbfd9ff, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
}

// =============================================================================
export class TrafficSpawner {
  constructor(scene, world) {
    this.scene = scene; this.world = world; this.graph = world.graph;
    this.vehicles = []; this.time = 0; this._spawnT = 0; this._policeT = 0;
    // Air + sea units exist from the start (hidden) so the light count never changes.
    const h = buildHeli(); this.heli = { ...h, active: false, pos: new THREE.Vector3(0, 60, 0), hp: 300, down: false, cd: 3, respawn: 0 };
    // proxy so bullets can hit the police helicopter like any vehicle
    const H = this.heli; H.proxy = { role: 'police', pos: H.pos, get y() { return H.pos.y - 0.7; }, mesh: H.g, isPoliceHeli: true, damage: (d) => { if (H.down || H.leaving) return; H.hp -= d; if (H.hp <= 0) { H.down = true; H.fallV = 0; } } }; h.g.visible = false; scene.add(h.g);
    this.heliLight = new THREE.SpotLight(0xdfeaff, 0, 120, 0.22, 0.5, 1); this.heliLight.castShadow = false; scene.add(this.heliLight, this.heliLight.target);
    this.heliCone = beamCone(); this.heliCone.visible = false; scene.add(this.heliCone);
    this.boat = { g: buildBoat(), active: false, pos: new THREE.Vector3(330, CITY.waterY, 0) }; this.boat.g.visible = false; scene.add(this.boat.g);
    this.boatCone = beamCone(); this.boatCone.visible = false; scene.add(this.boatCone);
  }

  // Parked cars the player can take without a fight (still a crime if a cop sees it).
  spawnParked(x, z, heading, kind, color, stripe) {
    const v = createVehicle(this.scene, kind, color, { role: 'parked', stripe }); v.place(x, z, heading); v.control.handbrake = true; this.vehicles.push(v); return v;
  }

  _spawnCivilian(px, pz) {
    const g = this.graph, cands = g.nodes.filter(n => { const d = Math.hypot(n.x - px, n.z - pz); return d > 110 && d < 220; });
    if (!cands.length) return;
    const a = cands[Math.floor(Math.random() * cands.length)], b = a.nbrs[Math.floor(Math.random() * a.nbrs.length)];
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const x = a.x + ux * 16 - uz * CITY.laneOff, z = a.z + uz * 16 + ux * CITY.laneOff;
    if (this.vehicles.some(v => Math.hypot(v.pos.x - x, v.pos.z - z) < 8)) return;
    const kind = CIV_KINDS[Math.floor(Math.random() * CIV_KINDS.length)];
    const v = createVehicle(this.scene, kind, kind === 'taxi' ? '#f2c230' : CIV_COLORS[Math.floor(Math.random() * CIV_COLORS.length)], { role: 'civilian' });
    v.place(x, z, Math.atan2(ux, uz)); v.ai = new CivilianAI(v, g, a, b); v.vx = ux * 8; v.vz = uz * 8; this.vehicles.push(v);
  }

  spawnPolice(kind, px, pz, nearOk = false) {
    const g = this.graph, cands = g.nodes.filter(n => { const d = Math.hypot(n.x - px, n.z - pz); return d > (nearOk ? 60 : 90) && d < 200; });
    if (!cands.length) return null;
    const a = cands[Math.floor(Math.random() * cands.length)];
    if (kind === 'tank') { const t = new Vehicle(this.scene, 'tank', '#556b3a', { role: 'police' }); t.place(a.x, a.z, Math.atan2(px - a.x, pz - a.z)); t.ai = new PursuitAI(t, this); t.army = true; this.vehicles.push(t); return t; }
    const v = kind === 'vice'
      ? new Vehicle(this.scene, 'vice', '#1c1c22', { role: 'police', stripe: '#3a3a46' })
      : new Vehicle(this.scene, 'police', '#f5f5f2', { role: 'police', stripe: '#1f4fb5' });
    v.place(a.x + (Math.random() - 0.5) * 4, a.z + (Math.random() - 0.5) * 4, Math.atan2(px - a.x, pz - a.z));
    v.ai = new PursuitAI(v, this); this.vehicles.push(v); return v;
  }

  // Mission target: a car that drives the city like traffic until you wreck it.
  spawnTarget(kind, color, x, z, heading) {
    const g = this.graph, v = new Vehicle(this.scene, kind, color, { role: 'civilian' }); v.place(x, z, heading); v.keep = true;
    const a = g.nearest(x, z), b = a.nbrs.reduce((best, n) => (Math.abs(Math.atan2(n.x - a.x, n.z - a.z) - heading) < Math.abs(Math.atan2(best.x - a.x, best.z - a.z) - heading) ? n : best), a.nbrs[0]);
    v.ai = new CivilianAI(v, g, a, b); v.ai.cruise = 14; v.target = true; this.vehicles.push(v); return v;
  }

  spawnHeli(x, z, heading, color, stripe) { const h = new Heli(this.scene, color, stripe, { role: 'parked' }); h.place(x, z, heading); h.keep = true; this.vehicles.push(h); return h; }
  spawnBoat(x, z, heading, color, stripe) { const b = new Boat(this.scene, color, stripe, { role: 'parked' }); b.place(x, z, heading); b.keep = true; this.vehicles.push(b); return b; }
  spawnPlane(x, z, heading, color, stripe) { const p = new Plane(this.scene, color, stripe, { role: 'parked' }); p.place(x, z, heading); p.keep = true; this.vehicles.push(p); return p; }

  get police() { return this.vehicles.filter(v => v.role === 'police' && !v.disabled); }

  remove(v) { v.dispose(); this.vehicles.splice(this.vehicles.indexOf(v), 1); }
  clearPolice() { for (const v of this.vehicles.slice()) if (v.role === 'police') this.remove(v); }

  update(dt, ctx) {
    this.time += dt; ctx.time = this.time; ctx.vehicles = this.vehicles;
    const P = ctx.playerPos, W = ctx.wanted, stars = W.stars;
    // --- civilians ---------------------------------------------------------
    this._spawnT -= dt;
    const civ = this.vehicles.filter(v => v.role === 'civilian');
    if (this._spawnT <= 0 && civ.length < MAX_CIV) { this._spawnT = 0.6; this._spawnCivilian(P.x, P.z); }
    for (const v of this.vehicles.slice()) {
      const d = Math.hypot(v.pos.x - P.x, v.pos.z - P.z);
      if ((v.role === 'civilian' && d > 260 && !v.keep) || (v.role === 'police' && ((stars === 0 && d > 200 && !v.patrol) || d > 290)) || (v.disabled && d > 160 && v.role !== 'player') || (v.role === 'parked' && !v.keep && d > 320)) this.remove(v);
    }
    // --- police demand by heat tier -----------------------------------------
    const want = [2, 2, 3, 4, 5, 8][stars];           // includes 2 ambient patrol cars at 0★
    const viceWant = stars >= 5 ? 3 : stars >= 3 ? 1 : 0, tankWant = stars >= 5 ? 2 : 0;
    const cops = this.vehicles.filter(v => v.role === 'police' && !v.disabled);
    this._policeT -= dt;
    if (this._policeT <= 0 && cops.length < want) {
      this._policeT = stars ? 2.2 : 4;
      const vices = cops.filter(v => v.kind === 'vice').length, tanks = cops.filter(v => v.kind === 'tank').length;
      const v = this.spawnPolice(tanks < tankWant ? 'tank' : vices < viceWant ? 'vice' : 'police', P.x, P.z, stars > 0);
      if (v && stars === 0) v.patrol = true;
    }
    if (stars > 0) for (const v of cops) v.patrol = false;
    // --- AI ---------------------------------------------------------------
    for (const v of this.vehicles) if (v.ai && v.role !== "player" && !v.disabled) v.ai.update(dt, v.ai instanceof CivilianAI ? this.vehicles : ctx);
    this._updateAir(dt, ctx);
  }

  _updateAir(dt, ctx) {
    const P = ctx.playerPos, stars = ctx.wanted.stars, H = this.heli;
    // SWAT helicopter: circles above the player, spotlight on them
    const heliOn = stars >= 4; H.respawn = Math.max(0, H.respawn - dt);
    if (heliOn && !H.active && H.respawn <= 0) { H.active = true; H.down = false; H.hp = 300; H.cd = 4; H.pos.set(P.x + 150, 70, P.z + 150); }
    if (H.active && H.down) { // shot down: spin and fall, then explode
      H.fallV += 14 * dt; H.pos.y -= H.fallV * dt; H.g.rotation.y += dt * 6; H.g.position.copy(H.pos); H.rotor.rotation.y += dt * 12;
      this.heliCone.visible = false; this.heliLight.intensity = 0;
      if (Math.random() < 0.5) this.onHeliSmoke?.(H.pos);
      if (H.pos.y <= 1) { H.active = false; H.down = false; H.g.visible = false; H.respawn = 45; this.onHeliDown?.(H.pos.clone()); }
      return this._updateBoat(dt, ctx);
    }
    if (!heliOn && H.active) { H.leaving = true; }
    if (H.active) {
      const goal = H.leaving ? new THREE.Vector3(P.x + 400, 120, P.z + 400) : new THREE.Vector3(P.x + Math.cos(this.time * 0.3) * 22, 42, P.z + Math.sin(this.time * 0.3) * 22);
      H.pos.lerp(goal, 1 - Math.exp(-dt * 0.6));
      H.g.position.copy(H.pos); H.g.visible = true; H.rotor.rotation.y += dt * 40;
      H.g.rotation.y = Math.atan2(P.x - H.pos.x, P.z - H.pos.z); H.g.rotation.x = 0.12;
      H.beacon.visible = Math.sin(this.time * 8) > 0;
      this.heliLight.position.copy(H.pos); this.heliLight.target.position.set(P.x, 0, P.z); this.heliLight.intensity = H.leaving ? 0 : 70 * (0.25 + ctx.night);
      this.heliCone.visible = !H.leaving; this.heliCone.position.copy(H.pos);
      this.heliCone.lookAt(P.x, 0, P.z); this.heliCone.rotateX(-Math.PI / 2);
      this.heliCone.scale.setScalar(H.pos.distanceTo(new THREE.Vector3(P.x, 0, P.z)) / 60); this.heliCone.material.opacity = 0.03 + ctx.night * 0.08;
      if (H.leaving && H.pos.distanceTo(goal) < 60) { H.active = false; H.leaving = false; H.g.visible = false; this.heliCone.visible = false; this.heliLight.intensity = 0; }
      // door gunner: short bursts when there's a clear line down to you
      H.cd -= dt;
      if (!H.leaving && H.cd <= 0 && !ctx.playerDead && H.pos.distanceTo(new THREE.Vector3(P.x, 0, P.z)) < 110) { H.cd = 1.6 + Math.random() * 1.4; this.onHeliFire?.(H.pos.clone(), stars); }
    }
    this._updateBoat(dt, ctx);
  }
  _updateBoat(dt, ctx) {
    const P = ctx.playerPos, stars = ctx.wanted.stars;
    // Coast Guard interceptor: patrols off Ocean Drive when you're near the water
    const B = this.boat, boatOn = stars >= 5 && P.x > 150;
    if (boatOn && !B.active) { B.active = true; B.pos.set(380, CITY.waterY, P.z - 120); }
    if (!boatOn && B.active && stars < 5) B.active = false;
    B.g.visible = this.boatCone.visible = B.active;
    if (B.active) {
      const gz = P.z, gx = Math.max(300, P.x + 40);
      const dx = gx - B.pos.x, dz = gz - B.pos.z, L = Math.hypot(dx, dz);
      if (L > 1) { const s = Math.min(L, 30 * dt); B.pos.x += dx / L * s; B.pos.z += dz / L * s; B.g.rotation.y = Math.atan2(dx, dz); }
      B.g.position.set(B.pos.x, CITY.waterY + Math.sin(this.time * 2) * 0.15, B.pos.z);
      this.boatCone.position.set(B.pos.x, 3, B.pos.z); this.boatCone.lookAt(P.x, 0, P.z); this.boatCone.rotateX(-Math.PI / 2);
      this.boatCone.scale.setScalar(Math.max(0.5, Math.hypot(P.x - B.pos.x, P.z - B.pos.z) / 60)); this.boatCone.material.opacity = 0.03 + ctx.night * 0.07;
    }
  }
}
