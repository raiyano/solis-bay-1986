// =============================================================================
// NPCManager.js — people on the street: pedestrians, gang gunmen, cops on
// foot and story contacts.
//
//   • Pedestrians walk a graph of sidewalk corners and use crosswalks. Gunfire
//     or a speeding car makes them scream, run or cower. Cars can hit them.
//   • Enemies (gangs, cops at 2+ stars, mission targets) keep a preferred
//     range for their weapon, strafe, take shots when they can see you, and
//     drop cash/ammo. Their accuracy falls off with distance and your speed.
//   • Contacts are mission givers who face you and gesture while talking.
// raycast() gives WeaponSystem body/head hits; damage() returns true on kill.
// =============================================================================
import * as THREE from 'three';
import { CITY } from './World.js';
import { buildHuman, poseHuman, attachWeapon, OUTFITS } from './Characters.js';
import { LINES } from './Voice.js';

// Shared umbrella parts (peds open one when it rains).
const UMB_GEO = new THREE.ConeGeometry(0.75, 0.32, 8, 1, true), UMB_STICK = new THREE.CylinderGeometry(0.015, 0.015, 0.95, 4);
const UMB_COLS = ['#ff2f8f', '#2fb6c9', '#ffd36b', '#1c1c22', '#9fe3d6', '#c77dff'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide }));
const STICK_MAT = new THREE.MeshStandardMaterial({ color: '#222' });
const angDiff = (a, b) => { let d = ((a - b + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return d; };

const NPC_WEAPONS = { // enemy-side stats (damage per hit to the player, range, burst)
  pistol:  { dmg: 7,  rate: 0.55, range: 18, burst: 2, acc: 0.42, sound: 'pistol' },
  smg:     { dmg: 4,  rate: 0.09, range: 15, burst: 6, acc: 0.26, sound: 'smg' },
  shotgun: { dmg: 16, rate: 1.1,  range: 9,  burst: 1, acc: 0.55, sound: 'shotgun' },
  rifle:   { dmg: 9,  rate: 0.14, range: 28, burst: 4, acc: 0.34, sound: 'rifle' },
};
const O = 11.4; // sidewalk corner offset from road centre

class NPC {
  constructor(mgr, kind, outfit, x, z, o = {}) {
    this.m = mgr; this.kind = kind; this.rig = buildHuman(outfit); mgr.scene.add(this.rig.root);
    this.pos = new THREE.Vector3(x, mgr.world.groundHeight(x, z), z); this.vx = 0; this.vz = 0; this.facing = Math.random() * 6.28;
    this.health = o.health ?? (kind === 'ped' ? 40 : 100); this.armor = o.armor ?? 0; this.maxHealth = this.health;
    this.dead = false; this.deadT = 0; this.phase = Math.random() * 6; this.t = 0;
    this.faction = o.faction || null; this.weapon = o.weapon || null; this.group = o.group || null; this.speaker = o.speaker || null;
    this.hostile = kind === 'enemy' || (kind === 'cop' && o.hostile); this.alerted = !!o.alerted;
    this.fireCd = 1 + Math.random(); this.burst = 0; this.strafe = Math.random() < 0.5 ? -1 : 1; this.strafeT = 0; this.fleeT = 0; this.cower = false;
    this.range = this.weapon ? NPC_WEAPONS[this.weapon].range * (0.7 + Math.random() * 0.3) : 0;
    this.boss = !!o.boss; this.speed = kind === 'ped' ? 1.3 + Math.random() * 0.5 : 4.6;
    if (this.weapon) attachWeapon(this.rig, this.weapon);
    this.node = null; this.target = null; this.home = { x, z };
  }
  get alive() { return !this.dead; }
  damage(amount, dir, by) {
    if (this.dead) return false;
    if (this.armor > 0) { const a = Math.min(this.armor, amount * 0.7); this.armor -= a; amount -= a; }
    this.health -= amount; this.alerted = true; this.hitT = 0.15;
    if (this.kind === 'ped') { this.fleeT = 8; this.fleeFrom = { x: this.pos.x - (dir?.x || 0) * 10, z: this.pos.z - (dir?.z || 0) * 10 }; }
    if (this.health <= 0) { this.die(dir, by); return true; }
    if (this.hostile && Math.random() < 0.25) this.m.g.voice.bark('thug', LINES.thugHurt, 'thugHurt', 3);
    return false;
  }
  die(dir, by) {
    this.dead = true; this.deadT = 0; this.health = 0;
    this.fallDir = 1; if (dir) { const fwd = Math.sin(this.facing) * dir.x + Math.cos(this.facing) * dir.z; this.fallDir = fwd > 0 ? -1 : 1; }
    attachWeapon(this.rig, null);
    this.m.onDeath(this, by);
  }
  dispose() { this.m.scene.remove(this.rig.root); }
}

export class NPCManager {
  constructor(game) {
    this.g = game; this.scene = game.scene; this.world = game.world; this.list = []; this._spawnT = 0; this.pedTarget = 18;
  }
  spawnPed(x, z) {
    const n = new NPC(this, 'ped', OUTFITS.ped, x, z); n.node = this._nearestCorner(x, z); this.list.push(n);
    if (Math.random() < 0.12) { n.jogger = true; n.speed = 4.3; }
    if (!n.jogger && Math.random() < 0.75) {
      const u = new THREE.Group(), top = new THREE.Mesh(UMB_GEO, UMB_COLS[Math.floor(Math.random() * UMB_COLS.length)]); top.position.y = 0.48; u.add(top, new THREE.Mesh(UMB_STICK, STICK_MAT));
      u.position.set(0.22, 1.75, 0.1); u.visible = false; n.rig.root.add(u); n.umbrella = u;
    }
    n.actT = 3 + Math.random() * 10; n.act = 'walk'; return n;
  }
  spawnEnemy(faction, x, z, weapon, o = {}) {
    const outfit = OUTFITS[o.outfit || faction] || OUTFITS.lobos;
    const n = new NPC(this, 'enemy', outfit, x, z, { faction, weapon, ...o }); this.list.push(n); return n;
  }
  spawnCop(x, z, swat, army) {
    const n = new NPC(this, 'cop', army ? OUTFITS.army : swat ? OUTFITS.swat : OUTFITS.cop, x, z, { weapon: swat || army ? 'rifle' : 'pistol', hostile: true, alerted: true, armor: army ? 100 : swat ? 60 : 0 }); n.army = !!army; this.list.push(n); return n;
  }
  spawnContact(speaker, outfit, x, z, facing = 0) {
    const n = new NPC(this, 'contact', outfit, x, z, { speaker, health: 9999 }); n.facing = facing; this.list.push(n); return n;
  }
  remove(n) { n.dispose(); const i = this.list.indexOf(n); if (i >= 0) this.list.splice(i, 1); }
  clearGroup(group) { for (const n of this.list.slice()) if (n.group === group) this.remove(n); }
  alive(group) { return this.list.filter(n => n.group === group && !n.dead); }

  // Panic everyone near a loud event (gunshot, explosion, crash).
  alert(pos, radius, source = 'gun') {
    for (const n of this.list) {
      if (n.dead) continue; const d = Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z); if (d > radius) continue;
      if (n.kind === 'ped') {
        if (n.fleeT <= 0) { n.cower = Math.random() < 0.25 && source === 'gun'; if (d < 35) this.g.voice.bark(Math.random() < 0.5 ? 'ped' : 'pedF', LINES.pedScared, 'pedScared', 5); }
        n.fleeT = 7 + Math.random() * 4; n.fleeFrom = { x: pos.x, z: pos.z };
      } else if (n.kind === 'enemy') n.alerted = true;
    }
  }

  // Ray vs every person: vertical body cylinder + head sphere.
  raycast(o, d, maxT) {
    let best = null, bt = maxT;
    for (const n of this.list) {
      if (n.dead || n._culled || !(n.rig.root.visible || n.kind === 'ped') || n.kind === 'contact') continue;
      const s = n.rig.root.scale.y, cx = n.pos.x - o.x, cz = n.pos.z - o.z;
      // head
      const hy = n.pos.y + 1.76 * s - o.y, tc = cx * d.x + hy * d.y + cz * d.z;
      if (tc > 0 && tc < bt) { const dx = cx - d.x * tc, dy = hy - d.y * tc, dz = cz - d.z * tc; if (dx * dx + dy * dy + dz * dz < 0.17 * 0.17) { bt = tc; best = { npc: n, t: tc, head: true }; continue; } }
      // body
      const dd = d.x * d.x + d.z * d.z; if (dd < 1e-6) continue;
      const t = (cx * d.x + cz * d.z) / dd; if (t < 0 || t > bt) continue;
      const ex = cx - d.x * t, ez = cz - d.z * t; if (ex * ex + ez * ez > 0.33 * 0.33) continue;
      const y = o.y + d.y * t - n.pos.y; if (y < 0.05 || y > 1.62 * s) continue;
      bt = t; best = { npc: n, t, head: false };
    }
    return best;
  }

  onDeath(n, by) {
    const g = this.g;
    if (by === 'player' || by === 'playerCar') {
      if (n.kind === 'cop') g.wanted.reportCrime('killCop', g.player.pos);
      else if (n.kind === 'ped') g.wanted.reportCrime(by === 'playerCar' ? 'runOver' : 'murder', g.player.pos);
      else if (n.kind === 'enemy') { g.wanted.reportCrime('gangKill', g.player.pos); g.addRep(1); }
    }
    // loot
    if (n.kind === 'enemy' || n.kind === 'cop') {
      g.items.drop('cash', n.pos.x + 0.6, n.pos.z, { amount: n.boss ? 2000 : 40 + Math.floor(Math.random() * 120) });
      if (Math.random() < 0.55) g.items.drop('ammo', n.pos.x - 0.5, n.pos.z + 0.4, { weapon: n.weapon });
      if (n.boss || Math.random() < 0.12) g.items.drop('armor_light', n.pos.x, n.pos.z - 0.6);
    } else if (n.kind === 'ped' && Math.random() < 0.5) g.items.drop('cash', n.pos.x + 0.5, n.pos.z, { amount: 5 + Math.floor(Math.random() * 40) });
    this.alert(n.pos, 40);
  }

  // ---- sidewalk corner graph for pedestrians ---------------------------------
  _corner(i, j, sx, sz) { return { i, j, sx, sz, x: CITY.roads[i] + sx * O, z: CITY.roadsZ[j] + sz * O }; }
  _nearestCorner(x, z) {
    const R = CITY.roads, RZ = CITY.roadsZ; let bi = 0, bj = 0;
    R.forEach((r, k) => { if (Math.abs(r - x) < Math.abs(R[bi] - x)) bi = k; });
    RZ.forEach((r, k) => { if (Math.abs(r - z) < Math.abs(RZ[bj] - z)) bj = k; });
    return this._corner(bi, bj, x > R[bi] ? 1 : -1, z > RZ[bj] ? 1 : -1);
  }
  _nextCorner(c) {
    const n = CITY.roads.length, nz = CITY.roadsZ.length, opts = [];
    const along1 = c.sx > 0 ? [c.i + 1, -1] : [c.i - 1, 1], along2 = c.sz > 0 ? [c.j + 1, -1] : [c.j - 1, 1];
    if (along1[0] >= 0 && along1[0] < n) opts.push(this._corner(along1[0], c.j, along1[1], c.sz), this._corner(along1[0], c.j, along1[1], c.sz));
    if (along2[0] >= 0 && along2[0] < nz) opts.push(this._corner(c.i, along2[0], c.sx, along2[1]), this._corner(c.i, along2[0], c.sx, along2[1]));
    opts.push(this._corner(c.i, c.j, -c.sx, c.sz), this._corner(c.i, c.j, c.sx, -c.sz)); // crosswalks
    return opts[Math.floor(Math.random() * opts.length)];
  }

  update(dt, ctx) {
    const P = ctx.playerPos, g = this.g;
    // keep the streets populated around the player
    this._spawnT -= dt;
    const peds = this.list.filter(n => n.kind === 'ped'), hr = this.world.hour;
    this.pedTarget = hr >= 1 && hr < 5 ? 14 : this.world.rain > 0.5 ? 22 : hr >= 17 && hr < 23 ? 40 : 34;
    if (this._spawnT <= 0 && peds.length < this.pedTarget) {
      this._spawnT = peds.length < this.pedTarget * 0.6 ? 0.08 : 0.4; const a = Math.random() * Math.PI * 2, r = 45 + Math.random() * 70;
      const c = this._nearestCorner(P.x + Math.cos(a) * r, P.z + Math.sin(a) * r);
      if (Math.hypot(c.x - P.x, c.z - P.z) > 35 && Math.abs(c.x) < 260 && c.z > -260 && c.z < 575) { const n = this.spawnPed(c.x + (Math.random() - 0.5) * 2, c.z + (Math.random() - 0.5) * 2); n.node = c; n.target = this._nextCorner(c); }
    }
    for (const n of this.list.slice()) {
      const d = Math.hypot(n.pos.x - P.x, n.pos.z - P.z);
      if ((n.kind === 'ped' && d > 160) || (n.dead && n.deadT > 30) || (n.kind === 'cop' && !n.guard && ctx.wanted.stars === 0 && (d > 70 || n.dead)) || (n.guard && d > 260)) { this.remove(n); continue; }
      n.t += dt; n.hitT = Math.max(0, (n.hitT || 0) - dt);
      n._culled = d >= 120; n.rig.root.visible = !n._culled && (!g.perf || g.perf.near(d, n));
      if (n.kind === 'ped' && !n.dead && d > 70) { n._acc = (n._acc || 0) + dt; if (n._acc < 0.1) continue; }
      const sdt = n._acc ? Math.min(0.15, n._acc) : dt; n._acc = 0;
      if (n.dead) { n.deadT += dt; } else if (n.kind === 'ped') this._ped(n, sdt, ctx); else if (n.kind === 'contact') this._contact(n, dt, ctx); else this._fighter(n, dt, ctx, d);
      // cars vs people
      if (!n.dead) for (const v of g.spawner.vehicles) {
        if (v.speed < 4 || (v.alt || 0) > 1) continue;
        for (const [cx, cz] of v.circles()) {
          const dx = n.pos.x - cx, dz = n.pos.z - cz, dist = Math.hypot(dx, dz);
          if (dist < 1.35) {
            const by = v.role === 'player' ? 'playerCar' : 'car';
            if (n.kind === 'contact') continue;
            n.damage(v.speed * (v.speed > 12 ? 9 : 4), { x: v.vx / v.speed, z: v.vz / v.speed }, by);
            n.vx = v.vx * 0.8 + dx / dist * 3; n.vz = v.vz * 0.8 + dz / dist * 3; n.pos.y += 0.3;
            if (!n.dead && n.kind === 'ped') g.voice.bark('ped', LINES.pedHit, 'pedHit', 4);
            g.sfx.thud(); break;
          }
        }
      }
      if (n.dead) { n.vx *= Math.exp(-dt * 4); n.vz *= Math.exp(-dt * 4); n.pos.x += n.vx * dt; n.pos.z += n.vz * dt; this.world.colliders.resolveCircle(n.pos, 0.3); }
      n.pos.y = this.world.groundHeight(n.pos.x, n.pos.z);
      const r = n.rig.root; r.position.set(n.pos.x, n.pos.y + (n.dead ? 0.16 * Math.min(1, n.deadT * 3) : 0), n.pos.z); r.rotation.y = n.facing;
      if (r.visible) poseHuman(n.rig, { speed: n.moveSpeed || 0, phase: n.phase, aiming: n.aiming, twoHanded: n.weapon === 'rifle' || n.weapon === 'shotgun', dead: n.dead, deadT: n.deadT, fallDir: n.fallDir, cower: n.cower && n.fleeT > 0, talk: n.talking, phone: n.onPhone, handsUp: n.handsUp && !n.dead, t: n.t });
      if (n.umbrella) n.umbrella.visible = r.visible && !n.dead && n.kind === 'ped' && this.g.world.rain > 0.35 && !(n.fleeT > 0) && !n.handsUp;
      if (r.visible && n.hitT > 0 && !n.dead) r.position.x += (Math.random() - 0.5) * 0.06;
    }
  }

  _move(n, dx, dz, speed, dt) {
    const L = Math.hypot(dx, dz); if (L < 1e-3) { n.moveSpeed = 0; return; }
    n.vx = dx / L * speed; n.vz = dz / L * speed; n.pos.x += n.vx * dt; n.pos.z += n.vz * dt;
    this.world.colliders.resolveCircle(n.pos, 0.35);
    // light separation from other people
    for (const o of this.list) { if (o === n || o.dead) continue; const ex = n.pos.x - o.pos.x, ez = n.pos.z - o.pos.z, e = Math.hypot(ex, ez); if (e > 0 && e < 0.7) { n.pos.x += ex / e * (0.7 - e) * 0.5; n.pos.z += ez / e * (0.7 - e) * 0.5; } }
    n.moveSpeed = speed; n.phase += dt * (2.2 + speed * 1.45);
  }
  _face(n, x, z, dt, k = 10) {
    const want = Math.atan2(x - n.pos.x, z - n.pos.z); let d = ((want - n.facing + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; n.facing += d * Math.min(1, dt * k);
  }

  _ped(n, dt, ctx) {
    n.aiming = false; n.talking = false; n.onPhone = false;
    const P0 = ctx.playerPos, g = this.g;
    // a witness on the phone to the police: stands still, talking, looking at you
    if (n.calling) { n.moveSpeed = 0; n.talking = true; this._face(n, P0.x, P0.z, dt, 4); return; }
    if (n.fleeT > 0) {
      n.fleeT -= dt;
      if (n.cower) { n.moveSpeed = 0; return; }
      const dx = n.pos.x - n.fleeFrom.x, dz = n.pos.z - n.fleeFrom.z; this._move(n, dx, dz, 6.5, dt); this._face(n, n.pos.x + dx, n.pos.z + dz, dt);
      if (n.fleeT <= 0) { n.cower = false; n.node = this._nearestCorner(n.pos.x, n.pos.z); n.target = this._nextCorner(n.node); }
      return;
    }
    // held up at gunpoint: hands go up, then they run once you lower the gun
    const dPl = Math.hypot(P0.x - n.pos.x, P0.z - n.pos.z);
    if (!ctx.playerVehicle && g.player.aiming && dPl < 13 && Math.abs(angDiff(Math.atan2(n.pos.x - P0.x, n.pos.z - P0.z), g.rig.yaw)) < 0.22) {
      if (!n.handsUp) g.voice.bark(Math.random() < 0.5 ? 'ped' : 'pedF', LINES.pedHandsUp, 'pedHandsUp', 5);
      n.handsUp = true; n.handsT = 2.2; n.moveSpeed = 0; n.act = 'walk'; n.buddy = null; this._face(n, P0.x, P0.z, dt, 6); return;
    }
    if (n.handsT > 0) { n.handsT -= dt; n.moveSpeed = 0; if (n.handsT <= 0) { n.handsUp = false; n.fleeT = 5; n.fleeFrom = { x: P0.x, z: P0.z }; } return; }
    // little street-life routines: phone calls, chatting in pairs, looking around
    n.actT -= dt;
    if (n.act !== 'walk') {
      n.moveSpeed = 0;
      if (n.act === 'phone') n.onPhone = true;
      else if (n.act === 'chat') { if (!n.buddy || n.buddy.dead || n.buddy.fleeT > 0 || n.buddy.act !== 'chat') n.actT = 0; else { n.talking = Math.sin(n.t * 0.8 + n.phase) > 0; this._face(n, n.buddy.pos.x, n.buddy.pos.z, dt, 4); } }
      else if (n.act === 'look') n.facing += Math.sin(n.t * 0.7) * dt * 0.7;
      if (n.actT <= 0) { n.act = 'walk'; n.buddy = null; n.actT = 6 + Math.random() * 12; }
      return;
    }
    if (n.actT <= 0 && !n.jogger) {
      const r = Math.random(), wet = this.world.rain > 0.35; n.actT = 5 + Math.random() * 9;
      if (!wet && r < 0.28) n.act = 'phone';
      else if (!wet && r < 0.6) { const b = this.list.find(o => o !== n && o.kind === 'ped' && !o.dead && o.act === 'walk' && !o.jogger && !(o.fleeT > 0) && Math.hypot(o.pos.x - n.pos.x, o.pos.z - n.pos.z) < 5); if (b) { n.act = b.act = 'chat'; n.buddy = b; b.buddy = n; b.actT = n.actT; } }
      else if (r < 0.72) n.act = 'look';
      else n.actT = 8 + Math.random() * 10;
    }
    if (!n.target) n.target = this._nextCorner(n.node || this._nearestCorner(n.pos.x, n.pos.z));
    const dx = n.target.x - n.pos.x, dz = n.target.z - n.pos.z;
    if (Math.hypot(dx, dz) < 0.8) { n.node = n.target; n.target = this._nextCorner(n.node); return; }
    // wait at crosswalks if a car is coming
    let wait = false;
    if (n.target.i === n.node?.i && n.target.j === n.node?.j) for (const v of this.g.spawner.vehicles) if (v.speed > 4 && Math.hypot(v.pos.x - n.pos.x, v.pos.z - n.pos.z) < 22) { wait = true; break; }
    if (wait) { n.moveSpeed = 0; return; }
    this._move(n, dx, dz, n.speed * (this.world.rain > 0.35 && !n.umbrella ? 1.6 : 1), dt); this._face(n, n.target.x, n.target.z, dt, 6);
    // shoved by the player
    const P = ctx.playerPos, dP = Math.hypot(P.x - n.pos.x, P.z - n.pos.z);
    if (!ctx.playerVehicle && dP < 0.9) this.g.voice.bark(Math.random() < 0.5 ? 'ped' : 'pedF', LINES.pedBump, 'pedBump', 8);
    // people recognise you once your reputation grows
    else if (!ctx.playerVehicle && dP < 3 && (this.g.progress?.rep || 0) >= 25) this.g.voice.bark(Math.random() < 0.5 ? 'ped' : 'pedF', LINES.pedFan, 'pedFan', 25);
  }

  _contact(n, dt, ctx) {
    const P = ctx.playerPos, d = Math.hypot(P.x - n.pos.x, P.z - n.pos.z);
    if (d < 12) this._face(n, P.x, P.z, dt, 3);
    n.talking = this.g.voice.speaking && this.g.story?.talkingTo === n.speaker; n.moveSpeed = 0;
  }

  _fighter(n, dt, ctx, d) {
    const g = this.g, P = ctx.playerPos, W = NPC_WEAPONS[n.weapon || 'pistol'];
    const isCop = n.kind === 'cop', stars = ctx.wanted.stars;
    if (isCop) { n.hostile = stars >= 2; if (stars === 0) { this._move(n, n.home.x - n.pos.x, n.home.z - n.pos.z, 2, dt); n.aiming = false; return; } }
    const los = d < 70 && this.world.colliders.raycast(n.pos.x, n.pos.z, P.x, P.z) >= 1;
    if (!n.alerted && los && d < 30) { n.alerted = true; if (n.kind === 'enemy') g.voice.bark('thug', LINES.thug, 'thug', 5); }
    if (!n.alerted || ctx.playerDead) { n.aiming = false; n.moveSpeed = 0; return; }
    if (isCop && stars === 1) { // try to cuff you instead of shooting
      n.aiming = false; this._face(n, P.x, P.z, dt); if (d > 1.6) this._move(n, P.x - n.pos.x, P.z - n.pos.z, 5.2, dt); else n.moveSpeed = 0;
      if (los && d < 14) g.voice.bark('cop', LINES.copFreeze, 'copFreeze', 6); return;
    }
    n.aiming = los && d < W.range * 1.6; this._face(n, P.x, P.z, dt, 12);
    // movement: hold preferred range, strafe; chase if no line of sight
    n.strafeT -= dt; if (n.strafeT <= 0) { n.strafeT = 1.2 + Math.random() * 2; n.strafe *= -1; }
    const dx = P.x - n.pos.x, dz = P.z - n.pos.z, L = Math.max(0.01, d);
    let mx = 0, mz = 0, sp = 3.2;
    if (!los || d > n.range + 3) { mx = dx / L; mz = dz / L; sp = 4.8; }
    else if (d < n.range - 4) { mx = -dx / L; mz = -dz / L; sp = 3.2; }
    else { mx = -dz / L * n.strafe; mz = dx / L * n.strafe; sp = 2.4; }
    if (n.boss) sp *= 0.7;
    this._move(n, mx, mz, sp, dt);
    // shooting
    n.fireCd -= dt;
    if (n.aiming && n.fireCd <= 0) {
      if (n.burst <= 0) n.burst = W.burst;
      n.burst--; n.fireCd = n.burst > 0 ? W.rate : 0.8 + Math.random() * 1.4;
      const from = new THREE.Vector3(n.pos.x + Math.sin(n.facing) * 0.5, n.pos.y + 1.35, n.pos.z + Math.cos(n.facing) * 0.5);
      const pv = ctx.playerVehicle, moving = pv ? pv.speed : (g.player.moving ? 4 : 0);
      let acc = W.acc * Math.max(0.15, 1 - d / (W.range * 1.8)) * (moving > 10 ? 0.45 : moving > 3 ? 0.7 : 1) * (g.difficulty || 1);
      if (g.player.aiming) acc *= 1.1;
      const hit = Math.random() < acc;
      const to = new THREE.Vector3(P.x, P.y + 1.2, P.z);
      if (!hit) to.add(new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 1.5, (Math.random() - 0.5) * 3));
      g.fx.tracer(from, to); g.fx.muzzle(from.x, from.y, from.z, true);
      g.sfx.gun(W.sound, Math.max(0.15, 1 - d / 120));
      if (hit) { if (pv) { pv.damage(W.dmg * 0.6); g.damagePlayer(W.dmg * 0.35, from); } else g.damagePlayer(W.dmg, from); }
      else if (d < 12) g.sfx.whiz();
    }
  }
}
