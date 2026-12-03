// =============================================================================
// WeaponSystem.js — guns, ammo, aiming, recoil, hit detection, grenades.
//
//   • Hold RMB to aim: over-the-shoulder zoom, tighter spread, aim assist that
//     gently pulls the crosshair onto the nearest hostile (toggle in settings).
//   • LMB fires. Spread blooms with each shot and recovers; moving widens it.
//   • Bullets are hitscan from the camera through the crosshair, so what you
//     see is what you hit. Headshots deal 2.5×. Buildings stop bullets.
//   • 1-4 or mouse wheel switches weapon, R reloads (on foot), G throws a
//     pipe bomb. In a car, hold RMB to lean out and do drive-bys.
// To add a weapon: add a row to WEAPONS and a model in Characters.buildGun().
// =============================================================================
import * as THREE from 'three';

export const WEAPONS = {
  pistol:  { name: '.38 Snub', slot: 1, dmg: 30, rate: 0.24, mag: 8,  spread: 0.018, aimSpread: 0.004, bloom: 0.012, range: 90,  pellets: 1, auto: false, recoil: 0.025, reload: 1.1, sound: 'pistol', twoHanded: false, driveBy: true },
  smg:     { name: 'Mac-10',   slot: 2, dmg: 17, rate: 0.075, mag: 30, spread: 0.04,  aimSpread: 0.016, bloom: 0.006, range: 70,  pellets: 1, auto: true,  recoil: 0.012, reload: 1.6, sound: 'smg', twoHanded: false, driveBy: true },
  shotgun: { name: 'Pump 12',  slot: 3, dmg: 13, rate: 0.85, mag: 6,  spread: 0.08,  aimSpread: 0.055, bloom: 0.0,   range: 38,  pellets: 9, auto: false, recoil: 0.09, reload: 2.4, sound: 'shotgun', twoHanded: true },
  rifle:   { name: 'Carbine',  slot: 4, dmg: 36, rate: 0.11, mag: 30, spread: 0.03,  aimSpread: 0.003, bloom: 0.005, range: 160, pellets: 1, auto: true,  recoil: 0.018, reload: 1.9, sound: 'rifle', twoHanded: true },
};
export const ORDER = ['pistol', 'smg', 'shotgun', 'rifle'];

const _ray = new THREE.Raycaster();
export class WeaponSystem {
  constructor(game) {
    this.g = game;
    this.inv = { pistol: { mag: 8, reserve: 40 } }; // owned weapons → ammo
    this.current = 'pistol'; this.grenades = 0;
    this.cd = 0; this.reloadT = 0; this.bloom = 0; this.hitMarkT = 0; this.projectiles = [];
  }
  get w() { return WEAPONS[this.current]; }
  get ammo() { return this.inv[this.current]; }
  give(id, rounds = WEAPONS[id].mag * 3) {
    const had = !!this.inv[id];
    if (!had) this.inv[id] = { mag: WEAPONS[id].mag, reserve: 0 };
    this.inv[id].reserve += rounds; if (!had) this.current = id; return !had;
  }
  serialize() { return { inv: this.inv, current: this.current, grenades: this.grenades }; }
  load(d) { if (d && d.inv) { this.inv = d.inv; this.current = d.current in this.inv ? d.current : 'pistol'; this.grenades = d.grenades || 0; } }
  select(id) { if (this.inv[id] && id !== this.current) { this.current = id; this.reloadT = 0; this.cd = 0.25; this.g.sfx.click(1400, 0.03); } }
  cycle(d) { const owned = ORDER.filter(k => this.inv[k]); const i = owned.indexOf(this.current); this.select(owned[(i + d + owned.length) % owned.length]); }
  reload() {
    const a = this.ammo, w = this.w; if (this.reloadT > 0 || a.mag >= w.mag || a.reserve <= 0) return;
    this.reloadT = w.reload; this.g.sfx.reload(w.reload);
  }
  // current crosshair spread (radians)
  spread(player) {
    const w = this.w, base = player.aiming ? w.aimSpread : w.spread;
    return base * (player.moving ? (player.aiming ? 1.4 : 1.6) : 1) * (player.vehicle ? 1.8 : 1) + this.bloom;
  }

  update(dt, input, player, cam) {
    this.cd -= dt; this.bloom = Math.max(0, this.bloom - dt * 0.12); this.hitMarkT -= dt;
    for (const k of ['Digit1', 'Digit2', 'Digit3', 'Digit4']) if (input.hit(k)) this.select(ORDER[+k.slice(5) - 1]);
    if (input.wheel) { this.cycle(Math.sign(input.wheel)); }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { const a = this.ammo, n = Math.min(this.w.mag - a.mag, a.reserve); a.mag += n; a.reserve -= n; }
    }
    const canFire = !player.vehicle ? player.state === 'onFoot' : (player.aiming && this.w.driveBy);
    if (!player.vehicle && input.hit('KeyR')) this.reload();
    if (input.hit('KeyG') && !player.vehicle && this.grenades > 0) this.throwGrenade(player, cam);
    if (canFire && input.fire && this.cd <= 0 && this.reloadT <= 0 && (this.w.auto || input.firePressed || this._released || (this.g.touch && this.lock))) {
      const a = this.ammo;
      if (a.mag > 0) { this.fire(player, cam); a.mag--; this.cd = this.w.rate; if (a.mag === 0) this.reload(); }
      else if (input.firePressed) { this.g.sfx.click(300, 0.05); this.reload(); }
      this._released = false;
    }
    if (!input.fire) this._released = true;
    // aim assist: nudge the camera towards the closest hostile near the crosshair
    // touch: lock-on. Aiming (or holding FIRE) snaps to the nearest threat in a wide cone
    // and stays on it until it dies or leaves view; a quick swipe breaks the lock.
    const touch = !!this.g.touch;
    if (touch && player.aiming && !player.vehicle && this.g.settings.aimAssist) {
      let L = this.lock;
      if (L && (L.dead || !L.hostile || Math.hypot(L.pos.x - player.pos.x, L.pos.z - player.pos.z) > 70 || (this.g.touch.swipe || 0) > 60)) L = null;
      if (!L) { const t = this._assistTarget(cam.camera, 0.62, 65); L = t ? t.npc : null; if (L) this.g.sfx.click(1400, 0.03); }
      this.lock = L; if (this.g.touch) this.g.touch.swipe = 0;
    } else this.lock = null;
    if (player.aiming && this.g.settings.aimAssist) {
      const L = this.lock, t = L ? { x: L.pos.x, y: L.pos.y + 1.25, z: L.pos.z } : this._assistTarget(cam.camera, 0.14);
      const k = L ? 12 : 5;
      if (t) { const dx = t.x - cam.camera.position.x, dz = t.z - cam.camera.position.z; const want = Math.atan2(dx, dz); let d = ((want - cam.yaw + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; cam.yaw += d * Math.min(1, dt * k);
        // and vertically: compare the target's elevation angle with the view direction's
        const cd = new THREE.Vector3(); cam.camera.getWorldDirection(cd); const h = Math.hypot(dx, dz);
        const wantP = Math.atan2(t.y - cam.camera.position.y, h), cur = Math.asin(Math.max(-1, Math.min(1, cd.y)));
        cam.pitch -= (wantP - cur) * Math.min(1, dt * (L ? 10 : 4)); }
    }
    this._updateProjectiles(dt);
  }

  _assistTarget(camera, cone, range = 80) {
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir); let best = null, bestA = cone;
    for (const n of this.g.npcs.list) {
      if (n.dead || !n.hostile) continue;
      const to = new THREE.Vector3(n.pos.x, n.pos.y + 1.25, n.pos.z).sub(camera.position), d = to.length(); if (d > range) continue;
      const a = to.normalize().angleTo(dir);
      if (a < bestA && this.g.world.colliders.raycast(camera.position.x, camera.position.z, n.pos.x, n.pos.z) >= 1) { bestA = a; best = { x: n.pos.x, y: n.pos.y + 1.25, z: n.pos.z, npc: n }; }
    }
    return best;
  }

  fire(player, cam) {
    const w = this.w, g = this.g, camera = cam.camera, base = new THREE.Vector3(); camera.getWorldDirection(base);
    // bullet magnetism: when a hostile is very near the crosshair, aim the shot at its chest
    if (g.settings.aimAssist && player.aiming) { const t = this.lock && !this.lock.dead ? { x: this.lock.pos.x, y: this.lock.pos.y + 1.25, z: this.lock.pos.z } : this._assistTarget(camera, g.touch ? 0.08 : 0.035); if (t) base.set(t.x, t.y, t.z).sub(camera.position).normalize(); }
    const muzzle = player.muzzlePoint();
    const sp = this.spread(player);
    let anyHit = false, kill = false, head = false;
    for (let p = 0; p < w.pellets; p++) {
      const dir = base.clone();
      const r = sp * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
      const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize(), up = new THREE.Vector3().crossVectors(right, dir);
      dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      const res = this.trace(camera.position, dir, w.range, player.vehicle);
      g.fx.tracer(muzzle, res.point);
      if (res.npc) { anyHit = true; head = head || res.head; const dead = res.npc.damage(w.dmg * (res.head ? 2.5 : 1), dir, 'player'); kill = kill || dead; g.fx.blood(res.point.x, res.point.y, res.point.z, dir); }
      else if (res.vehicle) { anyHit = true; res.vehicle.damage(w.dmg * 0.45); res.vehicle.lastHitByPlayer = true; g.fx.sparks(res.point.x, res.point.y, res.point.z, 5); g.sfx.ping(); g.onVehicleShot(res.vehicle); }
      else if (res.surface) g.fx.dust(res.point.x, res.point.y, res.point.z);
    }
    g.fx.muzzle(muzzle.x, muzzle.y, muzzle.z); g.fx.shell(muzzle.x, muzzle.y, muzzle.z);
    g.sfx.gun(w.sound);
    this.bloom = Math.min(0.08, this.bloom + w.bloom);
    cam.recoil(w.recoil);
    if (anyHit) { this.hitMarkT = 0.18; this.hitKill = kill; this.hitHead = head; g.sfx.hitmark(kill); }
    g.onShot(player.pos);
  }

  // Hitscan: nearest of NPC, vehicle, building or ground along the ray.
  trace(origin, dir, range, ignoreVehicle) {
    const g = this.g; let best = range, out = { point: null };
    const end = origin.clone().addScaledVector(dir, range);
    const bt = g.world.colliders.raycast(origin.x, origin.z, end.x, end.z);
    if (bt < 1) { best = range * bt; out.surface = 'wall'; }
    if (dir.y < -0.001) { const tg = (origin.y - 0) / -dir.y; if (tg < best) { best = tg; out.surface = 'ground'; } }
    const n = g.npcs.raycast(origin, dir, best);
    if (n) { best = n.t; out = { npc: n.npc, head: n.head }; }
    for (const v of g.spawner.vehicles) {
      if (v === ignoreVehicle || !v.mesh.visible) continue;
      const c = new THREE.Vector3(v.pos.x, v.y + 0.7, v.pos.z), oc = c.sub(origin), t = oc.dot(dir);
      if (t < 0 || t > best) continue;
      if (oc.lengthSq() - t * t < 1.5 * 1.5) { best = t; out = { vehicle: v }; }
    }
    const H = g.spawner.heli;
    if (H.active && !H.down && !H.leaving) { const oc = H.pos.clone().sub(origin), t = oc.dot(dir); if (t > 0 && t < best + 40 && oc.lengthSq() - t * t < 2.6 * 2.6) { best = t; out = { vehicle: H.proxy }; } }
    out.point = origin.clone().addScaledVector(dir, best); out.t = best; return out;
  }

  throwGrenade(player, cam) {
    this.grenades--; const d = new THREE.Vector3(); cam.camera.getWorldDirection(d);
    const p = { pos: player.muzzlePoint(), vel: new THREE.Vector3(d.x * 17, Math.max(4, d.y * 17 + 6), d.z * 17), t: 2.2, mesh: new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.2, 8), new THREE.MeshStandardMaterial({ color: '#5a6a3a' })) };
    this.g.scene.add(p.mesh); this.projectiles.push(p); this.g.sfx.whoosh();
  }
  _updateProjectiles(dt) {
    for (const p of this.projectiles.slice()) {
      p.vel.y -= 20 * dt; p.pos.addScaledVector(p.vel, dt); p.t -= dt;
      const gy = this.g.world.groundHeight(p.pos.x, p.pos.z) + 0.08;
      if (p.pos.y < gy) { p.pos.y = gy; p.vel.y *= -0.35; p.vel.x *= 0.6; p.vel.z *= 0.6; }
      const hit = this.g.world.colliders.resolveCircle(p.pos, 0.1); if (hit) { p.vel.x *= -0.4; p.vel.z *= -0.4; }
      p.mesh.position.copy(p.pos); p.mesh.rotation.x += dt * 12;
      if (p.t <= 0) { this.g.scene.remove(p.mesh); this.projectiles.splice(this.projectiles.indexOf(p), 1); this.g.explode(p.pos, 8, 140, 'player'); }
    }
  }
}
