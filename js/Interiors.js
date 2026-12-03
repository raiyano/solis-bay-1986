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
    grp.visible = false; g.scene.add(grp);
    return { id, I, grp, ox, oz, spot };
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
