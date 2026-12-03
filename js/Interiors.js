// =============================================================================
// Interiors.js — buildings you can walk into.
//
// Each interior is a small furnished room built far west of the map
// (x ≈ 2200, past the horizon), so the city doesn't need to be hollowed out.
// Walking into a door marker fades to black and moves you inside; the exit
// marker brings you back to the street. Inside, markers work as usual:
//   safehouse  bed (sleep: heal + save), wardrobe (outfits), stash (inventory)
//   bodega     shop counter
//   gunshop    gun counter + a firing lane
//   club       bar (drinks), dance floor with people, DJ booth
//   bank       tellers, guards and a vault (aim at the teller to rob it)
//   diner      counter food that heals
// Robberies: aim a gun at a clerk for a few seconds to empty the till. It
// trips a silent alarm (wanted stars) and that store stays empty for days.
// One shared PointLight is moved into whichever room you're in (fixed light
// count = no shader recompiles).
// =============================================================================
import * as THREE from 'three';
import { LOC } from './Items.js';
import { OUTFITS } from './Characters.js';

export const ORIGIN_X = 2200; // far out past the horizon; World.groundHeight is flat there
export const INTERIORS = {
  safehouse: { name: 'Vega safehouse', door: { x: 228.5, z: 60 }, out: { x: 230.5, z: 60 }, size: [16, 12], floor: '#c9b49a', wall: '#f2e3d0', accent: '#2fb6c9', light: '#ffe2bd' },
  bodega:    { name: 'Bodega Reyes', door: { x: LOC.bodega.x + 2.5, z: LOC.bodega.z + 2.5 }, out: { x: LOC.bodega.x + 2.5, z: LOC.bodega.z + 4.5 }, size: [12, 10], floor: '#dcd6c8', wall: '#f7e7a8', accent: '#e74c3c', light: '#fff4d6' },
  gunshop:   { name: 'Armería Ocho', door: { x: LOC.gunshop.x, z: LOC.gunshop.z }, out: { x: LOC.gunshop.x + 2, z: LOC.gunshop.z }, size: [14, 10], floor: '#5b5650', wall: '#8a7f72', accent: '#ff9a3c', light: '#ffd9a0' },
  bank:      { name: 'First Coral Bank', door: { x: LOC.bank.x, z: LOC.bank.z }, out: { x: LOC.bank.x + 2.2, z: LOC.bank.z }, size: [22, 16], floor: '#e9e4da', wall: '#d8cfc0', accent: '#c9a227', light: '#fff1d6', lightI: 10 },
  diner:     { name: "Rosie's Diner", door: { x: LOC.diner.x, z: LOC.diner.z }, out: { x: LOC.diner.x - 2.2, z: LOC.diner.z }, size: [16, 13], floor: '#b9b2a6', wall: '#3f8f86', ceil: '#7d776c', accent: '#ff2f8f', light: '#ffe6c8', lightI: 6 },
  hospital:  { name: 'Solis General', door: { x: LOC.hospital.x, z: LOC.hospital.z }, out: { x: LOC.hospital.x + 2.2, z: LOC.hospital.z }, size: [18, 14], floor: '#e6eef0', wall: '#dff3f2', accent: '#2fb6c9', light: '#eefcff', lightI: 9 },
  gym:       { name: 'Muscle Beach Gym', door: { x: 228.5, z: 262 }, out: { x: 230.5, z: 262 }, size: [20, 14], floor: '#3a3a40', wall: '#d9d0c4', accent: '#ff2f8f', light: '#fff0e0', lightI: 9 },
  mall:      { name: 'Palmetto Plaza', door: { x: -120, z: 362.5 }, out: { x: -120, z: 360 }, size: [30, 20], floor: '#efe9df', wall: '#f6e6d6', accent: '#ff7aa8', light: '#fff3e0', lightI: 13 },
  motel:     { name: 'Sunset Motel, room 6', door: { x: 120, z: 294.5 }, out: { x: 120, z: 292 }, size: [12, 10], floor: '#7a5a4a', wall: '#e9d3b5', accent: '#ff9a3c', light: '#ffd9a8', lightI: 6 },
  arcade:    { name: 'Starlight Arcade', door: { x: LOC.arcade.x, z: LOC.arcade.z }, out: { x: LOC.arcade.x + 2.2, z: LOC.arcade.z }, size: [18, 12], floor: '#141028', wall: '#1d1236', ceil: '#120c22', accent: '#2ff3ff', light: '#b48cff', lightI: 7 },
  records:   { name: 'Palmwave Records', door: { x: LOC.records.x, z: LOC.records.z }, out: { x: LOC.records.x, z: LOC.records.z - 2.2 }, size: [14, 10], floor: '#5a4636', wall: '#f0e2c8', accent: '#ffd36b', light: '#ffe6c0', lightI: 7 },
  chapel:    { name: 'Chapel of the Palms', door: { x: -15, z: 286.5 }, out: { x: -15, z: 284 }, size: [14, 20], floor: '#cdbba0', wall: '#fbf8f2', accent: '#ffd36b', light: '#fff0d0', lightI: 8 },
  hotel:     { name: 'Hotel Riviera', door: { x: 228.5, z: 360 }, out: { x: 230.5, z: 360 }, size: [22, 16], floor: '#f4efe6', wall: '#9fe3d6', accent: '#ff2f8f', light: '#fff1e0', lightI: 10 },
  club:      { name: 'Club Prisma', door: null, out: null, size: [24, 18], floor: '#1a1030', wall: '#20123a', accent: '#ff2f8f', light: '#ff7ad9', club: true },
};

// Robbable places: seconds of aiming needed, cash range, cooldown in game days.
const ROB = {
  bodega: { time: 3.5, cash: [280, 560], cool: 2, lines: ['Okay, okay! Take it!', 'Please, I have kids!', 'Here, take the register!'] },
  diner:  { time: 3.5, cash: [220, 420], cool: 2, lines: ['Not the tip jar, please!', 'Take it and go!', 'Rosie is gonna kill me...'] },
  bank:   { time: 5, cash: [7000, 11000], cool: 4, lines: ["Don't shoot! I'll open the vault!", 'Okay! The vault, the vault!', 'Everybody stay calm!'] },
};
const angDiff = (a, b) => { let d = ((a - b + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return d; };

export class Interiors {
  constructor(game) {
    this.g = game; this.current = null; this.rooms = {}; this.peds = []; this.robT = 0; this.robPrompt = '';
    this.light = new THREE.PointLight(0xffffff, 0, 40, 1.4); game.scene.add(this.light);
    let k = 0;
    for (const id in INTERIORS) { this.rooms[id] = this._build(id, INTERIORS[id], ORIGIN_X, k * 60); k++; }
  }
  _build(id, I, ox, oz) {
    const g = this.g, grp = new THREE.Group(), [w, d] = I.size, C = g.world.colliders;
    const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, ...o });
    const box = (bw, bh, bd, x, y, z, m, solid) => { const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m); b.position.set(ox + x, y, oz + z); b.castShadow = true; b.receiveShadow = true; grp.add(b); if (solid) C.addBox(ox + x - bw / 2, oz + z - bd / 2, ox + x + bw / 2, oz + z + bd / 2); return b; };
    box(w, 0.2, d, 0, -0.1, 0, M(I.floor, { roughness: 0.5 }));
    box(w, 0.2, d, 0, 4.2, 0, M(I.ceil || '#efe9e0'));
    const wm = M(I.wall);
    box(w, 4.2, 0.4, 0, 2.1, -d / 2, wm, true); box(w, 4.2, 0.4, 0, 2.1, d / 2, wm, true); box(0.4, 4.2, d, -w / 2, 2.1, 0, wm, true); box(0.4, 4.2, d, w / 2, 2.1, 0, wm, true);
    const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(I.accent).multiplyScalar(2.2), toneMapped: false });
    box(w - 1, 0.12, 0.12, 0, 3.9, -d / 2 + 0.3, neon); // (no strip on the door wall: the camera sits there and it would bloom the whole view)
    const spot = { exit: { x: ox + w / 2 - 1.5, z: oz + d / 2 - 1.5 }, spawn: { x: ox, z: oz + d / 2 - 3.2 } }; // exit beacon in the corner so the camera never sits inside it
    if (id === 'safehouse') {
      box(3.6, 0.6, 2.2, -w / 2 + 2.4, 0.3, -d / 2 + 1.6, M('#e8e1f0'), true); box(3.6, 0.9, 0.3, -w / 2 + 2.4, 0.7, -d / 2 + 0.6, M('#6b3a5a'));
      box(2.4, 3, 0.8, w / 2 - 1.6, 1.5, -d / 2 + 0.7, M('#8a5a3a'), true);
      box(3, 0.8, 1.2, 0, 0.4, -1, M('#2a2a33'), true); box(2.6, 0.5, 0.6, 0, 1.1, -1.3, M('#141418'));
      box(1.4, 1, 1, w / 2 - 1.2, 0.5, 2, M('#4a4a52'), true);
      box(5, 0.05, 3.4, 0, 0.02, 1.5, M('#ff8fb5', { roughness: 1 }));
      spot.bed = { x: ox - w / 2 + 2.4, z: oz - d / 2 + 3.2 }; spot.wardrobe = { x: ox + w / 2 - 1.6, z: oz - d / 2 + 2 }; spot.stash = { x: ox + w / 2 - 2.6, z: oz + 2 };
    } else if (id === 'bodega' || id === 'gunshop') {
      box(w - 4, 1.1, 0.8, 0, 0.55, -d / 2 + 2.4, M(I.accent), true);
      for (let i = 0; i < 4; i++) box(0.5, 2.6, 4, -w / 2 + 1, 1.3, -d / 2 + 2 + i * 0.01, M(id === 'gunshop' ? '#3a3632' : '#c9c2b4'), true);
      for (let r = 0; r < 3; r++) box(w - 5, 0.08, 0.5, 0, 1.6 + r * 0.6, -d / 2 + 0.6, M(id === 'gunshop' ? '#222' : '#e0c08a'));
      spot.counter = { x: ox, z: oz - d / 2 + 3.6 };
      const clerk = g.npcs.spawnContact(id === 'gunshop' ? 'thug' : 'pedF', OUTFITS.ped(), ox, oz - d / 2 + 1.4, 0); clerk.interior = id; this.peds.push(clerk); spot.clerk = clerk;
    } else if (id === 'bank') {
      const marble = M('#f4efe6', { roughness: 0.25, metalness: 0.1 }), wood = M('#5a3a24', { roughness: 0.6 }), brass = M('#c9a227', { roughness: 0.3, metalness: 0.8 });
      box(w - 6, 1.2, 0.8, -2, 0.6, -d / 2 + 4, wood, true); box(w - 6, 0.1, 0.9, -2, 1.25, -d / 2 + 4, marble);
      for (let i = 0; i < 5; i++) box(0.06, 1.0, 0.06, -w / 2 + 4 + i * 3.4, 1.8, -d / 2 + 4.3, brass);
      box(w - 6, 0.06, 0.06, -2, 2.3, -d / 2 + 4.3, brass);
      for (const x of [-7, 7]) box(0.9, 4.2, 0.9, x, 2.1, 2.5, marble, true);
      const vault = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.5, 24).rotateX(Math.PI / 2), M('#8a8f96', { roughness: 0.3, metalness: 0.9 })); vault.position.set(ox + w / 2 - 3, 2, oz - d / 2 + 0.5); vault.castShadow = true; grp.add(vault); this.vaultDoor = vault;
      const hub = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.08, 6, 16), brass); hub.position.set(ox + w / 2 - 3, 2, oz - d / 2 + 0.8); grp.add(hub);
      box(8, 0.05, 4, 0, 0.02, 0, M('#7a1f2b', { roughness: 1 }));
      spot.vault = { x: ox + w / 2 - 3, z: oz - d / 2 + 2.2 };
      const clerk = g.npcs.spawnContact('pedF', OUTFITS.ped(), ox - 2, oz - d / 2 + 2.6, 0); clerk.interior = id; this.peds.push(clerk); spot.clerk = clerk;
      for (let i = 0; i < 3; i++) { const n = g.npcs.spawnContact(i % 2 ? 'ped' : 'pedF', OUTFITS.ped(), ox - 6 + i * 4, oz + 1 + (i % 2) * 2, Math.PI); n.interior = id; n.customer = true; this.peds.push(n); }
    } else if (id === 'diner') {
      const chrome = M('#d9d9de', { roughness: 0.2, metalness: 0.9 }), red = M('#d12d4a', { roughness: 0.5 });
      box(w - 6, 1.1, 0.9, -1, 0.55, -d / 2 + 2.6, M('#e5ded0'), true); box(w - 6, 0.08, 1.0, -1, 1.12, -d / 2 + 2.6, chrome);
      for (let i = 0; i < 6; i++) { box(0.5, 0.7, 0.5, -w / 2 + 4 + i * 1.6, 0.35, -d / 2 + 3.6, chrome); box(0.6, 0.12, 0.6, -w / 2 + 4 + i * 1.6, 0.76, -d / 2 + 3.6, red); }
      for (let i = 0; i < 3; i++) { const z = -1 + i * 2.6; box(1.6, 0.06, 1.1, w / 2 - 2.2, 0.8, z, M('#d8d2c8'), true); box(0.6, 0.9, 1.2, w / 2 - 0.9, 0.45, z, red); box(0.6, 0.9, 1.2, w / 2 - 3.5, 0.45, z, red); }
      box(1.2, 1.8, 0.8, -w / 2 + 1, 0.9, d / 2 - 2, M('#ff2f8f', { emissive: new THREE.Color('#ff2f8f'), emissiveIntensity: 0.6 }), true);
      for (let i = -3; i < 3; i++) for (let j = -2; j < 3; j++) if ((i + j) & 1) box(1.4, 0.02, 1.4, i * 1.4 + 0.7, 0.01, j * 1.4 + 1, M('#1c1c22'));
      spot.counter = { x: ox, z: oz - d / 2 + 4.2 };
      const clerk = g.npcs.spawnContact('pedF', OUTFITS.ped(), ox - 1, oz - d / 2 + 1.5, 0); clerk.interior = id; this.peds.push(clerk); spot.clerk = clerk;
      for (let i = 0; i < 2; i++) { const n = g.npcs.spawnContact('ped', OUTFITS.ped(), ox + w / 2 - 3.5 + i * 2.6, oz - 1 + i * 5.2, Math.PI / 2 * (i ? -1 : 1)); n.interior = id; n.customer = true; this.peds.push(n); }
    } else if (id === 'club') {
      const df = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), geo = new THREE.BufferGeometry(), pos = [], col = [];
      for (let i = -4; i < 4; i++) for (let j = -3; j < 3; j++) { const c = new THREE.Color().setHSL(((i + j) & 3) / 4 * 0.7 + 0.5, 1, 0.45).multiplyScalar(1.6); const x = ox + i * 1.4, z = oz + j * 1.4 + 1; pos.push(x, 0.03, z, x + 1.3, 0.03, z, x, 0.03, z + 1.3, x + 1.3, 0.03, z, x + 1.3, 0.03, z + 1.3, x, 0.03, z + 1.3); for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b); }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
      this.danceFloor = new THREE.Mesh(geo, df); grp.add(this.danceFloor);
      box(8, 1.1, 1, -w / 2 + 5, 0.55, -d / 2 + 2, M('#3a1d52'), true); box(8, 0.08, 1.2, -w / 2 + 5, 1.14, -d / 2 + 2, neon);
      box(4, 1.2, 2, w / 2 - 3, 0.6, -d / 2 + 2, M('#111'), true);
      spot.bar = { x: ox - w / 2 + 5, z: oz - d / 2 + 3.4 };
      for (let i = 0; i < 7; i++) { const n = g.npcs.spawnContact(i % 2 ? 'ped' : 'pedF', OUTFITS.ped(), ox - 4 + (i % 4) * 2.4, oz + (i < 4 ? -0.5 : 2.5), Math.random() * 6); n.dancer = true; n.interior = id; this.peds.push(n); }
    }
    else this._furnish(id, I, ox, oz, w, d, box, M, neon, spot, grp);
    grp.visible = false; g.scene.add(grp);
    return { id, I, grp, ox, oz, spot };
  }

  // The newer rooms: hospital, gym, mall, motel, arcade, record store, chapel, hotel.
  _furnish(id, I, ox, oz, w, d, box, M, neon, spot, grp) {
    const g = this.g, acts = spot.acts = [], who = (kind, x, z, f, o = {}) => { const n = g.npcs.spawnContact(kind, OUTFITS.ped(), ox + x, oz + z, f); n.interior = id; Object.assign(n, o); this.peds.push(n); return n; };
    const act = (k, x, z, label, color = I.accent, icon = '$') => acts.push({ id: 'in_act_' + k, x: ox + x, z: oz + z, label, color, icon });
    const glow = (c, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });
    if (id === 'hospital') {
      box(8, 1.1, 1, -2, 0.55, -d / 2 + 3, M('#ffffff'), true); box(8, 0.08, 1.1, -2, 1.12, -d / 2 + 3, M('#2fb6c9'));
      for (let i = 0; i < 3; i++) { const z = -d / 2 + 2.5 + i * 3.6; box(2.2, 0.6, 1.1, w / 2 - 1.6, 0.45, z, M('#f4f7f8'), true); box(0.6, 0.15, 1, w / 2 - 0.8, 0.82, z, M('#ffffff')); box(0.05, 2.4, 3, w / 2 - 3.2, 1.2, z, M('#9fe3d6', { transparent: true, opacity: 0.6 })); }
      box(0.3, 0.3, 3, -w / 2 + 0.3, 3.2, 0, glow('#ff3344', 2)); box(3, 0.3, 0.3, -w / 2 + 0.4, 3.2, 0, glow('#ff3344', 2));
      for (let i = 0; i < 4; i++) box(0.6, 0.5, 0.6, -w / 2 + 2 + i * 1.2, 0.25, d / 2 - 4, M('#2fb6c9'), true);
      who('pedF', -2, -d / 2 + 1.8, 0); who('ped', -w / 2 + 3, d / 2 - 3, Math.PI / 2, { customer: true });
      act('heal', -2, -d / 2 + 4.4, 'Treatment: full health  $100', '#57e08a', '+');
    } else if (id === 'gym') {
      const steel = M('#9aa0a8', { roughness: 0.3, metalness: 0.8 }), black = M('#1a1a1e');
      for (let i = 0; i < 3; i++) { const x = -w / 2 + 3 + i * 4; box(1.2, 0.5, 2.2, x, 0.25, -2, black, true); box(2.6, 0.08, 0.08, x, 1.3, -2.8, steel); for (const s of [-1, 1]) box(0.12, 0.6, 0.6, x + s * 1.3, 1.3, -2.8, black); }
      for (let i = 0; i < 3; i++) { box(1.2, 1.3, 2.4, w / 2 - 2, 0.65, -d / 2 + 2 + i * 3, black, true); box(1.1, 0.06, 2.2, w / 2 - 2, 1.32, -d / 2 + 2 + i * 3, M('#333')); }
      box(w - 2, 3, 0.05, 0, 1.8, -d / 2 + 0.25, M('#c9d6e6', { roughness: 0.05, metalness: 0.9 }));
      box(0.6, 0.6, 3, -w / 2 + 1, 2.8, 2, glow(I.accent, 2));
      who('ped', -w / 2 + 3, -0.8, Math.PI); who('ped', -w / 2 + 11, -0.8, Math.PI);
      act('gym', 0, 1, 'Work out  $40  (+5 max health, once a day)', '#ff2f8f', '♥');
    } else if (id === 'mall') {
      const fronts = [['#c77dff', 'THREADS'], ['#ffd36b', 'FOOD COURT'], ['#2ff3ff', 'ARCADE']];
      fronts.forEach(([c], i) => { const x = -w / 2 + 5 + i * 10; box(8, 3.6, 0.3, x, 1.8, -d / 2 + 4, M('#fbf6ee'), true); box(7, 0.6, 0.2, x, 3.3, -d / 2 + 4.2, glow(c, 1.8)); box(8, 0.2, 4, x, 3.6, -d / 2 + 2, M('#fbf6ee')); });
      const water = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.7, 20), M('#e8e0d4')); water.position.set(ox, 0.35, oz + 2); grp.add(water); g.world.colliders.addCircle(ox, oz + 2, 2.7);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.1, 20), M('#38d1d6', { roughness: 0.05, metalness: 0.3 })); pool.position.set(ox, 0.72, oz + 2); grp.add(pool);
      for (const s of [-1, 1]) box(3, 0.45, 0.8, ox - ox + s * 6, 0.25, 5, M('#a87a55'), true);
      for (let i = 0; i < 4; i++) who(i % 2 ? 'pedF' : 'ped', -8 + i * 5, 3 + (i % 2) * 3, Math.random() * 6, { customer: true });
      act('shop_threads', -w / 2 + 5, -d / 2 + 6, 'Threads boutique', '#c77dff', 'T');
      act('food', -w / 2 + 15, -d / 2 + 6, 'Food court: burger + shake  $15', '#ffd36b', '+');
      act('arcade', -w / 2 + 25, -d / 2 + 6, 'Arcade cabinet  $5', '#2ff3ff', '★');
    } else if (id === 'motel') {
      box(2.4, 0.6, 3.2, -w / 2 + 1.8, 0.3, -1, M('#e8d8c0'), true); box(2.4, 0.9, 0.3, -w / 2 + 1.8, 0.7, -2.6, M('#7a3b2e'));
      box(1.6, 1, 0.6, w / 2 - 1.4, 0.5, -d / 2 + 0.8, M('#5a3a24'), true); box(1.1, 0.8, 0.6, w / 2 - 1.4, 1.4, -d / 2 + 0.9, M('#2a2a2e')); box(0.9, 0.6, 0.05, w / 2 - 1.4, 1.42, -d / 2 + 1.22, glow('#7fd0ff', 0.9));
      box(0.5, 1.4, 0.5, -w / 2 + 3.6, 0.7, -d / 2 + 0.8, M('#c9a27a')); box(0.6, 0.4, 0.6, -w / 2 + 3.6, 1.6, -d / 2 + 0.8, glow('#ffd9a0', 1.2));
      spot.bed = { x: ox - w / 2 + 1.8, z: oz + 1.2 };
    } else if (id === 'arcade') {
      const cols = ['#ff2f8f', '#2ff3ff', '#ffd36b', '#9dff4a', '#c77dff'];
      for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) { const x = -w / 2 + 3 + i * 3, z = -d / 2 + 1.2 + r * 5; box(1.4, 2.2, 1, x, 1.1, z, M('#141018'), true); box(1.1, 0.8, 0.05, x, 1.6, z + (r ? -0.53 : 0.53), glow(cols[(i + r) % 5], 1.4)); box(1.4, 0.3, 1.02, x, 2.3, z, glow(cols[(i + r * 2) % 5], 1.2)); }
      for (let i = 0; i < 3; i++) who(i % 2 ? 'pedF' : 'ped', -w / 2 + 3 + i * 6, -d / 2 + 2.6, Math.PI);
      act('arcade', w / 2 - 3, 0, 'Play  $5  (beat the high score)', '#2ff3ff', '★');
    } else if (id === 'records') {
      for (let i = 0; i < 3; i++) { box(3, 0.9, 1.2, -3 + i * 3.4, 0.45, 0, M('#6b4a34'), true); for (let k = 0; k < 8; k++) box(0.04, 0.6, 0.6, -4.3 + i * 3.4 + k * 0.32, 1.1, 0, M(['#ff2f8f', '#2ff3ff', '#ffd36b', '#111'][k % 4])); }
      for (let i = 0; i < 4; i++) box(1.4, 1.4, 0.05, -w / 2 + 2 + i * 2.2, 2.6, -d / 2 + 0.25, M(['#ff7aa8', '#2fb6c9', '#ffd36b', '#c77dff'][i]));
      box(4, 1.1, 0.8, w / 2 - 3, 0.55, -d / 2 + 1.6, M(I.accent), true); who('ped', w / 2 - 3, -d / 2 + 0.8, 0); who('pedF', -3, 1.4, Math.PI, { customer: true });
      act('records', w / 2 - 3, -d / 2 + 3, 'Buy a mixtape  $25 (new song)', '#ffd36b', '♪');
    } else if (id === 'chapel') {
      for (let r = 0; r < 5; r++) for (const s of [-1, 1]) box(4.2, 0.9, 0.6, s * 3.2, 0.45, -2 + r * 2.2, M('#7a5a3a'), true);
      box(4, 1.1, 1.4, 0, 0.55, -d / 2 + 2, M('#fbf3e0'), true); box(0.2, 2, 0.2, 0, 2.2, -d / 2 + 1.2, M('#d4af37', { metalness: 0.8, roughness: 0.3 })); box(1.2, 0.2, 0.2, 0, 2.7, -d / 2 + 1.2, M('#d4af37', { metalness: 0.8, roughness: 0.3 }));
      ['#ff2f8f', '#2ff3ff', '#ffd36b', '#9dff4a'].forEach((c, i) => { for (const s of [-1, 1]) box(0.05, 2.4, 1.2, s * (w / 2 - 0.25), 2.4, -6 + i * 4, glow(c, 1.1)); });
      who('pedF', -3.2, 0.2, Math.PI); who('ped', 3.2, 2.4, Math.PI);
      act('pray', 0, -d / 2 + 3.6, 'Light a candle (heal, once a day)', '#ffd36b', '✝');
    } else if (id === 'hotel') {
      const marble = M('#fbf8f2', { roughness: 0.2 }), brass = M('#c9a227', { roughness: 0.3, metalness: 0.8 });
      box(8, 1.2, 1, 0, 0.6, -d / 2 + 3, marble, true); box(8, 0.06, 1.1, 0, 1.22, -d / 2 + 3, brass);
      for (const s of [-1, 1]) { box(3, 0.6, 1.2, s * 6, 0.3, 2, M('#ff7aa8'), true); box(0.7, 0.9, 0.7, s * (w / 2 - 1.5), 0.45, d / 2 - 3, M('#c9a27a'), true); }
      for (const s of [-1, 1]) box(1.6, 3, 0.1, s * 2, 1.5, -d / 2 + 0.25, brass);
      box(w - 4, 0.15, 0.15, 0, 3.9, -d / 2 + 0.4, glow('#ff2f8f', 2));
      const clerk = who('pedF', 0, -d / 2 + 1.8, 0); spot.clerk = null; void clerk; who('ped', -6, 3.4, Math.PI, { customer: true }); who('pedF', 6, 3.4, Math.PI, { customer: true });
      spot.bar = { x: ox + w / 2 - 3, z: oz - 2 }; box(1.2, 1.1, 4, w / 2 - 1.6, 0.55, -2, M('#3a1d52'), true);
      act('suite', 0, -d / 2 + 4.4, 'Rent a suite  $150 (sleep + save)', '#c77dff', 'Z');
    }
  }
  // Things to do in the newer rooms (E on their markers).
  act(k) {
    const g = this.g, P = g.player, F = g.progress.flags, day = F._day || 0, pay = (n) => { if (g.progress.cash < n) { g.hud.toast(`You need $${n}`, 1.4); return false; } g.addCash(-n); return true; };
    if (k === 'heal') { if (P.health >= P.maxHealth) return g.hud.toast('The nurse says you look fine', 1.6); if (pay(100)) { P.health = P.maxHealth; g.sfx.chime(880, 0, 0.05, 0.5); g.hud.toast('Patched up. Full health', 1.8); } }
    else if (k === 'gym') { if (F.gymDay === day) return g.hud.toast('Muscles need rest. Come back tomorrow', 1.8); if (P.maxHealth >= 160) return g.hud.toast("You're in peak shape (160 max health)", 1.8); if (pay(40)) { F.gymDay = day; P.maxHealth += 5; P.health = Math.min(P.maxHealth, P.health + 20); g._fade?.(); g.hud.toast(`Workout done. Max health ${P.maxHealth}`, 2); g.save(); } }
    else if (k === 'food') { if (pay(15)) { P.health = Math.min(P.maxHealth, P.health + 35); g.hud.toast('Burger and a strawberry shake. +35 health', 1.6); } }
    else if (k === 'arcade') { if (!pay(5)) return; const r = Math.random(); const win = r < 0.08 ? 250 : r < 0.35 ? 20 + Math.floor(Math.random() * 40) : 0; F.arcadeBest = Math.max(F.arcadeBest || 0, Math.floor(Math.random() * 90000) + (win ? 40000 : 0)); if (win) g.addCash(win); g.sfx.chime(win ? 1320 : 440, 0, 0.05, 0.3); g.hud.toast(win >= 250 ? `NEW HIGH SCORE! Prize: $${win}` : win ? `Nice run. Tickets cashed: $${win}` : `Game over. Score ${Math.floor(Math.random() * 30000).toLocaleString()}`, 2); if (win >= 250) g.addRep(1); }
    else if (k === 'records') { if (pay(25)) { g.radio.next?.(); g.addRep(1); g.hud.toast('Fresh mixtape. The radio skips to something new', 1.8); } }
    else if (k === 'pray') { if (F.prayDay === day) return g.hud.toast('A quiet moment. You already lit a candle today', 1.8); F.prayDay = day; P.health = Math.min(P.maxHealth, P.health + 40); g.hud.toast('You light a candle. +40 health', 1.8); }
    else if (k === 'suite') { if (pay(150)) g._sleep(); }
  }

  // Door markers on the street (club door only once you own the club).
  placeDoors() {
    const g = this.g;
    for (const id in INTERIORS) {
      const I = INTERIORS[id]; let door = I.door;
      if (id === 'club') { if (!g.progress.fronts.has('club') && g.mode !== 'free') continue; const p = g.world.landmarks.PRISMA || LOC.club; door = { x: p.x, z: p.z }; I.out = { x: p.x, z: p.z + 2 }; }
      if (id === 'safehouse' && g.mode === 'story' && !g.progress.done.has('prologue')) continue;
      g.items.marker('door_' + id, door.x, door.z, '#ffffff', I.name, { icon: id === 'safehouse' ? 'H' : '⌂', r: 1.3 });
    }
  }
  enter(id) {
    const g = this.g, r = this.rooms[id]; if (!r || this.current) return;
    if (g.wanted.stars > 0) { g.hud.toast('Lose the cops before going inside', 2); return; }
    this._fade(() => {
      this.current = r; r.grp.visible = true; document.body.classList.add('inside');
      g.player.teleport(r.spot.spawn.x, r.spot.spawn.z, Math.PI); g.rig.snap = true; g.rig.yaw = Math.PI;
      this.light.color.set(r.I.light); this.light.intensity = r.I.lightI || (r.I.club ? 16 : 10); this.light.position.set(r.ox, 3.6, r.oz);
      g.items.marker('in_exit', r.spot.exit.x, r.spot.exit.z, '#ffffff', 'Exit', { icon: '⇦', r: 1.2 });
      if (r.spot.bed) g.items.marker('in_bed', r.spot.bed.x, r.spot.bed.z, '#c77dff', 'Sleep (save + heal)', { icon: 'Z', r: 1.1 });
      if (r.spot.wardrobe) g.items.marker('in_wardrobe', r.spot.wardrobe.x, r.spot.wardrobe.z, '#ffd36b', 'Wardrobe', { icon: 'W', r: 1.1 });
      if (r.spot.stash) g.items.marker('in_stash', r.spot.stash.x, r.spot.stash.z, '#57e08a', 'Inventory', { icon: 'I', r: 1.1 });
      if (r.spot.counter) g.items.marker('in_shop_' + id, r.spot.counter.x, r.spot.counter.z, r.I.accent, r.I.name, { icon: '$', r: 1.2 });
      if (id === 'bank' && !g.npcs.list.some(n => n.bankGuard)) for (const [gx, gz] of [[r.ox - r.I.size[0] / 2 + 2, r.oz + 4], [r.ox + r.I.size[0] / 2 - 2, r.oz + 4]]) { const n = g.npcs.spawnCop(gx, gz, false); n.guard = true; n.bankGuard = true; n.facing = Math.PI; }
      this.robT = 0; this._emptyMsg = false; r.robbedNow = false; if (r.spot.clerk) r.spot.clerk.handsUp = false; if (this.vaultDoor) this.vaultDoor.rotation.y = 0;
      if (ROB[id]) g.hint('rob', 'PAGER: Short on cash? Aim a gun at a clerk to empty the till. It trips a silent alarm, so be ready to run.');
      for (const a of r.spot.acts || []) g.items.marker(a.id, a.x, a.z, a.color, a.label, { icon: a.icon, r: 1.15 });
      if (r.spot.bar) g.items.marker('in_bar', r.spot.bar.x, r.spot.bar.z, '#ff2f8f', 'Bar', { icon: '$', r: 1.2 });
      g.hud.district(r.I.name);
      if (r.I.club) g.radio.setInCar(true);
    });
  }
  exit() {
    const g = this.g, r = this.current; if (!r) return;
    this._fade(() => {
      for (const m of g.items.markers.slice()) if (m.id.startsWith('in_')) g.items.removeMarker(m.id);
      r.grp.visible = false; this.light.intensity = 0; this.current = null; document.body.classList.remove('inside');
      const o = r.I.out; g.player.teleport(o.x, o.z, Math.PI / 2); g.rig.snap = true;
      if (r.I.club) g.radio.setInCar(false);
    });
  }
  _fade(fn) { document.body.classList.add('fade'); setTimeout(() => { fn(); setTimeout(() => document.body.classList.remove('fade'), 250); }, 450); }
  // Hold-ups: keep a gun on the clerk until the till (or the vault) is open.
  _rob(dt) {
    const g = this.g, r = this.current; this.robPrompt = '';
    if (!r || !r.spot.clerk) return;
    const c = r.spot.clerk, P = g.player, R = ROB[r.id];
    const dx = c.pos.x - P.pos.x, dz = c.pos.z - P.pos.z, d = Math.hypot(dx, dz);
    const aimed = P.aiming && d < 12 && Math.abs(angDiff(Math.atan2(dx, dz), g.rig.yaw)) < 0.3;
    if (!R) { if (aimed && !this._emptyMsg) { this._emptyMsg = true; g.hud.toast('The owner rests a hand on the shotgun under the counter. Bad idea.', 2.6); g.voice.say('thug', 'Wrong store, amigo.', 'bark'); } return; }
    if (r.robbedNow) { c.handsUp = true; return; }
    if (!aimed) { this.robT = Math.max(0, this.robT - dt * 0.6); c.handsUp = this.robT > 0; return; }
    const F = g.progress.flags, day = F._day || 0, last = (F._robbed || {})[r.id];
    if (last !== undefined && day - last < R.cool) { if (!this._emptyMsg) { this._emptyMsg = true; g.hud.toast('The till is still empty from last time. Give it a few days.', 2.4); } return; }
    if (this.robT === 0) g.voice.say('pedF', R.lines[Math.floor(Math.random() * R.lines.length)], 'bark');
    c.handsUp = true; this.robT += dt;
    this.robPrompt = (r.id === 'bank' ? 'Teller opening the vault' : 'Emptying the register') + '  ' + Math.min(100, Math.round(this.robT / R.time * 100)) + '%  (keep aiming)';
    if (this.robT >= R.time) {
      F._robbed = { ...(F._robbed || {}), [r.id]: day }; r.robbedNow = true; this.robT = 0;
      if (r.id === 'bank') {
        g.items.marker('in_vault', r.spot.vault.x, r.spot.vault.z, '#57e08a', 'Grab the vault cash', { icon: '$', r: 1.3 });
        if (this.vaultDoor) this.vaultDoor.rotation.y = -1.2;
        g.wanted.reportCrime('bankRobbery', P.pos); g.hud.toast('The vault is open. Grab the cash! Guards are drawing on you', 3);
      } else {
        const cash = Math.round(R.cash[0] + Math.random() * (R.cash[1] - R.cash[0])); g.addCash(cash); g.addRep(1);
        g.wanted.reportCrime('robbery', P.pos); g.hud.toast('Grabbed $' + cash + '. Silent alarm tripped, get out!', 3);
      }
      g.emit('robbery', r.id);
    }
  }
  lootVault() {
    const g = this.g, R = ROB.bank, cash = Math.round(R.cash[0] + Math.random() * (R.cash[1] - R.cash[0]));
    g.items.removeMarker('in_vault'); g.addCash(cash); g.addRep(4); g.hud.toast('$' + cash.toLocaleString() + ' in the bag. Now lose the cops!', 3);
    g.progress.flags.bankJobs = (g.progress.flags.bankJobs || 0) + 1;
  }
  update(dt) {
    const t = performance.now() / 1000;
    this._rob(dt);
    if (this.current) { const hu = !!this.current.spot.clerk?.handsUp; for (const n of this.peds) if (n.customer && n.interior === this.current.id) n.handsUp = hu; }
    if (this.current && this.g.wanted.stars > 0) { this.g.wanted.cooldown = 0; const o = this.current.I.out; if (o) this.g.wanted.lastKnown.set(o.x, 0, o.z); } // can't wait out the cops indoors
    for (const n of this.peds) { n.rig.root.visible = !!this.current && this.current.id === n.interior; if (n.dancer) { n.talking = true; n.facing += Math.sin(t * 2 + n.phase) * dt; n.pos.y = Math.abs(Math.sin(t * 4.2 + n.phase)) * 0.12; } }
    if (this.danceFloor && this.current?.id === 'club') { this.danceFloor.material.color.setHSL((t * 0.15) % 1, 0.6, 0.6); this.light.color.setHSL((t * 0.1) % 1, 0.8, 0.6); }
  }
}
