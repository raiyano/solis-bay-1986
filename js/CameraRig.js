// =============================================================================
// CameraRig.js — third-person orbit camera for on-foot play and a lagged
// chase camera for driving, with speed-based FOV scaling, an over-the-
// shoulder aim zoom, recoil kick, nitrous punch, camera shake and building
// collision (so it never clips into walls).
// =============================================================================
import * as THREE from 'three';

export class CameraRig {
  constructor(camera, world) {
    this.camera = camera; this.world = world;
    this.yaw = 0; this.pitch = 0.22; this.idle = 0; this.shake = 0; this.kick = 0;
    this.baseFov = 60; this.fov = 60; this.sens = 1; this.invertY = false; this.shoulder = 1;
    this.pos = new THREE.Vector3(0, 5, -8); this.look = new THREE.Vector3(); this.snap = true; this.aimBlend = 0;
  }
  forward() { return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }; }
  addShake(a) { this.shake = Math.min(1.2, this.shake + a); }
  recoil(a) { this.kick += a; this.pitch -= a * 0.6; }

  update(dt, input, player) {
    const v = player.vehicle, aiming = player.aiming && !player.dead;
    const mdx = (input.mouseDX + (input.down('ArrowLeft') ? -420 * dt : 0) + (input.down('ArrowRight') ? 420 * dt : 0)) * this.sens * (aiming ? 0.6 : 1);
    const mdy = input.mouseDY * this.sens * (this.invertY ? -1 : 1) * (aiming ? 0.6 : 1);
    // light input smoothing so the camera glides instead of twitching
    const ks = 1 - Math.exp(-dt * 38); this.smx = (this.smx || 0) + (mdx - (this.smx || 0)) * ks; this.smy = (this.smy || 0) + (mdy - (this.smy || 0)) * ks;
    if (Math.abs(mdx) + Math.abs(mdy) > 0.5) this.idle = 0; else this.idle += dt;
    if (input.hit('KeyQ') && !v) this.shoulder *= -1;
    this.yaw -= this.smx * 0.0026; this.pitch = Math.max(-0.45, Math.min(1.1, this.pitch + this.smy * 0.002));
    this.kick = Math.max(0, this.kick - dt * 0.6);
    this.aimBlend += ((aiming ? 1 : 0) - this.aimBlend) * Math.min(1, dt * 12);
    const pivot = new THREE.Vector3(); let dist, lerpK, targetFov = this.baseFov;
    if (player.dead) {
      pivot.set(player.pos.x, player.pos.y + 0.5, player.pos.z); this.yaw += dt * 0.25; this.pitch += (0.9 - this.pitch) * dt; dist = 7; lerpK = 1 - Math.exp(-dt * 3);
    } else if (v) {
      const sp = v.speed, fwdSign = v.forwardSpeed < -3 ? Math.PI : 0;
      if ((this.idle > 0.9 || v.isPlane) && sp > 2 && !aiming) { this.yaw = lerpAngle(this.yaw, v.heading + fwdSign, 1 - Math.exp(-dt * 3)); this.pitch += (0.2 - this.pitch) * (1 - Math.exp(-dt * 2)); }
      pivot.set(v.pos.x, v.y + 1.35, v.pos.z);
      dist = ((v.camDist || (aiming ? 5.5 : 7.4)) + sp * 0.045) * (this.camera.aspect < 1 ? 1.22 : 1);
      targetFov = this.baseFov + Math.min(1, sp / 48) * 22 + (v.boosting ? 9 : 0) - this.aimBlend * 8;
      lerpK = 1 - Math.exp(-dt * 9);
      if (v.boosting) this.shake = Math.max(this.shake, 0.12);
    } else {
      if (this.idle > 1.6 && player.moving && !aiming) this.yaw = lerpAngle(this.yaw, player.facing, 1 - Math.exp(-dt * 1.5));
      pivot.set(player.pos.x, player.pos.y + 1.6, player.pos.z);
      dist = player.chute ? 11 : 4.6 - this.aimBlend * 2.2; lerpK = 1 - Math.exp(-dt * 18); if (player.chute) pivot.y += 2.4;
      targetFov = this.baseFov - this.aimBlend * 14 + (player.sprinting ? 4 : 0);
      const r = { x: -Math.cos(this.yaw), z: Math.sin(this.yaw) }, so = (0.4 + this.aimBlend * 0.72) * this.shoulder;
      pivot.x += r.x * so; pivot.z += r.z * so; pivot.y -= this.aimBlend * 0.05;
    }
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const want = new THREE.Vector3(pivot.x - Math.sin(this.yaw) * cp * dist, pivot.y + sp * dist + 0.35 * (1 - this.aimBlend * 0.6), pivot.z - Math.cos(this.yaw) * cp * dist);
    const t = v && (v.alt || 0) > 20 ? 1 : this.world.colliders.raycast(pivot.x, pivot.z, want.x, want.z);
    if (t < 1) { const k = Math.max(0.12, t - 0.08); want.x = pivot.x + (want.x - pivot.x) * k; want.z = pivot.z + (want.z - pivot.z) * k; }
    want.y = Math.max(want.y, this.world.groundHeight(want.x, want.z) + 0.35);
    if (this.snap) { this.pos.copy(want); this.snap = false; } else this.pos.lerp(want, aiming ? Math.max(lerpK, 1 - Math.exp(-dt * 25)) : lerpK);
    this.fov += (targetFov - this.fov) * (1 - Math.exp(-dt * 6));
    const c = this.camera; c.position.copy(this.pos);
    if (this.shake > 0) { const s = this.shake * 0.25; c.position.x += (Math.random() - 0.5) * s; c.position.y += (Math.random() - 0.5) * s; this.shake = Math.max(0, this.shake - dt * 2.5); }
    // look along the aim direction (so the crosshair is exactly where bullets go)
    const lookDist = 30;
    this.look.set(pivot.x + Math.sin(this.yaw) * cp * lookDist, pivot.y - sp * lookDist * 0.9 + (v ? 0 : 0.2) * lookDist * 0.05, pivot.z + Math.cos(this.yaw) * cp * lookDist);
    if (v && !aiming) { this.look.copy(pivot); this.look.x += v.fwdX * 3; this.look.z += v.fwdZ * 3; }
    if (player.dead) this.look.copy(pivot);
    c.lookAt(this.look);
    if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); }
  }
}
export function lerpAngle(a, b, t) { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
