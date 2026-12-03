// =============================================================================
// Characters.js — shared low-poly human builder, outfits and procedural poses.
//
// Every person in Solis Bay (Mateo, story contacts, pedestrians, gangs, cops)
// is built here. Body parts are merged, vertex-coloured meshes (10 draws per
// person), so a street full of people stays cheap.
//   buildHuman(outfit)          → rig {root, hips, torso, head, arms, legs, hand}
//   poseHuman(rig, state, dt)   → walk / run / aim / cower / dead / idle-talk
//   attachWeapon(rig, id)       → shows the right gun in the right hand
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 });
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

function piece(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)); geo.applyMatrix4(_m);
  if (!geo.index) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function mesh(parts) { const m = new THREE.Mesh(mergeGeometries(parts), MAT); m.castShadow = true; return m; }

// ---- Outfits -------------------------------------------------------------------
const SKINS = ['#f1c7a5', '#d9a27c', '#c68a62', '#9c6644', '#6e4630', '#e8b894'];
const HAIRS = ['#1b130e', '#3b2416', '#6b4a2b', '#c9a15a', '#111', '#8a3b1c'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const OUTFITS = {
  mateo:    { jacket: '#f4f1e8', shirt: '#ff8fb5', pants: '#f4f1e8', skin: '#c68a62', hair: '#1b130e', shoes: '#e6d6be', shades: true, rolled: true },
  lu:       { jacket: '#2fb6c9', shirt: '#fff4e6', pants: '#1d2a44', skin: '#d9a27c', hair: '#1b130e', shoes: '#111', female: true, longHair: true },
  benny:    { jacket: '#c0392b', shirt: '#f1c40f', pants: '#3b3b44', skin: '#f1c7a5', hair: '#c9a15a', shoes: '#ddd', cap: '#1f4fb5' },
  dex:      { jacket: '#7b2fd6', shirt: '#111', pants: '#2a2a33', skin: '#9c6644', hair: '#111', shoes: '#fff', shades: true, chain: true },
  okafor:   { jacket: '#e67e22', shirt: '#2c3e50', pants: '#2c3e50', skin: '#6e4630', hair: '#111', shoes: '#222', female: true, longHair: true },
  ocampo:   { jacket: '#151518', shirt: '#b3122e', pants: '#151518', skin: '#d9a27c', hair: '#ccc', shoes: '#111', chain: true, big: 1.08 },
  haldane:  { jacket: '#8a7a64', shirt: '#eee', pants: '#4a4033', skin: '#f1c7a5', hair: '#8a3b1c', shoes: '#222', female: true, longHair: true },
  lobos:    () => ({ jacket: '#1b1b22', shirt: pick(['#b3122e', '#8a0f22']), pants: '#1b1b22', skin: pick(SKINS), hair: pick(HAIRS), shoes: '#111', shades: Math.random() < 0.6 }),
  calder:   () => ({ jacket: pick(['#6b2fb5', '#8e44ad', '#5b2a86']), shirt: '#111', pants: '#2a2a33', skin: pick(SKINS), hair: pick(HAIRS), shoes: '#fff', chain: true }),
  union:    () => ({ jacket: '#e67e22', shirt: '#444', pants: '#2c3e50', skin: pick(SKINS), hair: pick(HAIRS), shoes: '#3a2a1a', cap: '#d35400' }),
  okeelanta:() => ({ jacket: pick(['#4b5d32', '#5d6b3a']), shirt: '#c8b68a', pants: '#5a4a33', skin: pick(SKINS), hair: pick(HAIRS), shoes: '#3a2a1a', cap: '#3a3a2a' }),
  cop:      () => ({ jacket: '#2b4a8c', shirt: '#2b4a8c', pants: '#1a2340', skin: pick(SKINS), hair: pick(HAIRS), shoes: '#111', cap: '#1a2340', shades: Math.random() < 0.5 }),
  army:     () => ({ jacket: '#5b6b3c', shirt: '#4a5631', pants: '#5b6b3c', skin: pick(SKINS), hair: '#111', shoes: '#2b2418', cap: '#4a5631', vest: true }),
  swat:     () => ({ jacket: '#22252b', shirt: '#22252b', pants: '#22252b', skin: pick(SKINS), hair: '#111', shoes: '#111', cap: '#111', vest: true }),
  ped:      () => {
    const f = Math.random() < 0.45;
    const loud = ['#ff5c9a', '#36d6c4', '#ffb347', '#6a7bff', '#ffe066', '#ff7b54', '#b8f0c0', '#fff', '#9fe3d6'];
    return { jacket: Math.random() < 0.5 ? pick(loud) : null, shirt: pick(loud), pants: pick(['#f4f1e8', '#2a3550', '#c9b38a', '#fff', '#1b1b22', '#7fb3d5']), skin: pick(SKINS), hair: pick(HAIRS), shoes: pick(['#fff', '#111', '#c0392b']), female: f, longHair: f && Math.random() < 0.8, shades: Math.random() < 0.35, shorts: Math.random() < 0.4, cap: Math.random() < 0.15 ? pick(loud) : null };
  },
};

// ---- Builder -------------------------------------------------------------------
export function buildHuman(outfit) {
  const o = typeof outfit === 'function' ? outfit() : outfit;
  const jacket = o.jacket || o.shirt, skin = o.skin, k = o.big || 1, fem = !!o.female;
  const root = new THREE.Group(), hips = new THREE.Group(); hips.position.y = 0.98; root.add(hips); root.scale.setScalar(k * (fem ? 0.95 : 1));
  // torso: waist, chest/jacket, open shirt, lapels, neck
  const tw = fem ? 0.44 : 0.52;
  const torsoParts = [piece(B(tw - 0.06, 0.2, 0.25), o.pants, 0, 0.06, 0), piece(B(tw, 0.48, 0.27), jacket, 0, 0.38, 0)];
  if (o.jacket) { torsoParts.push(piece(B(0.2, 0.34, 0.02), o.shirt, 0, 0.42, 0.14)); torsoParts.push(piece(B(0.06, 0.3, 0.025), jacket, -0.12, 0.42, 0.142), piece(B(0.06, 0.3, 0.025), jacket, 0.12, 0.42, 0.142)); }
  torsoParts.push(piece(B(0.07, 0.06, 0.03), skin, 0, 0.56, 0.143), piece(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 8), skin, 0, 0.66, 0));
  if (o.chain) torsoParts.push(piece(new THREE.TorusGeometry(0.09, 0.012, 4, 12), '#d4af37', 0, 0.55, 0.13, 0.4));
  if (o.vest) torsoParts.push(piece(B(tw + 0.04, 0.42, 0.33), '#3a3f47', 0, 0.38, 0));
  const torso = new THREE.Group(); hips.add(torso); torso.add(mesh(torsoParts));
  // head: skull, hair, optional long hair, cap, aviators, nose
  const headParts = [piece(new THREE.SphereGeometry(0.12, 12, 10), skin, 0, 0, 0, 0, 0, 0, 0.95, 1.12, 1.02)];
  headParts.push(piece(new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), o.hair, 0, 0.025, -0.012, -0.25, 0, 0, 0.98, 1.1, 1.06));
  if (o.longHair) headParts.push(piece(B(0.25, 0.3, 0.1), o.hair, 0, -0.08, -0.09));
  if (o.cap) { headParts.push(piece(new THREE.CylinderGeometry(0.132, 0.132, 0.08, 12), o.cap, 0, 0.09, 0)); headParts.push(piece(B(0.2, 0.02, 0.12), o.cap, 0, 0.06, 0.13)); }
  if (o.shades) { headParts.push(piece(B(0.075, 0.045, 0.02), '#16161a', -0.048, 0.015, 0.115, 0, -0.12), piece(B(0.075, 0.045, 0.02), '#16161a', 0.048, 0.015, 0.115, 0, 0.12), piece(B(0.2, 0.012, 0.012), '#d4af37', 0, 0.038, 0.118)); }
  else headParts.push(piece(B(0.03, 0.02, 0.01), '#1a1010', -0.045, 0.02, 0.118), piece(B(0.03, 0.02, 0.01), '#1a1010', 0.045, 0.02, 0.118));
  headParts.push(piece(B(0.03, 0.05, 0.03), skin, 0, -0.02, 0.122));
  const head = new THREE.Group(); head.position.y = 0.8; torso.add(head); head.add(mesh(headParts));
  // arms (shoulder pivot + elbow pivot)
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group(); arm.position.set(sx * (tw / 2 + 0.05), 0.58, 0); torso.add(arm);
    arm.add(mesh([piece(B(0.13, 0.3, 0.14), jacket, 0, -0.14, 0)]));
    const fore = new THREE.Group(); fore.position.y = -0.29; arm.add(fore);
    const sleeve = o.rolled || !o.jacket ? skin : jacket;
    const fp = [piece(B(0.11, 0.25, 0.11), sleeve, 0, -0.14, 0), piece(B(0.09, 0.1, 0.11), skin, 0, -0.32, 0.01)];
    if (o.rolled) fp.push(piece(B(0.14, 0.07, 0.15), jacket, 0, -0.02, 0));
    fore.add(mesh(fp));
    const hand = new THREE.Group(); hand.position.set(0, -0.34, 0.06); fore.add(hand);
    arms.push({ arm, fore, hand });
  }
  // legs (hip pivot + knee pivot)
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(sx * 0.11, 0, 0); hips.add(leg);
    leg.add(mesh([piece(B(0.17, 0.5, 0.2), o.pants, 0, -0.25, 0)]));
    const shin = new THREE.Group(); shin.position.y = -0.5; leg.add(shin);
    shin.add(mesh([piece(B(0.15, 0.44, 0.18), o.shorts ? skin : o.pants, 0, -0.22, 0), piece(B(0.15, 0.09, 0.3), o.shoes, 0, -0.45, 0.05)]));
    legs.push({ leg, shin });
  }
  // fake contact shadow (cheap, always under the feet)
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.45, 12).rotateX(-Math.PI / 2), BLOB_MAT); blob.position.y = 0.03; blob.scale.set(1, 1, 0.8); root.add(blob);
  const rig = { root, hips, torso, head, arms, legs, hand: arms[1].hand, weapon: null, outfit: o };
  rig.root.userData.lod = { top: jacket, legs: o.pants, skin };
  return rig;
}
const BLOB_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });

// ---- Weapon models ----------------------------------------------------------------
const GUN_MAT = new THREE.MeshStandardMaterial({ color: '#1d1d22', roughness: 0.35, metalness: 0.8 });
const WOOD_MAT = new THREE.MeshStandardMaterial({ color: '#6b3f22', roughness: 0.6 });
export function buildGun(id) {
  const g = new THREE.Group(), add = (w, h, d, x, y, z, m = GUN_MAT) => { const b = new THREE.Mesh(B(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; g.add(b); };
  if (id === 'pistol') { add(0.04, 0.07, 0.17, 0, 0, 0.05); add(0.035, 0.1, 0.05, 0, -0.07, -0.01, WOOD_MAT); }
  else if (id === 'smg') { add(0.05, 0.09, 0.26, 0, 0, 0.08); add(0.035, 0.16, 0.045, 0, -0.1, 0.05); add(0.02, 0.02, 0.1, 0, 0.01, 0.25); }
  else if (id === 'shotgun') { add(0.05, 0.06, 0.75, 0, 0, 0.25); add(0.05, 0.05, 0.25, 0, -0.045, 0.3, WOOD_MAT); add(0.06, 0.1, 0.26, 0, -0.03, -0.2, WOOD_MAT); }
  else if (id === 'rifle') { add(0.05, 0.09, 0.6, 0, 0, 0.2); add(0.04, 0.17, 0.05, 0, -0.11, 0.16); add(0.05, 0.1, 0.24, 0, -0.02, -0.18); add(0.03, 0.04, 0.12, 0, 0.07, 0.15); }
  else if (id === 'grenade') { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.16, 8), new THREE.MeshStandardMaterial({ color: '#5a6a3a' })); s.rotation.x = Math.PI / 2; g.add(s); }
  return g;
}
export function attachWeapon(rig, id) {
  if (rig.weaponId === id) return;
  if (rig.weapon) rig.hand.remove(rig.weapon);
  rig.weapon = id ? buildGun(id) : null; rig.weaponId = id;
  if (rig.weapon) rig.hand.add(rig.weapon);
}

// ---- Pose -----------------------------------------------------------------------
// state: {speed, phase, aiming, twoHanded, airborne, dead, deadT, cower, talk, t}
export function poseHuman(r, s) {
  const L = r.legs, A = r.arms;
  if (s.dead) {
    const k = Math.min(1, s.deadT * 3);
    r.root.rotation.x = -Math.PI / 2 * k * (s.fallDir || 1); r.hips.position.y = 0.98; r.root.children[r.root.children.length - 1].visible = false;
    L[0].leg.rotation.x = 0.2; L[1].leg.rotation.x = -0.1; A[0].arm.rotation.set(-0.3, 0, 0.9); A[1].arm.rotation.set(-0.3, 0, -0.9);
    return;
  }
  r.root.rotation.x = 0;
  if (s.cower) {
    r.hips.position.y = 0.6; L[0].leg.rotation.x = -1.4; L[1].leg.rotation.x = -1.4; L[0].shin.rotation.x = 2.2; L[1].shin.rotation.x = 2.2;
    A[0].arm.rotation.set(-2.6, 0, 0.3); A[1].arm.rotation.set(-2.6, 0, -0.3); A[0].fore.rotation.x = -1.2; A[1].fore.rotation.x = -1.2; r.torso.rotation.x = 0.4; return;
  }
  if (s.handsUp) {
    r.hips.position.y = 0.98; L[0].leg.rotation.x = 0; L[1].leg.rotation.x = 0; L[0].shin.rotation.x = 0; L[1].shin.rotation.x = 0; r.torso.rotation.set(-0.05, 0, 0);
    A[0].arm.rotation.set(-2.9, 0, 0.35); A[1].arm.rotation.set(-2.9, 0, -0.35); A[0].fore.rotation.x = -0.5; A[1].fore.rotation.x = -0.5; return;
  }
  const amp = Math.min(1, s.speed / 7.5) * 0.8, ph = s.phase, sn = Math.sin(ph);
  L[0].leg.rotation.x = sn * amp; L[1].leg.rotation.x = -sn * amp;
  L[0].shin.rotation.x = Math.max(0, -Math.cos(ph)) * amp * 1.3; L[1].shin.rotation.x = Math.max(0, Math.cos(ph)) * amp * 1.3;
  A[0].arm.rotation.set(-sn * amp * 0.8, 0, 0.08); A[0].fore.rotation.x = -0.25 - amp * 0.4;
  A[1].arm.rotation.set(sn * amp * 0.8, 0, -0.08); A[1].fore.rotation.x = -0.25 - amp * 0.4;
  if (s.phone) { A[1].arm.rotation.set(-0.4, 0, -0.9); A[1].fore.rotation.x = -2.3; r.head.rotation.set(0, Math.sin(s.t * 0.9) * 0.25, 0.12); }
  else if (s.talk) { A[1].arm.rotation.set(-0.5 + Math.sin(s.t * 3) * 0.2, 0, -0.2); A[1].fore.rotation.x = -0.9 + Math.sin(s.t * 4.2) * 0.3; r.head.rotation.y = Math.sin(s.t * 1.3) * 0.15; }
  if (s.aiming) {
    A[1].arm.rotation.set(-1.5 + (s.pitch || 0), 0, 0); A[1].fore.rotation.x = 0;
    if (s.twoHanded) { A[0].arm.rotation.set(-1.35 + (s.pitch || 0), 0.6, 0); A[0].fore.rotation.x = -0.35; r.torso.rotation.y = 0.35; }
    else r.torso.rotation.y = 0.12;
    r.head.rotation.x = -(s.pitch || 0) * 0.6;
  } else { r.torso.rotation.y = 0; if (!s.talk) r.head.rotation.set(0, 0, 0); }
  r.hips.position.y = 0.98 + Math.abs(Math.cos(ph)) * amp * 0.06 + (s.airborne ? 0.05 : 0);
  if (s.airborne) { L[0].leg.rotation.x = -0.5; L[1].leg.rotation.x = 0.3; L[0].shin.rotation.x = 0.8; }
  r.torso.rotation.x = Math.min(0.28, s.speed * 0.025);
}
