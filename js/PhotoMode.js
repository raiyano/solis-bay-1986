// =============================================================================
// PhotoMode.js — staged "key art" shot on Ocean Drive at golden hour.
//
// Freezes the simulation, stages a stand-in Mateo beside a white wedge car,
// pins the speedboat into the bay, forces wet asphalt and neon, and frames a
// low 16:9 cinematic camera with letterbox, film grain and a title lockup.
// Controls while active: drag mouse = reframe, [ / ] = time of day,
// V = film/VHS look, H = hide title text, P or Esc = back to the game.
// =============================================================================
import * as THREE from 'three';
import { buildHuman, OUTFITS } from './Characters.js';
import { buildCarModel } from './VehiclePhysics.js';

const STAGE = {
  car: { x: 243.6, z: 41.5, heading: -0.75 },   // front three-quarter towards the lens
  man: { x: 240.4, z: 44.2, facing: -0.45 },
  cam: new THREE.Vector3(238.6, 1.2, 58.5),     // low, long lens, looking south down Ocean Drive
  look: new THREE.Vector3(241.2, 2.1, 42.0),
  fov: 30, hour: 18.45,
};

export class PhotoMode {
  constructor(game) {
    this.g = game; this.active = false; this.yaw = 0; this.pitch = 0; this.film = true; this.t = 0;
    // Stand-ins live in the scene permanently but hidden, so entering is instant.
    this.man = buildHuman(OUTFITS.mateo); this.man.root.visible = false; game.scene.add(this.man.root);
    this.car = buildCarModel('sports', '#f7f5ef', '#ff4f9a'); this.car.root.visible = false; game.scene.add(this.car.root);
    this.car.root.position.set(STAGE.car.x, 0, STAGE.car.z); this.car.root.rotation.y = STAGE.car.heading;
    for (const w of this.car.wheels) if (w.front) w.pivot.rotation.y = 0.35;
    this.man.root.position.set(STAGE.man.x, 0, STAGE.man.z); this.man.root.rotation.y = STAGE.man.facing;
    this._pose();
  }
  _pose() { // confident lean: weight on one leg, one hand in pocket, chin up
    const m = this.man;
    m.legs[0].leg.rotation.set(0.04, 0, 0.07); m.legs[1].leg.rotation.set(-0.16, 0, -0.12); m.legs[1].shin.rotation.x = 0.28;
    m.arms[0].arm.rotation.set(0.12, 0, 0.2); m.arms[0].fore.rotation.x = -0.55;
    m.arms[1].arm.rotation.set(-0.25, 0.2, -0.5); m.arms[1].fore.rotation.x = -1.35;
    m.torso.rotation.set(-0.03, 0.12, 0.03); m.head.rotation.set(-0.08, 0.32, 0.02); m.hips.position.y = 0.97;
  }
  toggle() { this.active ? this.exit() : this.enter(); }
  enter() {
    const g = this.g, w = g.world; if (this.active) return; this.active = true;
    this.saved = { hour: w.hour, paused: w.paused, wet: w.wetOverride, neon: w.neonOverride, fov: g.camera.fov, playerVis: g.player.model.root.visible };
    w.setHour(STAGE.hour); w.paused = true; w.wetOverride = 0.85; w.neonOverride = 0.75; w.wetness = 0.85;
    this.man.root.visible = this.car.root.visible = true; g.player.model.root.visible = false;
    this.hidden = g.spawner.vehicles.filter(v => v.mesh.visible); for (const v of this.hidden) v.mesh.visible = false; // clear the street for the shot
    w.boatPinned = true; this.yaw = 0; this.pitch = 0; this.t = 0;
    g.post.vhs.enabled = this.film; g.post.vhs.uniforms.uAmount.value = 0.55;
    document.body.classList.add('photo');
  }
  exit() {
    const g = this.g, w = g.world, s = this.saved; if (!this.active) return; this.active = false;
    w.setHour(s.hour); w.paused = s.paused; w.wetOverride = s.wet; w.neonOverride = s.neon; w.boatPinned = false;
    this.man.root.visible = this.car.root.visible = false; g.player.model.root.visible = s.playerVis;
    for (const v of this.hidden || []) v.mesh.visible = true;
    g.camera.fov = s.fov; g.camera.updateProjectionMatrix(); g.rig.snap = true;
    g.post.vhs.enabled = false; document.body.classList.remove('photo');
  }
  update(dt, input) {
    const g = this.g, w = g.world; this.t += dt;
    if (input.hit('BracketLeft')) w.setHour(w.hour - 0.25);
    if (input.hit('BracketRight')) w.setHour(w.hour + 0.25);
    if (input.down('BracketLeft') && !input.hit('BracketLeft')) w.setHour(w.hour - dt * 0.6);
    if (input.down('BracketRight') && !input.hit('BracketRight')) w.setHour(w.hour + dt * 0.6);
    if (input.hit('KeyV')) { this.film = !this.film; g.post.vhs.enabled = this.film; }
    if (input.hit('KeyH')) document.body.classList.toggle('photo-clean');
    // drag (or locked mouse) to reframe within a small range so the composition holds
    this.yaw = Math.max(-0.5, Math.min(0.5, this.yaw - input.mouseDX * 0.0015));
    this.pitch = Math.max(-0.15, Math.min(0.25, this.pitch + input.mouseDY * 0.0012));
    const c = g.camera, rel = STAGE.cam.clone().sub(STAGE.look);
    rel.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    rel.y += this.pitch * 12;
    c.position.copy(STAGE.look).add(rel); c.position.y = Math.max(0.6, c.position.y);
    c.lookAt(STAGE.look); if (c.fov !== STAGE.fov) { c.fov = STAGE.fov; c.updateProjectionMatrix(); }
    // speedboat carving across the bay, framed over the hero's shoulder
    const b = w.boat, z = -70 + ((this.t * 9) % 140);
    b.position.set(292, -0.25 + Math.sin(this.t * 3) * 0.06, z); b.rotation.set(-0.07, 0.25, Math.sin(this.t * 2) * 0.03);
    g.post.vhs.uniforms.uAmount.value = 0.55;
  }
}
