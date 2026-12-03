// =============================================================================
// VehiclePhysics.js — arcade car controller + procedural 80s car models.
//
// The model is a "planar rigid body": position (x,z), heading, velocity and
// yaw rate. Each step the velocity is split into forward/lateral parts in the
// car's frame; lateral velocity is bled off by tyre grip. Lowering grip
// (handbrake, or once the car is already sliding) is what produces drifts.
//
// Tuning lives in TUNING below — every number is commented so you can feel
// your way to a different handling model. Collisions between cars use two
// circles per car (front/rear) with proper impulses, so off-centre hits
// create spin. That's what makes police PIT manoeuvres work for free.
//
// Controls are read from vehicle.control = {throttle, brake, steer, handbrake, nitro}
// which are filled by the PlayerController (player) or AI (TrafficSpawner).
// =============================================================================
import * as THREE from 'three';
import { CITY } from './World.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeByMaterial } from './Perf.js';

export const TUNING = {
  sports: {
    mass: 1250,
    accel: 15,          // m/s² at low speed
    maxSpeed: 46,       // m/s (~103 mph) without nitrous
    reverseMax: 12,
    brake: 30,          // m/s² braking
    drag: 0.12,         // aerodynamic-ish drag factor
    rolling: 0.6,       // rolling resistance m/s²
    grip: 7.5,          // lateral grip (1/s). Higher = rails, lower = slidey
    slideGrip: 2.6,     // grip once the car is already sliding (sustains drifts)
    driftGrip: 1.1,     // grip with handbrake held — tune this for drift feel
    slideThreshold: 5,  // lateral speed (m/s) above which the car counts as sliding
    steerRate: 2.4,     // max yaw rate (rad/s) at moderate speed
    steerResponse: 9,   // how quickly the yaw rate follows the stick
    handbrakeYaw: 1.7,  // yaw multiplier while handbraking (handbrake turns)
    nitroAccel: 14,     // extra m/s² while boosting
    nitroSpeed: 14,     // extra top speed while boosting
    nitroDrain: 0.28,   // tank fraction per second
    nitroRegen: 0.06,
  },
  police: { mass: 1500, accel: 13, maxSpeed: 44, reverseMax: 10, brake: 28, drag: 0.12, rolling: 0.6, grip: 8, slideGrip: 3, driftGrip: 1.4, slideThreshold: 5, steerRate: 2.2, steerResponse: 8, handbrakeYaw: 1.5, nitroAccel: 8, nitroSpeed: 8, nitroDrain: 0.25, nitroRegen: 0.08 },
  vice:   { mass: 1300, accel: 16, maxSpeed: 50, reverseMax: 12, brake: 30, drag: 0.11, rolling: 0.6, grip: 8, slideGrip: 3, driftGrip: 1.3, slideThreshold: 5, steerRate: 2.4, steerResponse: 9, handbrakeYaw: 1.6, nitroAccel: 10, nitroSpeed: 10, nitroDrain: 0.2, nitroRegen: 0.08 },
  sedan:  { mass: 1450, accel: 8, maxSpeed: 30, reverseMax: 8, brake: 22, drag: 0.15, rolling: 0.8, grip: 7, slideGrip: 2.6, driftGrip: 1.3, slideThreshold: 5, steerRate: 1.9, steerResponse: 7, handbrakeYaw: 1.5, nitroAccel: 0, nitroSpeed: 0, nitroDrain: 1, nitroRegen: 0 },
  cabrio: { mass: 1200, accel: 14, maxSpeed: 43, reverseMax: 12, brake: 30, drag: 0.13, rolling: 0.6, grip: 7.8, slideGrip: 2.8, driftGrip: 1.2, slideThreshold: 5, steerRate: 2.4, steerResponse: 9, handbrakeYaw: 1.6, nitroAccel: 10, nitroSpeed: 10, nitroDrain: 0.3, nitroRegen: 0.06 },
  taxi:   { mass: 1450, accel: 9, maxSpeed: 33, reverseMax: 8, brake: 24, drag: 0.15, rolling: 0.8, grip: 7, slideGrip: 2.6, driftGrip: 1.3, slideThreshold: 5, steerRate: 2.0, steerResponse: 7, handbrakeYaw: 1.5, nitroAccel: 0, nitroSpeed: 0, nitroDrain: 1, nitroRegen: 0 },
  van:    { mass: 2000, accel: 7, maxSpeed: 27, reverseMax: 7, brake: 18, drag: 0.2, rolling: 0.9, grip: 6.5, slideGrip: 2.8, driftGrip: 1.6, slideThreshold: 5, steerRate: 1.6, steerResponse: 6, handbrakeYaw: 1.3, nitroAccel: 0, nitroSpeed: 0, nitroDrain: 1, nitroRegen: 0 },
  pickup: { mass: 1850, accel: 10, maxSpeed: 34, reverseMax: 9, brake: 22, drag: 0.17, rolling: 0.8, grip: 6.5, slideGrip: 2.4, driftGrip: 1.1, slideThreshold: 5, steerRate: 1.9, steerResponse: 7, handbrakeYaw: 1.6, nitroAccel: 0, nitroSpeed: 0, nitroDrain: 1, nitroRegen: 0 },
  tank:   { mass: 9000, accel: 4.5, maxSpeed: 15, reverseMax: 6, brake: 14, drag: 0.3, rolling: 1.2, grip: 14, slideGrip: 12, driftGrip: 10, slideThreshold: 6, steerRate: 1.0, steerResponse: 5, handbrakeYaw: 1, nitroAccel: 0, nitroSpeed: 0, nitroDrain: 1, nitroRegen: 0 },
  plane:  { mass: 1100, accel: 9, maxSpeed: 70, reverseMax: 2, brake: 14, drag: 0.1, rolling: 0.5, grip: 9, slideGrip: 6, driftGrip: 4, slideThreshold: 6, steerRate: 0.9, steerResponse: 4, handbrakeYaw: 1, nitroAccel: 0, nitroSpeed: 0, nitroDrain: 1, nitroRegen: 0 },
  moto:   { mass: 260, accel: 15, maxSpeed: 45, reverseMax: 4, brake: 32, drag: 0.12, rolling: 0.5, grip: 8.5, slideGrip: 3.2, driftGrip: 1.6, slideThreshold: 4, steerRate: 2.6, steerResponse: 10, handbrakeYaw: 1.6, nitroAccel: 9, nitroSpeed: 7, nitroDrain: 0.3, nitroRegen: 0.07 },
  heli:   { mass: 1600, accel: 0, maxSpeed: 44, reverseMax: 0, brake: 0, drag: 0, rolling: 0, grip: 0, slideGrip: 0, driftGrip: 0, slideThreshold: 99, steerRate: 0, steerResponse: 0, handbrakeYaw: 1, nitroAccel: 0, nitroSpeed: 0, nitroDrain: 1, nitroRegen: 0 },
  boat:   { mass: 1400, accel: 11, maxSpeed: 36, reverseMax: 6, brake: 10, drag: 0, rolling: 0, grip: 0, slideGrip: 0, driftGrip: 0, slideThreshold: 99, steerRate: 1.3, steerResponse: 3, handbrakeYaw: 1, nitroAccel: 9, nitroSpeed: 8, nitroDrain: 0.3, nitroRegen: 0.06 },
  muscle: { mass: 1550, accel: 13, maxSpeed: 42, reverseMax: 10, brake: 24, drag: 0.13, rolling: 0.7, grip: 6, slideGrip: 2.0, driftGrip: 0.9, slideThreshold: 4, steerRate: 2.0, steerResponse: 7, handbrakeYaw: 1.8, nitroAccel: 12, nitroSpeed: 10, nitroDrain: 0.3, nitroRegen: 0.05 },
};

// ---------------------------------------------------------------------------
// Car models. Side profiles are extruded, giving crisp 80s wedge shapes.
// ---------------------------------------------------------------------------
const PROFILES = {
  wedge:  { body: [[2.35, 0.3], [2.4, 0.52], [0.7, 0.86], [-2.15, 0.98], [-2.3, 0.88], [-2.3, 0.3]], glass: [[0.78, 0.84], [-0.3, 1.2], [-1.45, 1.18], [-2.0, 0.96]], width: 1.95, gw: 1.6, wheelZ: 1.42 },
  sedan:  { body: [[2.4, 0.32], [2.45, 0.78], [1.3, 0.9], [-2.25, 0.9], [-2.45, 0.8], [-2.45, 0.32]], glass: [[1.0, 0.88], [0.35, 1.48], [-1.2, 1.48], [-1.75, 0.88]], width: 1.9, gw: 1.7, wheelZ: 1.5 },
  van:    { body: [[2.45, 0.35], [2.5, 1.05], [1.85, 2.0], [-2.5, 2.05], [-2.6, 1.9], [-2.6, 0.35]], glass: [[2.15, 1.1], [1.75, 1.8], [1.0, 1.84], [1.0, 1.1]], width: 2.0, gw: 2.04, wheelZ: 1.6 },
  pickup: { body: [[2.55, 0.35], [2.6, 0.95], [1.0, 1.02], [-2.5, 1.02], [-2.6, 0.9], [-2.6, 0.35]], glass: [[1.05, 0.98], [0.6, 1.62], [-0.65, 1.62], [-0.7, 0.98]], width: 2.0, gw: 1.84, wheelZ: 1.65 },
  cabrio: { body: [[2.35, 0.3], [2.4, 0.52], [0.7, 0.84], [-2.15, 0.92], [-2.3, 0.86], [-2.3, 0.3]], glass: [[0.78, 0.82], [0.35, 1.12], [0.25, 1.12], [0.55, 0.82]], width: 1.95, gw: 1.6, wheelZ: 1.42 },
  muscle: { body: [[2.55, 0.32], [2.6, 0.72], [0.5, 0.88], [-2.3, 0.86], [-2.5, 0.78], [-2.5, 0.32]], glass: [[0.45, 0.86], [-0.25, 1.32], [-1.35, 1.3], [-2.05, 0.86]], width: 1.95, gw: 1.65, wheelZ: 1.6 },
};
function extrude(points, depth) {
  const s = new THREE.Shape(); s.moveTo(points[0][0], points[0][1]); for (const p of points.slice(1)) s.lineTo(p[0], p[1]); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 });
  g.translate(0, 0, -depth / 2); g.rotateY(-Math.PI / 2); // profile X becomes car forward (+Z)
  return g;
}
const sharedGlass = new THREE.MeshStandardMaterial({ color: '#141a2a', roughness: 0.08, metalness: 0.9 });
const tyreMat = new THREE.MeshStandardMaterial({ color: '#151515', roughness: 0.9 });
const rimMat = new THREE.MeshStandardMaterial({ color: '#d9d9de', roughness: 0.3, metalness: 0.9 });
const trimMat = new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: 0.6 });
export const headGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.8, 2.4), toneMapped: false });
const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.05, 0.08), toneMapped: false });
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
export const beamMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xfff0d0, polygonOffset: true, polygonOffsetFactor: -4 });

export function buildCarModel(kind, color, stripe) {
  const m = _buildCarModel(kind, color, stripe);
  const keep = Object.values(m).filter(x => x && x.isObject3D);
  try { mergeByMaterial(m.body, keep); if (m.body !== m.root) mergeByMaterial(m.root, keep); } catch (e) { /* keep unmerged */ }
  return m;
}
const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
function tint(geo, hex) { const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; }
const WHEEL_GEO = mergeGeometries([tint(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 16).rotateZ(Math.PI / 2).toNonIndexed(), '#151515'), tint(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 8).rotateZ(Math.PI / 2).toNonIndexed(), '#cfcfd6')]);
function _buildCarModel(kind, color, stripe) {
  if (kind === 'tank') return buildTankModel(color);
  if (kind === 'plane') return buildPlaneModel(color, stripe);
  if (kind === 'heli') return buildHeliModel(color, stripe);
  if (kind === 'moto') return buildMotoModel(color, stripe);
  if (kind === 'boat') return buildBoatModel(color, stripe);
  const shape = kind === 'sports' || kind === 'vice' ? 'wedge' : PROFILES[kind] ? kind : kind === 'taxi' ? 'sedan' : 'sedan';
  const P = PROFILES[shape];
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.05 }); // glossy 80s lacquer
  const shell = new THREE.Mesh(extrude(P.body, P.width), paint); body.add(shell);
  const glass = new THREE.Mesh(extrude(P.glass, P.gw), sharedGlass); body.add(glass);
  if (stripe) for (const sx of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 4.0), new THREE.MeshStandardMaterial({ color: stripe, roughness: 0.4 })); st.position.set(sx * (P.width / 2 + 0.06), 0.62, -0.1); body.add(st); }
  // bumpers / sills
  for (const z of [P.body[0][0] + 0.02, P.body[5][0] - 0.02]) { const b = new THREE.Mesh(new THREE.BoxGeometry(P.width + 0.08, 0.16, 0.2), trimMat); b.position.set(0, 0.36, z); body.add(b); }
  // lights
  const front = P.body[1][0], rear = P.body[5][0];
  for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.05), headGlowMat); h.position.set(sx * 0.62, shape === 'wedge' ? 0.5 : 0.62, front + 0.06); body.add(h); }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(P.width - 0.1, 0.14, 0.05), tailMat); tail.position.set(0, 0.72, rear - 0.07); body.add(tail);
  if (shape === 'wedge') { const louv = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.04, 0.9), trimMat); louv.position.set(0, 1.0, -1.85); louv.rotation.x = -0.12; body.add(louv); }
  if (kind === 'taxi') { const sign = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.28, 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.3), toneMapped: false })); sign.position.set(0, 1.62, -0.3); body.add(sign); }
  if (kind === 'pickup') { const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 2.2), trimMat); bed.position.set(0, 0.98, -1.4); body.add(bed); }
  if (kind === 'cabrio') { const seats = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.35, 1.2), new THREE.MeshStandardMaterial({ color: '#f1e3c8', roughness: 0.7 })); seats.position.set(0, 0.95, -0.6); body.add(seats); }
  // headlight beam decal on the road (visible at night)
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(5, 11).rotateX(-Math.PI / 2), beamMat); beam.position.set(0, 0.05 - 0.0, front + 6.5); root.add(beam);
  // wheels with steering pivots
  const wheels = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * (P.width / 2 - 0.08), 0.36, sz * P.wheelZ);
    const spin = new THREE.Group(); pivot.add(spin);
    spin.add(new THREE.Mesh(WHEEL_GEO, wheelMat));
    root.add(pivot); wheels.push({ pivot, spin, front: sz > 0, sx });
  }
  // police light bar / vice-squad dash light
  let lights = null;
  if (kind === 'police' || kind === 'vice') {
    const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.1, 0.15), toneMapped: false });
    const blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.4, 5), toneMapped: false });
    const g = new THREE.Group();
    if (kind === 'police') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.35), trimMat); g.add(base);
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.3), red); r.position.set(-0.33, 0.12, 0); g.add(r);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.3), blue); b.position.set(0.33, 0.12, 0); g.add(b);
      g.position.set(0, 1.55, -0.4);
    } else {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.12), red); r.position.set(-0.25, 0, 0); g.add(r);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.12), blue); b.position.set(0.25, 0, 0); g.add(b);
      g.position.set(0, 0.95, 0.62);
    }
    body.add(g); lights = { red, blue };
  }
  root.traverse(o => { if (o.isMesh && o !== beam) { o.castShadow = true; } });
  return { root, body, paint, wheels, lights, length: (front - rear), front, rear };
}

// Army tank: olive hull, tracks, turret + barrel (turret yaws independently).
function buildTankModel(color) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshStandardMaterial({ color: color || '#556b3a', roughness: 0.85, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2b2b26', roughness: 0.9 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 6.4), paint); hull.position.y = 1.05; body.add(hull);
  const glacis = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.6, 1.4), paint); glacis.position.set(0, 1.35, 2.9); glacis.rotation.x = 0.5; body.add(glacis);
  for (const sx of [-1, 1]) { const tr = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.0, 6.8), dark); tr.position.set(sx * 1.75, 0.55, 0); body.add(tr); }
  const turret = new THREE.Group(); turret.position.set(0, 1.75, -0.3); body.add(turret);
  const tb = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.55, 0.8, 10), paint); turret.add(tb);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 4.6, 10).rotateX(Math.PI / 2), dark); barrel.position.set(0, 0.1, 2.9); turret.add(barrel);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.35, 5), new THREE.MeshBasicMaterial({ color: '#f2f2e6' })); star.position.set(1.61, 1.1, 0); star.rotation.y = Math.PI / 2; body.add(star);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, paint, wheels: [], lights: null, turret, length: 6.4, front: 3.2, rear: -3.2 };
}
// Light aircraft: high-wing prop plane in 80s charter livery.
function buildPlaneModel(color, stripe) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: color || '#f4f1ea', roughness: 0.35, metalness: 0.3, clearcoat: 0.8 });
  const accent = new THREE.MeshStandardMaterial({ color: stripe || '#ff2f8f', roughness: 0.5 });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.45, 8, 12).rotateX(Math.PI / 2), paint); fus.position.set(0, 1.6, 0); body.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.2, 12).rotateX(Math.PI / 2), accent); nose.position.set(0, 1.6, 4.6); body.add(nose);
  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 1.8), sharedGlass); cockpit.position.set(0, 2.2, 1.8); body.add(cockpit);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.18, 1.7), paint); wing.position.set(0, 2.6, 1.2); body.add(wing);
  for (const sx of [-1, 1]) { const tip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2, 1.72), accent); tip.position.set(sx * 5.0, 2.6, 1.2); body.add(tip); }
  const hstab = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 1.0), paint); hstab.position.set(0, 1.75, -3.6); body.add(hstab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 1.3), accent); fin.position.set(0, 2.5, -3.6); body.add(fin);
  const prop = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 0.06), new THREE.MeshStandardMaterial({ color: '#222' })); prop.position.set(0, 1.6, 5.25); body.add(prop);
  const wheels = [];
  for (const [x, z] of [[-1.2, 0.8], [1.2, 0.8], [0, 3.6]]) { const pivot = new THREE.Group(); pivot.position.set(x, 0.35, z); const spin = new THREE.Group(); pivot.add(spin); spin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.2, 12).rotateZ(Math.PI / 2), tyreMat)); body.add(pivot); wheels.push({ pivot, spin, front: z > 2, sx: x }); }
  const strobe = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.2), toneMapped: false }); const st = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), strobe); st.position.set(0, 3.35, -3.9); body.add(st);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, paint, wheels, lights: null, prop, strobe, length: 9, front: 4.6, rear: -4 };
}

// Sport motorcycle with a rider (the rider hides when it's parked).
function buildMotoModel(color, stripe) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: color || '#ff2f8f', roughness: 0.3, metalness: 0.4, clearcoat: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: 0.6 }), chrome = new THREE.MeshStandardMaterial({ color: '#d9d9de', roughness: 0.25, metalness: 0.9 });
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.38, 0.9), paint); tank.position.set(0, 0.92, 0.25); body.add(tank);
  const fair = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.5), paint); fair.position.set(0, 0.95, 0.85); fair.rotation.x = -0.5; body.add(fair);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.8), dark); seat.position.set(0, 0.98, -0.45); body.add(seat);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.5), new THREE.MeshStandardMaterial({ color: stripe || '#ffffff', roughness: 0.4 })); tail.position.set(0, 1.05, -0.9); body.add(tail);
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.55), chrome); engine.position.set(0, 0.55, 0.05); body.add(engine);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.9, 8).rotateX(Math.PI / 2), chrome); exhaust.position.set(0.24, 0.45, -0.6); body.add(exhaust);
  const bars = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.05), dark); bars.position.set(0, 1.18, 0.7); body.add(bars);
  const fork = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), chrome); fork.position.set(0, 0.7, 1.02); fork.rotation.x = -0.35; body.add(fork);
  const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.11, 12), headGlowMat); lamp.position.set(0, 1.02, 1.11); body.add(lamp);
  const wheels = [];
  for (const z of [1.15, -0.95]) { const pivot = new THREE.Group(); pivot.position.set(0, 0.34, z); const spin = new THREE.Group(); pivot.add(spin); spin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.16, 16).rotateZ(Math.PI / 2), tyreMat)); spin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.18, 10).rotateZ(Math.PI / 2), rimMat)); body.add(pivot); wheels.push({ pivot, spin, front: z > 0, sx: 0 }); }
  // rider: leather jacket, helmet with a pink visor
  const rider = new THREE.Group(), jacket = new THREE.MeshStandardMaterial({ color: '#2a2230', roughness: 0.7 }), jeans = new THREE.MeshStandardMaterial({ color: '#3b4a6b', roughness: 0.8 });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.6, 0.3), jacket); torso.position.set(0, 1.42, -0.2); torso.rotation.x = 0.45; rider.add(torso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), paint); helmet.position.set(0, 1.85, 0.05); rider.add(helmet);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.06), new THREE.MeshStandardMaterial({ color: '#ff2f8f', roughness: 0.1, metalness: 0.8 })); visor.position.set(0, 1.86, 0.2); rider.add(visor);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.62), jacket); arm.position.set(sx * 0.27, 1.38, 0.28); arm.rotation.x = 0.35; rider.add(arm);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 0.6), jeans); leg.position.set(sx * 0.2, 0.98, -0.1); leg.rotation.x = -0.2; rider.add(leg);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.5, 0.13), jeans); shin.position.set(sx * 0.22, 0.7, 0.18); shin.rotation.x = 0.4; rider.add(shin);
  }
  body.add(rider);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, paint, wheels, lights: null, rider, length: 2.2, front: 1.2, rear: -1.1 };
}
// Light helicopter: bubble cockpit, tail boom, two-blade rotor, skids.
function buildHeliModel(color, stripe) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: color || '#2fb6c9', roughness: 0.3, metalness: 0.35, clearcoat: 0.9 });
  const accent = new THREE.MeshStandardMaterial({ color: stripe || '#ffffff', roughness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: 0.6 });
  const cab = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), paint); cab.scale.set(1, 0.95, 1.5); cab.position.set(0, 1.85, 0.2); body.add(cab);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), sharedGlass); glass.scale.set(1.02, 0.95, 1.3); glass.rotation.x = 1.0; glass.position.set(0, 1.95, 0.9); body.add(glass);
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.3, 2.6), accent); band.position.set(0, 1.5, 0); body.add(band);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 5.2, 8).rotateX(Math.PI / 2), paint); boom.position.set(0, 2.05, -3.6); body.add(boom);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.3, 0.8), accent); fin.position.set(0, 2.6, -6.0); body.add(fin);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.6, 8), dark); mast.position.set(0, 3.25, 0); body.add(mast);
  const rotor = new THREE.Group(); rotor.position.set(0, 3.55, 0); body.add(rotor);
  for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.05, 0.3), dark); b.rotation.y = r; rotor.add(b); }
  const tailRotor = new THREE.Group(); tailRotor.position.set(0.18, 2.6, -6.0); body.add(tailRotor);
  tailRotor.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.5, 0.14), dark));
  for (const sx of [-1, 1]) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.6, 6).rotateX(Math.PI / 2), dark); sk.position.set(sx * 1.05, 0.1, 0.2); body.add(sk);
    for (const z of [-0.6, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), dark); st.position.set(sx * 0.9, 0.55, z); st.rotation.z = sx * 0.3; body.add(st); }
  }
  const strobe = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.2, 0.2), toneMapped: false }); const st = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), strobe); st.position.set(0, 3.25, -6.2); body.add(st);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, paint, wheels: [], lights: null, rotor, tailRotor, strobe, length: 9, front: 2.4, rear: -6 };
}
// Cigarette-style speedboat.
function buildBoatModel(color, stripe) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const paint = new THREE.MeshPhysicalMaterial({ color: color || '#f7f5ef', roughness: 0.25, metalness: 0.2, clearcoat: 1 });
  const accent = new THREE.MeshStandardMaterial({ color: stripe || '#ff2f8f', roughness: 0.4 });
  const hull = new THREE.Shape(); hull.moveTo(-3.6, 0.1); hull.lineTo(2.6, 0.1); hull.lineTo(4.4, 1.0); hull.lineTo(-3.6, 1.15); hull.lineTo(-3.6, 0.1);
  const hg = new THREE.ExtrudeGeometry(hull, { depth: 2.3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }); hg.translate(0, 0, -1.15); hg.rotateY(-Math.PI / 2);
  body.add(new THREE.Mesh(hg, paint));
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.22, 6.4), accent); band.position.set(0, 0.75, 0.2); body.add(band);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.3, 3.2), new THREE.MeshStandardMaterial({ color: '#d9c7a3', roughness: 0.8 })); deck.position.set(0, 1.15, -1.6); body.add(deck);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.6, 0.08), sharedGlass); shield.position.set(0, 1.5, 0.4); shield.rotation.x = -0.5; body.add(shield);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.7), accent); seat.position.set(0, 1.4, -0.6); body.add(seat);
  const motor = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.6), new THREE.MeshStandardMaterial({ color: '#1b1b1f' })); motor.position.set(0, 1.0, -3.9); body.add(motor);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return { root, body, paint, wheels: [], lights: null, length: 8, front: 4.4, rear: -3.6 };
}

// ---------------------------------------------------------------------------
let NEXT_ID = 1;
export class Vehicle {
  constructor(scene, kind, color, opts = {}) {
    this.id = NEXT_ID++;
    this.kind = kind; this.T = { ...TUNING[kind] };
    this.model = buildCarModel(kind, color, opts.stripe);
    this.mesh = this.model.root; scene.add(this.mesh); this.scene = scene;
    this.pos = new THREE.Vector3(); this.y = 0;
    this.vx = 0; this.vz = 0; this.heading = 0; this.angVel = 0;
    this.control = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
    this.nitro = 1; this.boosting = false;
    this.health = 100; this.maxHealth = 100; this.disabled = false; this.baseColor = color;
    this.mass = this.T.mass; this.inertia = this.mass * 2.3;
    this.role = opts.role || 'civilian'; // civilian | police | parked | player
    this.ai = null; this.spinTimer = 0; this.sliding = 0; this.wheelRot = 0; this.roll = 0; this.pitch = 0;
    this.radius = 1.05; this.circleOff = 1.25; // two collision circles along the body
    if (kind === 'van' || kind === 'pickup') { this.radius = 1.12; this.circleOff = 1.35; }
    if (kind === 'tank') { this.radius = 1.8; this.circleOff = 1.6; this.health = this.maxHealth = 700; this.camDist = 11; }
    this.lastHit = 0; this.lightPhase = Math.random() * 6;
    this.sirenOn = false;
  }
  place(x, z, heading) { this.pos.set(x, 0, z); this.heading = heading; this.vx = this.vz = 0; this.angVel = 0; this.sync(0); }
  get fwdX() { return Math.sin(this.heading); } get fwdZ() { return Math.cos(this.heading); }
  get speed() { return Math.hypot(this.vx, this.vz); }
  get forwardSpeed() { return this.vx * this.fwdX + this.vz * this.fwdZ; }
  get lateralSpeed() { return this.vx * -this.fwdZ + this.vz * this.fwdX; }
  circles() {
    const fx = this.fwdX, fz = this.fwdZ, o = this.circleOff;
    return [[this.pos.x + fx * o, this.pos.z + fz * o], [this.pos.x - fx * o, this.pos.z - fz * o]];
  }

  // One physics step. world: {colliders, groundHeight, surfaceAt}
  step(dt, world, events) {
    const T = this.T, c = this.disabled ? { throttle: 0, brake: 0.3, steer: 0, handbrake: false, nitro: false } : this.control;
    const fx = this.fwdX, fz = this.fwdZ, rx = -fz, rz = fx;
    let vF = this.vx * fx + this.vz * fz, vS = this.vx * rx + this.vz * rz;
    const surface = world.surfaceAt(this.pos.x, this.pos.z), offroad = surface !== 'road';
    // --- Engine / brakes -------------------------------------------------
    this.boosting = false;
    let top = T.maxSpeed * (offroad ? 0.72 : 1);
    if (c.throttle > 0) {
      if (vF < -0.5) vF += T.brake * c.throttle * dt; // braking out of reverse
      else {
        let a = T.accel * c.throttle * Math.max(0.15, 1 - Math.max(0, vF) / top);
        if (c.nitro && this.nitro > 0 && T.nitroAccel > 0) {
          this.boosting = true; this.nitro = Math.max(0, this.nitro - T.nitroDrain * dt);
          top += T.nitroSpeed; a = (T.accel * 0.6 + T.nitroAccel) * Math.max(0.2, 1 - Math.max(0, vF) / top);
        }
        vF += a * dt;
      }
    }
    if (c.brake > 0) {
      if (vF > 0.5) vF -= T.brake * c.brake * dt;
      else vF = Math.max(-T.reverseMax, vF - T.accel * 0.6 * c.brake * dt);
    }
    if (!this.boosting) this.nitro = Math.min(1, this.nitro + T.nitroRegen * dt);
    // drag + rolling resistance (+ sand bogs you down)
    const roll = T.rolling * (offroad ? (surface === 'sand' ? 5 : 2.5) : 1);
    vF -= vF * Math.abs(vF) * T.drag * 0.01 * dt; // quadratic air drag
    vF -= Math.sign(vF) * Math.min(Math.abs(vF), roll * dt * (c.throttle > 0 ? 0.3 : 1));
    if (c.handbrake) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 7 * dt);
    // --- Lateral grip (the drift model) ---------------------------------
    const slidingNow = Math.abs(vS) > T.slideThreshold;
    let grip = c.handbrake ? T.driftGrip : slidingNow ? T.slideGrip : T.grip;
    if (this.spinTimer > 0) grip = Math.min(grip, 1.2);
    if (offroad) grip *= 0.8;
    // player assists: a bit more grip and traction control unless drifting on purpose
    const assist = this.role === 'player' && !c.handbrake;
    if (assist) { grip *= 1.12; if (slidingNow && c.throttle > 0) vF -= Math.sign(vF) * Math.min(Math.abs(vF), 2.5 * dt); }
    vS *= Math.exp(-grip * dt);
    this.sliding = Math.abs(vS);
    // --- Steering --------------------------------------------------------
    const sp = Math.abs(vF), dir = vF >= 0 ? 1 : -1;
    const lowSpeed = Math.min(1, sp / 6), highSpeed = 1 - 0.5 * Math.min(1, sp / T.maxSpeed);
    let target = -c.steer * T.steerRate * lowSpeed * highSpeed * dir;
    if (c.handbrake) target *= T.handbrakeYaw;
    if (slidingNow && !c.handbrake) target += -c.steer * 0.4; // counter-steer authority
    const resp = (this.spinTimer > 0 ? 1.5 : T.steerResponse) * dt;
    this.angVel += (target - this.angVel) * Math.min(1, resp);
    // stability: stop a slide from turning into a spin when you let go of the stick
    if (assist && slidingNow && Math.abs(c.steer) < 0.2) this.angVel *= Math.exp(-2.5 * dt);
    this.spinTimer = Math.max(0, this.spinTimer - dt);
    // --- Integrate -------------------------------------------------------
    this.vx = fx * vF + rx * vS; this.vz = fz * vF + rz * vS;
    this.heading += this.angVel * dt;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    // --- World collisions: each body circle vs static colliders ----------
    const circ = this.circles();
    for (let k = 0; k < 2; k++) {
      const p = { x: circ[k][0], z: circ[k][1] };
      const hit = world.colliders.resolveCircle(p, this.radius);
      if (hit) {
        this.pos.x += p.x - circ[k][0]; this.pos.z += p.z - circ[k][1];
        const vn = this.vx * hit.nx + this.vz * hit.nz;
        if (vn < 0) {
          // reflect normal component with low restitution; scrub some tangential speed
          const hard = -vn > 9, e = hard ? 1.3 : 1.06, keep = hard ? 0.88 : 0.985;
          this.vx -= e * vn * hit.nx; this.vz -= e * vn * hit.nz; this.vx *= keep; this.vz *= keep;
          const offX = p.x - this.pos.x, offZ = p.z - this.pos.z; // spin from off-centre hits
          this.angVel += (offZ * hit.nx - offX * hit.nz) * vn * 0.05;
          if (-vn > 4) events.push({ type: 'crash', v: this, speed: -vn, x: p.x, z: p.z, static: true });
          if (-vn > 6) this.damage(-vn * 0.8);
        }
      }
    }
    // map bounds (seawall)
    const B = CITY.bounds;
    if (this.pos.x < B.minX) { this.pos.x = B.minX; this.vx = Math.abs(this.vx) * 0.3; }
    if (this.pos.x > B.maxX) { this.pos.x = B.maxX; this.vx = -Math.abs(this.vx) * 0.3; }
    if (this.pos.z < B.minZ) { this.pos.z = B.minZ; this.vz = Math.abs(this.vz) * 0.3; }
    if (this.pos.z > B.maxZ) { this.pos.z = B.maxZ; this.vz = -Math.abs(this.vz) * 0.3; }
    this.y = world.groundHeight(this.pos.x, this.pos.z);
    this._accel = (vF - (this._lastVF ?? vF)) / Math.max(dt, 1e-4); this._lastVF = vF;
  }

  damage(amount) {
    if (this.disabled) return;
    this.health -= amount;
    if (this.health <= 0) { this.health = 0; this.disabled = true; this.justDisabled = true; this.model.paint.color.multiplyScalar(0.25); }
  }

  // Visual sync: body roll/pitch, wheel spin and steer, police light flash.
  sync(dt, nightFactor = 0) {
    this.mesh.position.set(this.pos.x, this.y, this.pos.z);
    this.mesh.rotation.y = this.heading;
    const vF = this.forwardSpeed, vS = this.lateralSpeed;
    this.roll += ((-vS * 0.012 - this.angVel * vF * 0.0025) - this.roll) * Math.min(1, dt * 6);
    this.pitch += ((-(this._accel || 0) * 0.004) - this.pitch) * Math.min(1, dt * 5);
    this.model.body.rotation.set(Math.max(-0.08, Math.min(0.08, this.pitch)), 0, Math.max(-0.1, Math.min(0.1, this.roll)));
    this.wheelRot += vF * dt / 0.36;
    for (const w of this.model.wheels) { w.spin.rotation.x = this.wheelRot; if (w.front) w.pivot.rotation.y = -this.control.steer * 0.45; }
    if (this.model.lights) {
      const on = this.sirenOn; this.lightPhase += dt * 9;
      const a = on ? (Math.sin(this.lightPhase) > 0 ? 1 : 0.05) : 0.05, b = on ? (Math.sin(this.lightPhase) > 0 ? 0.05 : 1) : 0.05;
      this.model.lights.red.color.setRGB(4 * a, 0.1 * a, 0.15 * a); this.model.lights.blue.color.setRGB(0.1 * b, 0.4 * b, 5 * b);
    }
  }

  dispose() { this.scene.remove(this.mesh); this.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
}

// ---------------------------------------------------------------------------
// Car-vs-car impulses using the two-circle bodies. Off-centre contacts create
// yaw, so a nudge on the rear quarter spins the target (the PIT manoeuvre).
// ---------------------------------------------------------------------------
export function resolveVehicleCollisions(vehicles, events) {
  const n = vehicles.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const A = vehicles[i], B = vehicles[j];
    const dx0 = B.pos.x - A.pos.x, dz0 = B.pos.z - A.pos.z; if (dx0 * dx0 + dz0 * dz0 > 49 || Math.abs((A.alt || 0) - (B.alt || 0)) > 2.5) continue;
    const ca = A.circles(), cb = B.circles();
    for (const a of ca) for (const b of cb) {
      let nx = b[0] - a[0], nz = b[1] - a[1]; const d = Math.hypot(nx, nz), R = A.radius + B.radius;
      if (d >= R || d === 0) continue; nx /= d; nz /= d;
      const pen = R - d, mA = A.mass, mB = B.mass, im = 1 / mA + 1 / mB;
      // positional correction
      A.pos.x -= nx * pen * (1 / mA) / im; A.pos.z -= nz * pen * (1 / mA) / im;
      B.pos.x += nx * pen * (1 / mB) / im; B.pos.z += nz * pen * (1 / mB) / im;
      // contact point and lever arms
      const px = a[0] + nx * A.radius, pz = a[1] + nz * A.radius;
      const rAx = px - A.pos.x, rAz = pz - A.pos.z, rBx = px - B.pos.x, rBz = pz - B.pos.z;
      // point velocities: v + ω × r  →  (v.x + ω r.z, v.z − ω r.x)
      const vAx = A.vx + A.angVel * rAz, vAz = A.vz - A.angVel * rAx, vBx = B.vx + B.angVel * rBz, vBz = B.vz - B.angVel * rBx;
      const vn = (vAx - vBx) * nx + (vAz - vBz) * nz; if (vn <= 0) continue;
      const pA = rAz * nx - rAx * nz, pB = rBz * nx - rBx * nz, e = 0.25;
      const j = (1 + e) * vn / (im + pA * pA / A.inertia + pB * pB / B.inertia);
      A.vx -= j * nx / mA; A.vz -= j * nz / mA; B.vx += j * nx / mB; B.vz += j * nz / mB;
      const spinBoost = 1.6; // exaggerate yaw for arcade feel
      A.angVel -= spinBoost * pA * j / A.inertia; B.angVel += spinBoost * pB * j / B.inertia;
      if (vn > 3) {
        A.spinTimer = Math.max(A.spinTimer, Math.min(1.2, vn * 0.08)); B.spinTimer = Math.max(B.spinTimer, Math.min(1.2, vn * 0.08));
        events.push({ type: 'carHit', a: A, b: B, speed: vn, x: px, z: pz });
        if (vn > 7) { A.damage(vn * 0.6 * (B.mass / 1400)); B.damage(vn * 0.6 * (A.mass / 1400)); }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Plane: arcade flight model. W/S throttle, A/D bank (which turns you),
// Space pulls up, Shift pushes the nose down. Lift builds with airspeed;
// below stall speed you sink. Touch down gently on the runway or crash.
// ---------------------------------------------------------------------------
export class Plane extends Vehicle {
  constructor(scene, color, stripe, opts = {}) {
    super(scene, 'plane', color, { ...opts, stripe });
    this.alt = 0; this.pitchA = 0; this.bank = 0; this.thrust = 0; this.airspeed = 0; this.radius = 1.6; this.circleOff = 2.2;
    this.health = this.maxHealth = 160; this.camDist = 13; this.isPlane = true;
  }
  get speed() { return this.airspeed; }
  get forwardSpeed() { return this.airspeed; }
  get lateralSpeed() { return 0; }
  canExit() { return this.alt < 0.6 && this.airspeed < 6; }
  step(dt, world, events) {
    const c = this.disabled ? { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false } : this.control;
    // throttle lever: W raises, S lowers (and brakes on the ground)
    this.thrust = Math.max(0, Math.min(1, this.thrust + (c.throttle - c.brake) * dt * 0.6));
    const onGround = this.alt <= 0.01, stall = 26;
    this.airspeed += (this.thrust * 15 - this.airspeed * this.airspeed * 0.0028 - (onGround ? 0.6 + c.brake * 9 : 0) + Math.sin(-this.pitchA) * 9.8) * dt;
    this.airspeed = Math.max(0, Math.min(78, this.airspeed));
    const pitchIn = (c.handbrake ? 1 : 0) - (c.nitro ? 1 : 0);
    if (onGround) {
      this.bank *= 0.8; this.heading += c.steer * -0.9 * dt * Math.min(1, this.airspeed / 8);
      this.pitchA = this.airspeed > stall * 0.9 && pitchIn > 0 ? 0.12 : 0;
    } else {
      this.bank += (c.steer * -0.8 - this.bank) * Math.min(1, dt * 2);
      this.pitchA += (pitchIn * 0.45 - this.pitchA) * Math.min(1, dt * 1.6);
      this.heading += Math.sin(this.bank) * dt * (0.5 + this.airspeed / 60);
    }
    const lift = Math.max(0, Math.min(1, (this.airspeed - stall * 0.7) / (stall * 0.5)));
    let vy = Math.sin(this.pitchA) * this.airspeed * lift - (1 - lift) * 9 * (onGround ? 0 : 1);
    const prevAlt = this.alt; this.alt = Math.max(0, this.alt + vy * dt); if (this.alt > 420) this.alt = 420;
    const h = Math.cos(this.pitchA) * this.airspeed; this.vx = Math.sin(this.heading) * h; this.vz = Math.cos(this.heading) * h;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    // landing / crashing
    if (prevAlt > 0.01 && this.alt <= 0) { const sink = -vy; if (sink > 7 || Math.abs(this.bank) > 0.5 || world.surfaceAt(this.pos.x, this.pos.z) !== 'road' && this.airspeed > 20) this.damage(200); else events.push({ type: 'crash', v: this, speed: sink * 2, x: this.pos.x, z: this.pos.z, static: true }); }
    // buildings: low flying into anything solid ends the flight
    if (this.alt < 22) { const p = { x: this.pos.x, z: this.pos.z }; const hit = world.colliders.resolveCircle(p, 1.4); if (hit) { if (this.airspeed > 10 || this.alt > 1) this.damage(500); this.pos.x = p.x; this.pos.z = p.z; this.airspeed *= 0.3; } }
    const B = CITY.bounds, far = 900; // you can fly out over the sea, but not forever
    this.pos.x = Math.max(-far - 300, Math.min(far, this.pos.x)); this.pos.z = Math.max(-far, Math.min(far, this.pos.z));
    if (this.alt <= 0 && (this.pos.x > B.maxX + 30 || this.pos.x < B.minX - 5 || Math.abs(this.pos.z) > B.maxZ + 14)) this.damage(500); // ditched in the sea
    this.y = this.alt + (this.alt <= 0 ? world.groundHeight(this.pos.x, this.pos.z) : 0); this.angVel = 0; this.sliding = 0; this.boosting = false;
  }
  sync(dt) {
    this.mesh.position.set(this.pos.x, this.y, this.pos.z);
    this.mesh.rotation.set(0, this.heading, 0); this.model.body.rotation.set(-this.pitchA, 0, this.bank);
    if (this.model.prop) this.model.prop.rotation.z += dt * (6 + this.thrust * 60);
    if (this.model.strobe) this.model.strobe.visible = Math.sin(performance.now() / 120) > 0.6;
  }
}

// ---------------------------------------------------------------------------
// Motorcycle: car physics on a narrow body, with a strong lean into turns.
// ---------------------------------------------------------------------------
export class Moto extends Vehicle {
  constructor(scene, color, opts = {}) {
    super(scene, 'moto', color, opts);
    this.radius = 0.55; this.circleOff = 0.75; this.health = this.maxHealth = 70; this.camDist = 6.2; this.isMoto = true; this.lean = 0;
  }
  sync(dt, n) {
    super.sync(dt, n);
    const target = Math.max(-0.6, Math.min(0.6, this.angVel * this.forwardSpeed * 0.035));
    this.lean += (target - this.lean) * Math.min(1, dt * 6);
    this.model.body.rotation.z = this.lean; this.model.body.rotation.x = Math.max(-0.12, Math.min(0.12, this.pitch * 2));
    this.model.rider.visible = this.role !== 'parked' || this.speed > 1;
  }
}
export function createVehicle(scene, kind, color, opts = {}) { return kind === 'moto' ? new Moto(scene, color, opts) : new Vehicle(scene, kind, color, opts); }

// ---------------------------------------------------------------------------
// Helicopter: W/S nose down/up (fly forward/back), A/D yaw, Space climb,
// Shift descend. The rotor spools up once someone is at the controls.
// ---------------------------------------------------------------------------
export class Heli extends Vehicle {
  constructor(scene, color, stripe, opts = {}) {
    super(scene, 'heli', color, { ...opts, stripe });
    this.alt = 0; this.vy = 0; this.spool = 0; this.tiltX = 0; this.tiltZ = 0; this.radius = 1.9; this.circleOff = 1.2;
    this.health = this.maxHealth = 220; this.camDist = 15; this.isHeli = true; this.isAir = true;
  }
  canExit() { return this.alt < 0.6 && this.speed < 4; }
  step(dt, world, events) {
    const c = this.disabled ? { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false } : this.control;
    const manned = this.role === 'player' && !this.disabled;
    this.spool = Math.max(0, Math.min(1, this.spool + (manned ? 0.6 : -0.25) * dt));
    const up = (c.handbrake ? 1 : 0) - (c.nitro ? 1 : 0), flying = this.spool > 0.85;
    if (flying) this.vy += (up * 10 - this.vy) * Math.min(1, dt * 2.2);
    else this.vy -= 9.8 * dt;
    if (this.disabled && this.alt > 0) this.vy -= 6 * dt;
    // forward/back by tilting the rotor disc
    const fIn = c.throttle - c.brake, airborne = this.alt > 0.4;
    this.tiltX += ((airborne ? fIn * 0.26 : 0) - this.tiltX) * Math.min(1, dt * 3);
    const fx = this.fwdX, fz = this.fwdZ, rx = -fz, rz = fx;
    let vF = this.vx * fx + this.vz * fz, vS = this.vx * rx + this.vz * rz;
    if (airborne) { vF += (fIn * (fIn > 0 ? this.T.maxSpeed : 14) - vF) * Math.min(1, dt * 0.8); vS *= Math.exp(-dt * 1.6); }
    else { vF *= Math.exp(-dt * 5); vS *= Math.exp(-dt * 5); }
    const yawT = this.spool > 0.5 ? -c.steer * 1.5 : 0;
    this.angVel += (yawT - this.angVel) * Math.min(1, dt * 3.5);
    this.heading += this.angVel * dt;
    this.tiltZ += (this.angVel * Math.min(1, Math.abs(vF) / 12) * 0.18 - this.tiltZ) * Math.min(1, dt * 3);
    this.vx = fx * vF + rx * vS; this.vz = fz * vF + rz * vS;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    const prevAlt = this.alt; this.alt = Math.min(380, Math.max(0, this.alt + this.vy * dt));
    if (prevAlt > 0.05 && this.alt <= 0) { const sink = -this.vy; this.vy = 0; if (sink > 9) this.damage(sink * 14); else if (sink > 3) events.push({ type: 'crash', v: this, speed: sink * 2, x: this.pos.x, z: this.pos.z, static: true }); }
    if (this.alt <= 0) this.vy = Math.max(0, this.vy);
    // low-level obstacles: bounce off walls, hard hits hurt
    if (this.alt < 22) {
      const p = { x: this.pos.x, z: this.pos.z }, hit = world.colliders.resolveCircle(p, 2.2);
      if (hit) { const vn = this.vx * hit.nx + this.vz * hit.nz; this.pos.x = p.x; this.pos.z = p.z; if (vn < 0) { this.vx -= 1.5 * vn * hit.nx; this.vz -= 1.5 * vn * hit.nz; if (-vn > 6) { this.damage(-vn * 4); events.push({ type: 'crash', v: this, speed: -vn, x: p.x, z: p.z, static: true }); } } }
    }
    const B = CITY.bounds, far = 900;
    this.pos.x = Math.max(-far - 300, Math.min(far, this.pos.x)); this.pos.z = Math.max(-far, Math.min(far, this.pos.z));
    if (this.alt <= 0 && (this.pos.x > B.maxX + 30 || this.pos.x < B.minX - 5 || Math.abs(this.pos.z) > B.maxZ + 14)) this.damage(500);
    this.y = this.alt + Math.max(-2, world.groundHeight(this.pos.x, this.pos.z)); this.sliding = 0; this.boosting = false;
  }
  sync(dt) {
    this.mesh.position.set(this.pos.x, this.y, this.pos.z);
    this.mesh.rotation.set(0, this.heading, 0); this.model.body.rotation.set(this.tiltX, 0, this.tiltZ);
    this.model.rotor.rotation.y += dt * this.spool * 42; this.model.tailRotor.rotation.x += dt * this.spool * 60;
    this.model.strobe.visible = this.spool > 0.2 && Math.sin(performance.now() / 120) > 0.6;
  }
}

// ---------------------------------------------------------------------------
// Speedboat: only lives on the bay east of the beach. Shift = boost.
// ---------------------------------------------------------------------------
export const SEA_X = CITY.bounds.maxX + 6;
export class Boat extends Vehicle {
  constructor(scene, color, stripe, opts = {}) {
    super(scene, 'boat', color, { ...opts, stripe });
    this.radius = 1.3; this.circleOff = 1.7; this.health = this.maxHealth = 150; this.camDist = 11; this.isBoat = true; this.t = Math.random() * 9;
  }
  canExit() { return this.speed < 6 && this.pos.x < SEA_X + 26; }
  step(dt, world, events) {
    const T = this.T, c = this.disabled ? { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false } : this.control;
    const fx = this.fwdX, fz = this.fwdZ, rx = -fz, rz = fx;
    let vF = this.vx * fx + this.vz * fz, vS = this.vx * rx + this.vz * rz;
    this.boosting = c.nitro && this.nitro > 0 && c.throttle > 0;
    if (this.boosting) this.nitro = Math.max(0, this.nitro - T.nitroDrain * dt); else this.nitro = Math.min(1, this.nitro + T.nitroRegen * dt);
    const top = T.maxSpeed + (this.boosting ? T.nitroSpeed : 0);
    if (c.throttle > 0) vF += (T.accel + (this.boosting ? T.nitroAccel : 0)) * c.throttle * Math.max(0.1, 1 - vF / top) * dt;
    if (c.brake > 0) vF = Math.max(-T.reverseMax, vF - T.brake * c.brake * dt);
    vF *= Math.exp(-dt * (c.throttle > 0 ? 0.08 : 0.45)); vS *= Math.exp(-dt * (c.handbrake ? 0.6 : 1.8));
    const sp = Math.abs(vF), target = -c.steer * T.steerRate * Math.min(1, sp / 5) * (vF >= 0 ? 1 : -1) * (c.handbrake ? 1.5 : 1);
    this.angVel += (target - this.angVel) * Math.min(1, dt * T.steerResponse);
    this.heading += this.angVel * dt; this.sliding = Math.abs(vS);
    this.vx = fx * vF + rx * vS; this.vz = fz * vF + rz * vS;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    if (this.pos.x < SEA_X) { if (-this.vx > 8) { this.damage(-this.vx * 1.5); events.push({ type: 'crash', v: this, speed: -this.vx, x: this.pos.x, z: this.pos.z, static: true }); } this.pos.x = SEA_X; this.vx = Math.abs(this.vx) * 0.2; }
    this.pos.x = Math.min(900, this.pos.x); this.pos.z = Math.max(-900, Math.min(900, this.pos.z));
    this.t += dt; this.y = CITY.waterY - 0.25 + Math.sin(this.t * 2.3) * 0.08;
  }
  sync(dt) {
    this.mesh.position.set(this.pos.x, this.y, this.pos.z); this.mesh.rotation.set(0, this.heading, 0);
    const sp = this.forwardSpeed; this.roll += ((-this.angVel * sp * 0.006) - this.roll) * Math.min(1, dt * 4);
    this.model.body.rotation.set(-Math.min(0.12, Math.max(0, sp) * 0.004) + Math.sin(this.t * 1.7) * 0.02, 0, Math.max(-0.2, Math.min(0.2, this.roll)) + Math.sin(this.t * 2.3) * 0.02);
  }
}
