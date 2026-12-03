// =============================================================================
// PlayerController.js — Mateo Vega: third-person character + state machine.
//
// States
//   onFoot    WASD move, Shift sprint, Space jump, RMB aim, LMB shoot
//   entering  walks to the driver's door, then takes the seat (F)
//   driving   W/S throttle-brake, A/D steer, Space handbrake, Shift nitrous,
//             hold RMB to lean out for drive-bys
//   exiting   steps out on the driver's side (F, below ~22 mph)
//   dead      WASTED — the game respawns you at Solis General
//
// Health + armour: armour soaks damage first (better armour also reduces it).
// The controller reports events through `hooks` so missions can listen in.
// =============================================================================
import * as THREE from 'three';
import { lerpAngle } from './CameraRig.js';
import { buildHuman, poseHuman, attachWeapon, OUTFITS } from './Characters.js';
import { WEAPONS } from './WeaponSystem.js';
import { CITY } from './World.js';
import { SEA_X } from './VehiclePhysics.js';

// Parachute canopy (shown while gliding down after bailing out of an aircraft).
function buildCanopy() {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(3.2, 16, 6, 0, Math.PI * 2, 0, Math.PI / 3.2); geo.scale(1.4, 0.55, 0.9);
  const cols = new Float32Array(geo.attributes.position.count * 3), cA = new THREE.Color('#ff2f8f'), cB = new THREE.Color('#2ff3ff');
  for (let i = 0; i < geo.attributes.position.count; i++) { const x = geo.attributes.position.getX(i), c = Math.floor((x + 4.5) / 1.5) % 2 ? cA : cB; cols.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const can = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); can.position.y = 4.2; can.castShadow = true; g.add(can);
  const lp = []; for (const [x, z] of [[-3.6, -1.2], [3.6, -1.2], [-3.6, 1.2], [3.6, 1.2], [0, 2.4], [0, -2.4]]) lp.push(x, 5.4 - Math.abs(x) * 0.35, z, 0, 1.6, 0);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x222222 }))); g.visible = false; return g;
}

export class PlayerController {
  constructor(scene, world, effects, hooks) {
    this.scene = scene; this.world = world; this.fx = effects; this.hooks = hooks;
    this.model = buildHuman(OUTFITS.mateo); scene.add(this.model.root);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector2(); this.vy = 0; this.grounded = true;
    this.facing = 0; this.moving = false; this.aiming = false; this.sprinting = false;
    this.state = 'onFoot'; this.vehicle = null; this.stateT = 0; this.phase = 0; this.prompt = '';
    this.chute = null; this.canopy = buildCanopy(); scene.add(this.canopy);
    this.maxHealth = 100; this.health = 100; this.armor = 0; this.armorName = ''; this.armorMul = 1; this.adrenaline = 0; this.stepT = 0;
  }
  // Swap clothes: rebuild the rig with a new colour set (keeps skin + hair).
  setOutfit(o) {
    const old = this.model, vis = old.root.visible; this.scene.remove(old.root);
    this.model = buildHuman({ ...OUTFITS.mateo, shades: false, rolled: false, cap: null, chain: false, vest: false, ...o }); this.model.root.visible = vis; this.scene.add(this.model.root);
  }
  get dead() { return this.state === 'dead'; }
  teleport(x, z, facing = 0) { this.chute = null; this.canopy.visible = false; this.grounded = true; this.pos.set(x, this.world.groundHeight(x, z), z); this.facing = facing; this.vel.set(0, 0); this.vy = 0; this.model.root.visible = true; this.state = 'onFoot'; this.vehicle = null; this.model.root.rotation.x = 0; this.model.root.children[this.model.root.children.length - 1].visible = true; }
  addArmor(n, name, mul = 1) { this.armor = Math.min(150, this.armor + n); if (mul < this.armorMul || !this.armorName || n >= 100) { this.armorName = name; this.armorMul = Math.min(this.armorMul, mul); } }
  // Returns true when this hit killed Mateo.
  takeDamage(d) {
    if (this.dead) return false; d *= this.armorMul;
    if (this.armor > 0) { const a = Math.min(this.armor, d * 0.8); this.armor -= a; d -= a; if (this.armor <= 0) { this.armorName = ''; this.armorMul = 1; } }
    this.health -= d; if (this.health <= 0) { this.health = 0; this.state = 'dead'; this.stateT = 0; this.deadT = 0; return true; } return false;
  }
  muzzlePoint() {
    if (this.vehicle) { const v = this.vehicle; return new THREE.Vector3(v.pos.x + v.fwdZ * 1.1, v.y + 1.3, v.pos.z - v.fwdX * 1.1); }
    return new THREE.Vector3(this.pos.x + Math.sin(this.facing) * 0.55 - Math.cos(this.facing) * 0.28, this.pos.y + 1.38, this.pos.z + Math.cos(this.facing) * 0.55 + Math.sin(this.facing) * 0.28);
  }

  update(dt, input, cam, vehicles, weapon) {
    this.stateT += dt; this.prompt = '';
    switch (this.state) {
      case 'onFoot': this._onFoot(dt, input, cam, vehicles); break;
      case 'entering': this._entering(dt); break;
      case 'driving': this._driving(dt, input); break;
      case 'exiting': this._exiting(dt); break;
      case 'dead': this.deadT += dt; break;
    }
    attachWeapon(this.model, this.state === 'onFoot' ? weapon : null);
    this._animate(dt, cam, weapon, input);
  }

  _onFoot(dt, input, cam, vehicles) {
    const f = cam.forward(), r = { x: -f.z, z: f.x };
    const mx = input.axis('KeyA', 'KeyD'), mz = input.axis('KeyS', 'KeyW');
    let dx = f.x * mz + r.x * mx, dz = f.z * mz + r.z * mx; const L = Math.hypot(dx, dz);
    this.aiming = input.rmb || input.gpAim;
    this.sprinting = (input.down('ShiftLeft') || input.down('ShiftRight') || input.gpSprint || input.tSprint) && !this.aiming;
    let spd = this.aiming ? 3.4 : this.sprinting ? 9 : 5.2;
    if (this.chute === 'open') { spd = 9; this.aiming = false; this.sprinting = false; }
    if (L > 1) { dx /= L; dz /= L; }
    const k = 1 - Math.exp(-dt * (this.grounded ? 12 : this.chute === 'open' ? 1.2 : 2.5));
    this.vel.x += (dx * spd - this.vel.x) * k; this.vel.y += (dz * spd - this.vel.y) * k;
    this.moving = L > 0.1;
    this.firing = input.fire;
    if (this.aiming || input.fire) this.facing = lerpAngle(this.facing, cam.yaw, 1 - Math.exp(-dt * 22));
    else if (this.moving) this.facing = lerpAngle(this.facing, Math.atan2(dx, dz), 1 - Math.exp(-dt * 12));
    if (this.grounded && (input.hit('Space') || input.gpJump)) { this.vy = 6.4; this.grounded = false; this.hooks.sfx?.('jump'); }
    else if (this.chute === 'fall' && (input.hit('Space') || input.gpJump)) { this.chute = 'open'; this.canopy.visible = true; this.hooks.sfx?.('chute'); }
    this.vy -= 19 * dt; if (this.chute === 'open') this.vy = Math.max(this.vy, -3.6); else this.vy = Math.max(this.vy, -55);
    this.pos.y += this.vy * dt;
    if (this.chute === 'fall') this.prompt = 'SPACE  Open parachute';
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt;
    const gy = this.world.groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y <= gy) {
      if (!this.grounded) { this.hooks.sfx?.('land'); if (this.vy < -21) this.hooks.fallDamage?.(Math.min(999, (-this.vy - 21) * 12 + 40)); }
      this.pos.y = gy; this.vy = 0; this.grounded = true; this.chute = null; this.canopy.visible = false;
      if (this.pos.x > SEA_X && this.pos.x < 1800) { this.pos.set(CITY.bounds.maxX - 3, this.world.groundHeight(CITY.bounds.maxX - 3, this.pos.z), Math.max(CITY.bounds.minZ + 2, Math.min(CITY.bounds.maxZ - 2, this.pos.z))); this.hooks.toast?.('You swam back to the beach'); }
    }
    if (this.canopy.visible) { this.canopy.position.copy(this.pos); this.canopy.rotation.set(-this.vel.y * 0.02, this.facing, this.vel.x * 0.02); }
    if (this.pos.y < 25) this.world.colliders.resolveCircle(this.pos, 0.38);
    for (const v of vehicles) {
      for (const [cx, cz] of v.circles()) {
        if ((v.alt || 0) > 1) continue; const ddx = this.pos.x - cx, ddz = this.pos.z - cz, d = Math.hypot(ddx, ddz), R = v.radius + 0.38;
        if (d < R && d > 0) {
          this.pos.x += ddx / d * (R - d); this.pos.z += ddz / d * (R - d);
          if (v.speed > 8 && this.grounded) { this.vel.set(v.vx * 0.6 + ddx / d * 4, v.vz * 0.6 + ddz / d * 4); this.vy = 4; this.grounded = false; this.hooks.hitByCar?.(v); }
        }
      }
    }
    const hs = this.vel.length(); if (this.grounded && hs > 1) { this.stepT -= dt * hs; if (this.stepT <= 0) { this.stepT = 2.6; this.hooks.sfx?.('step'); } }
    let near = null, nd = 5.2;
    if (this.grounded) for (const v of vehicles) { if (v.disabled || (v.alt || 0) > 1) continue; const d = Math.hypot(v.pos.x - this.pos.x, v.pos.z - this.pos.z) - (v.isBoat ? 4 : v.isHeli ? 1.5 : 0); if (d < nd) { nd = d; near = v; } }
    this.nearVehicle = near;
    if (near) this.prompt = near.role === 'parked' || near.playerOwned ? 'F  Get in' : near.role === 'police' ? (near.kind === 'tank' ? 'F  Hijack the tank' : 'F  Steal police car') : 'F  Carjack';
    if (near && (input.hit('KeyF') || input.gpEnter)) { this.vehicle = near; this.state = 'entering'; this.stateT = 0; this.hooks.onBeginEnter?.(near); }
  }

  _doorPoint(v) { const lx = v.fwdZ, lz = -v.fwdX; return { x: v.pos.x + lx * 1.5 + v.fwdX * 0.4, z: v.pos.z + lz * 1.5 + v.fwdZ * 0.4 }; }
  _entering(dt) {
    const v = this.vehicle, d = this._doorPoint(v), dx = d.x - this.pos.x, dz = d.z - this.pos.z, L = Math.hypot(dx, dz);
    this.moving = true; this.facing = lerpAngle(this.facing, Math.atan2(dx, dz), 0.3);
    if (L > 0.3 && this.stateT < 0.8) { const s = Math.min(L, 7 * dt); this.pos.x += dx / L * s; this.pos.z += dz / L * s; }
    else { this.state = 'driving'; this.stateT = 0; this.model.root.visible = false; this.hooks.onEnterVehicle?.(v); }
  }
  _driving(dt, input) {
    const v = this.vehicle, c = v.control;
    c.throttle = Math.max(input.down('KeyW') || input.down('ArrowUp') ? 1 : 0, input.gpThrottle || 0, input.tThrottle || 0);
    c.brake = Math.max(input.down('KeyS') || input.down('ArrowDown') ? 1 : 0, input.gpBrake || 0, input.tBrake || 0);
    // steering: digital keys ramp in (no twitchy full-lock taps); analog input passes straight through
    const raw = Math.max(-1, Math.min(1, input.axis('KeyA', 'KeyD'))), digital = Math.abs(raw) === 1 || raw === 0;
    c.steer = digital ? c.steer + (raw - c.steer) * Math.min(1, dt * (raw === 0 ? 10 : 6)) : raw;
    c.handbrake = input.down('Space') || !!input.gpHandbrake;
    c.nitro = input.down('ShiftLeft') || input.down('ShiftRight') || !!input.gpNitro;
    this.aiming = input.rmb || !!input.gpAimCar;
    this.pos.set(v.pos.x, v.y, v.pos.z); this.moving = false;
    if (input.hit('KeyF') || input.gpEnter) {
      if (v.canExit ? v.canExit() : v.speed < 10) { this.state = 'exiting'; this.stateT = 0; }
      else if ((v.isPlane || v.isHeli) && v.alt > 25) this._bail(v);
      else this.hooks.toast?.(v.isPlane || v.isHeli ? 'Land first, or climb above 25 m to bail out' : v.isBoat ? 'Slow down near the beach to get out' : 'Slow down to get out');
    }
  }
  _exiting() {
    const v = this.vehicle; Object.assign(v.control, { throttle: 0, brake: 1, steer: 0, handbrake: true, nitro: false });
    if (this.stateT < 0.25) return;
    const d = v.isBoat ? { x: CITY.bounds.maxX - 3, z: Math.max(CITY.bounds.minZ + 2, Math.min(CITY.bounds.maxZ - 2, v.pos.z)) } : this._doorPoint(v); this.pos.set(d.x, this.world.groundHeight(d.x, d.z), d.z);
    this.world.colliders.resolveCircle(this.pos, 0.4);
    this.facing = v.heading; this.model.root.visible = true; this.state = 'onFoot'; this.vehicle = null; this.aiming = false;
    Object.assign(v.control, { throttle: 0, brake: 0, steer: 0, handbrake: true, nitro: false });
    this.hooks.onExitVehicle?.(v);
  }
  // Jump out of an aircraft in flight: freefall, then Space opens the chute.
  _bail(v) {
    const lx = v.fwdZ, lz = -v.fwdX;
    this.pos.set(v.pos.x + lx * 2.5, v.y - 0.5, v.pos.z + lz * 2.5); this.vel.set(v.vx * 0.4, v.vz * 0.4); this.vy = 0; this.grounded = false; this.chute = 'fall';
    this.facing = v.heading; this.model.root.visible = true; this.state = 'onFoot'; this.vehicle = null; this.aiming = false;
    Object.assign(v.control, { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false });
    this.hooks.onExitVehicle?.(v); this.hooks.toast?.('Bailed out! Press SPACE to open your parachute');
  }
  forceExit() { if (this.vehicle) { this.stateT = 1; this._exiting(); } }

  _animate(dt, cam, weapon) {
    const m = this.model, root = m.root;
    root.position.copy(this.pos); root.rotation.y = this.facing;
    const speed = this.state === 'onFoot' ? this.vel.length() : this.state === 'entering' ? 5 : 0;
    this.phase += dt * (2.2 + speed * 1.45);
    poseHuman(m, { speed, phase: this.phase, aiming: this.state === 'onFoot' && (this.aiming || this.firing), twoHanded: weapon && WEAPONS[weapon]?.twoHanded, airborne: !this.grounded, dead: this.dead, deadT: this.deadT || 0, pitch: cam ? -cam.pitch * 0.6 + 0.12 : 0 });
    if (this.dead) root.position.y += 0.16 * Math.min(1, (this.deadT || 0) * 3);
  }
}
