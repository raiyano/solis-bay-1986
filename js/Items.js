// =============================================================================
// Items.js — pickups, shops, businesses (fronts) and named locations.
//
//   • Pickups: medkits, armour (light vest / kevlar / tactical plate), ammo,
//     cash, weapons, pipe bombs, adrenaline (slow motion) and 12 hidden
//     cassette tapes. World pickups respawn; enemy drops expire.
//   • Shops (walk in, press E): Armería Ocho (guns), Bodega Reyes (health and
//     armour), Benny's Garage (drive in: repair, respray to lose 1-3 stars,
//     nitro, armour plating, engine tune).
//   • Fronts: buy businesses for an hourly income (in game time) — the
//     design doc's empire loop in miniature.
// Unlocks come from story progress: game.progress.unlocked (a Set).
// =============================================================================
import * as THREE from 'three';
import { WEAPONS } from './WeaponSystem.js';

// Named places (sidewalk spots). Story missions and shops refer to these.
export const LOC = {
  bodega:   { x: -149.5, z: -40, name: 'Bodega Reyes' },
  gunshop:  { x: -170.5, z: 40, name: 'Armería Ocho' },
  garage:   { x: -76, z: 120, name: "Benny's Garage", drive: true },
  bennyPed: { x: -90.5, z: 116 },
  hospital: { x: -69.5, z: 40, name: 'Solis General' },
  police:   { x: -68.5, z: -40, name: 'SBPD Precinct' },
  docks:    { x: -200, z: -170.5, name: 'Port Solano' },
  union:    { x: -149.5, z: -200, name: 'Harbor Union' },
  lab:      { x: -170.5, z: -40, name: 'Okeelanta lab' },
  villa:    { x: -200, z: 170.5, name: 'Ocampo estate' },
  marina:   { x: 262, z: 226, name: 'Sunset Marina' },
  taxi:     { x: 89.5, z: -120, name: 'Coral Taxi Co.' },
  records:  { x: -10.5, z: 120, name: 'Palmwave Records' },
  arcade:   { x: 229.5, z: -110, name: 'Starlight Arcade' },
  club:     { x: 40, z: 10.5, name: 'Club Prisma' },
  threads:  { x: 229.5, z: 20, name: 'Threads on Ocean' },
  dealer:   { x: 89.5, z: 40, name: 'Coastline Motors' },
  airport:  { x: -500, z: 205, name: 'Solis Bay International' },
  bank:     { x: 10.5, z: -40, name: 'First Coral Bank' },
  diner:    { x: 170.5, z: -40, name: "Rosie's Diner" },
};

export const FRONTS = {
  arcade:  { name: 'Starlight Arcade', price: 1000,  income: 120, loc: 'arcade', unlock: 'insertcoin', blurb: 'Coin-op cabinets that count dirty money clean.' },
  taxi:    { name: 'Coral Taxi Co.',   price: 4000,  income: 200, loc: 'taxi', unlock: 'insertcoin', blurb: 'A fleet of yellow sedans and ears all over town.' },
  records: { name: 'Palmwave Records', price: 6000,  income: 260, loc: 'records', unlock: 'velvet', blurb: 'Sign the hits, wash the cash.' },
  marina:  { name: 'Sunset Marina',    price: 8000,  income: 380, loc: 'marina', unlock: 'harbor', blurb: 'Slips, fuel and no questions.' },
  club:    { name: 'Club Prisma',      price: 12000, income: 600, loc: 'club', unlock: 'velvet', blurb: "Dex Calder's old flagship. Your rules now." },
};

// Clothing: each outfit is a set of colours for Characters.buildHuman().
export const OUTFITS_SHOP = {
  suit:     { name: 'White linen suit', price: 0, o: { jacket: '#f4f1e8', shirt: '#ff8fb5', pants: '#f4f1e8', shoes: '#e6d6be', shades: true, rolled: true } },
  pastel:   { name: 'Pastel tee + chinos', price: 300, o: { jacket: '#9fe3d6', shirt: '#9fe3d6', pants: '#efe6d2', shoes: '#ffffff', shades: true } },
  leather:  { name: 'Black leather jacket', price: 900, o: { jacket: '#151518', shirt: '#c0262d', pants: '#22232b', shoes: '#111', shades: true } },
  track:    { name: 'Neon tracksuit', price: 500, o: { jacket: '#7b2ff7', shirt: '#2ff3ff', pants: '#7b2ff7', shoes: '#ffffff', cap: '#2ff3ff' } },
  hawaii:   { name: 'Hawaiian shirt', price: 400, o: { jacket: '#ff7a3c', shirt: '#ffd36b', pants: '#f4efe6', shoes: '#c69c6d', shades: true, rolled: true } },
  tux:      { name: 'Midnight tuxedo', price: 2500, need: 'velvet', o: { jacket: '#0e0e14', shirt: '#ffffff', pants: '#0e0e14', shoes: '#0e0e14', chain: true } },
  fatigues: { name: 'Army surplus fatigues', price: 1200, need: 'swamp', o: { jacket: '#5b6b3c', shirt: '#4a5631', pants: '#5b6b3c', shoes: '#2b2418', vest: true } },
};
export const OUTFIT_IDS = () => Object.keys(OUTFITS_SHOP);
// Cars for sale. Delivered to the lot outside Coastline Motors (planes to the airport).
export const CAR_LIST = () => ({
  moto:   { name: 'Vortex 750', type: 'sport bike', kind: 'moto', color: '#ff2f8f', stripe: '#ffffff', price: 2500 },
  cabrio: { name: 'Riviera convertible', type: 'convertible', kind: 'cabrio', color: '#ff7eb6', stripe: null, price: 6000 },
  pickup: { name: 'Gator pickup', type: 'pickup truck', kind: 'pickup', color: '#d6a35a', price: 3500 },
  van:    { name: 'Surfline van', type: 'van', kind: 'van', color: '#9fe3d6', price: 3000 },
  muscle: { name: 'Barracuda 440', type: 'muscle car', kind: 'muscle', color: '#c0262d', stripe: '#111', price: 8000 },
  sports: { name: 'Zenith GT', type: 'sports car', kind: 'sports', color: '#f7f5ef', stripe: '#ff4f9a', price: 14000, need: 'wheels' },
  vice:   { name: 'Nightshade V12', type: 'supercar', kind: 'vice', color: '#1c1c22', stripe: '#ff2f8f', price: 30000, need: 'velvet' },
  boat:   { name: 'Riptide 38', type: 'speedboat, at Sunset Marina', kind: 'boat', color: '#f7f5ef', stripe: '#ff2f8f', price: 12000 },
  heli:   { name: 'Kestrel H-2', type: 'helicopter, on the beach pad', kind: 'heli', color: '#1c1c22', stripe: '#ff2f8f', price: 38000, need: 'spark' },
  plane:  { name: 'Skylark 172', type: 'plane, at the airport', kind: 'plane', color: '#f4f1ea', stripe: '#2fb6c9', price: 45000, need: 'harbor' },
});

export const SHOPS = {
  gunshop: { title: 'Armería Ocho', speaker: null, items: [
    { id: 'ammo_pistol', label: '.38 rounds ×24', price: 60, need: null, buy: g => g.weapons.give('pistol', 24) },
    { id: 'smg', label: 'Mac-10 SMG', price: 1500, need: 'insertcoin', owned: g => !!g.weapons.inv.smg, buy: g => g.weapons.give('smg', 90) },
    { id: 'ammo_smg', label: 'SMG mag ×60', price: 140, need: 'insertcoin', req: g => !!g.weapons.inv.smg, buy: g => g.weapons.give('smg', 60) },
    { id: 'shotgun', label: 'Pump 12 shotgun', price: 2500, need: 'velvet', owned: g => !!g.weapons.inv.shotgun, buy: g => g.weapons.give('shotgun', 18) },
    { id: 'ammo_shotgun', label: 'Shells ×12', price: 160, need: 'velvet', req: g => !!g.weapons.inv.shotgun, buy: g => g.weapons.give('shotgun', 12) },
    { id: 'rifle', label: 'Carbine rifle', price: 6000, need: 'harbor', owned: g => !!g.weapons.inv.rifle, buy: g => g.weapons.give('rifle', 90) },
    { id: 'ammo_rifle', label: 'Rifle mag ×60', price: 220, need: 'harbor', req: g => !!g.weapons.inv.rifle, buy: g => g.weapons.give('rifle', 60) },
    { id: 'grenade', label: 'Pipe bombs ×3', price: 450, need: 'spark', buy: g => { g.weapons.grenades += 3; } },
  ] },
  bodega: { title: 'Bodega Reyes', items: [
    { id: 'medkit', label: 'Medkit, goes to inventory (H to use)', price: 100, buy: g => { g.inv.medkit++; } },
    { id: 'snack', label: 'Cuban sandwich (+25 health now)', price: 15, buy: g => { g.player.health = Math.min(g.player.maxHealth, g.player.health + 25); } },
    { id: 'vest', label: 'Light vest (+50 armour), to inventory', price: 250, buy: g => { g.inv.vest++; } },
    { id: 'kevlar', label: 'Kevlar (+100 armour), to inventory', price: 700, need: 'velvet', buy: g => { g.inv.kevlar++; } },
    { id: 'plate', label: 'Tactical plate (+150, 25% less damage), to inventory', price: 1600, need: 'swamp', buy: g => { g.inv.plate++; } },
    { id: 'adrenaline', label: 'Adrenaline shot (slow motion, press X)', price: 300, buy: g => { g.player.adrenaline++; } },
    { id: 'maxhp', label: 'Fitness coach (+25 max health)', price: 2000, need: 'harbor', owned: g => g.player.maxHealth >= 150, buy: g => { g.player.maxHealth = Math.min(150, g.player.maxHealth + 25); g.player.health = g.player.maxHealth; } },
  ] },
  diner: { title: "Rosie's Diner", items: [
    { id: 'coffee', label: 'Coffee and pie (+20 health)', price: 12, buy: g => { g.player.health = Math.min(g.player.maxHealth, g.player.health + 20); } },
    { id: 'platter', label: 'Fisherman\'s platter (full health)', price: 45, buy: g => { g.player.health = g.player.maxHealth; } },
    { id: 'shake', label: 'Neon milkshake (full health + adrenaline shot)', price: 260, buy: g => { g.player.health = g.player.maxHealth; g.player.adrenaline++; } },
    { id: 'togo', label: 'Lunch to go (medkit to inventory)', price: 90, buy: g => { g.inv.medkit++; } },
  ] },
  threads: { title: 'Threads on Ocean', items: OUTFIT_IDS().map(id => ({ id, label: `${OUTFITS_SHOP[id].name} outfit`, price: OUTFITS_SHOP[id].price, need: OUTFITS_SHOP[id].need, owned: g => g.inv.outfits.includes(id), buy: g => { g.inv.outfits.push(id); g.setOutfit(id); } })) },
  dealer: { title: 'Coastline Motors', items: Object.entries(CAR_LIST()).map(([id, c]) => ({ id, label: `${c.name} (${c.type})`, price: c.price, need: c.need, buy: g => g.buyCar(id) })) },
  garage: { title: "Benny's Garage", vehicle: true, items: [
    { id: 'repair', label: 'Repair and clean', price: 150, buy: (g, v) => { v.health = v.maxHealth || 100; v.disabled = false; v.model.paint.color.set(v.baseColor || '#ffffff'); } },
    { id: 'respray', label: 'Respray (drops up to 3 stars)', price: 400, buy: (g, v) => { const c = ['#f7f5ef', '#ff7eb6', '#2fb6c9', '#ffd36b', '#c0262d', '#1c1c22', '#9fe3d6'][Math.floor(Math.random() * 7)]; v.baseColor = c; v.model.paint.color.set(c); if (g.wanted.stars <= 3) g.wanted.clear(false); } },
    { id: 'nitro', label: 'Bigger nitrous tank', price: 1200, owned: (g, v) => v.upg?.nitro, buy: (g, v) => { v.upg = { ...v.upg, nitro: 1 }; v.T.nitroDrain *= 0.55; v.T.nitroAccel *= 1.25; } },
    { id: 'tune', label: 'Engine tune (+15% speed)', price: 1500, owned: (g, v) => v.upg?.tune, buy: (g, v) => { v.upg = { ...v.upg, tune: 1 }; v.T.accel *= 1.18; v.T.maxSpeed *= 1.15; } },
    { id: 'plating', label: 'Armour plating (double toughness)', price: 2000, owned: (g, v) => v.upg?.plate, buy: (g, v) => { v.upg = { ...v.upg, plate: 1 }; v.maxHealth = 200; v.health = 200; v.mass *= 1.2; } },
  ] },
};

// Pickup visuals ------------------------------------------------------------------
const ICONS = {
  health: ['#ff4d6d', '+'], armor: ['#4da3ff', 'A'], ammo: ['#ffd36b', '≡'], cash: ['#57e08a', '$'], weapon: ['#ff9a3c', '◆'],
  grenade: ['#9ccf5a', 'B'], adrenaline: ['#ff5cf0', 'X'], tape: ['#ff2f8f', '▶'],
};
const texCache = {};
function iconTex(kind) {
  if (texCache[kind]) return texCache[kind];
  const [col, glyph] = ICONS[kind], c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 18; g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); g.fill();
  g.shadowBlur = 0; g.fillStyle = '#fff'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(glyph, 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return (texCache[kind] = t);
}
const pillarGeo = new THREE.CylinderGeometry(0.5, 0.5, 6, 16, 1, true); pillarGeo.translate(0, 3, 0);
function pillarMat(col) { return new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(1.4), transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }); }

export const TAPES = [[251, -250], [275, 160], [-268, 250], [-235, -260], [30, -30], [-120, 255], [150, -250], [-40, 205], [205, 90], [-255, -100], [110, 60], [-200, 120]];

export class ItemManager {
  constructor(game) {
    this.g = game; this.scene = game.scene; this.items = []; this.markers = [];
    const WP = [ // permanent world pickups (respawn)
      ['health', -66, 44], ['health', 228, 10], ['health', -150, -150], ['health', 60, 75],
      ['armor_light', -66, -36], ['armor_light', 150, 150], ['armor_light', -230, -170], ['armor_heavy', 100, -230],
      ['grenade', -185, -150], ['adrenaline', 30, 32], ['weapon_smg', 165, -100], ['weapon_shotgun', -250, 60], ['ammo', 255, -60], ['ammo', -100, -100],
    ];
    for (const [k, x, z] of WP) this.spawn(k, x, z, { respawn: 90 });
  }
  placeTapes(collected) { TAPES.forEach(([x, z], i) => { if (!collected.has(i)) this.spawn('tape', x, z, { tape: i }); }); }
  kindOf(type) { return type.startsWith('armor') ? 'armor' : type.startsWith('weapon') ? 'weapon' : type; }
  spawn(type, x, z, o = {}) {
    const kind = this.kindOf(type), col = ICONS[kind][0];
    const grp = new THREE.Group(), y = this.g.world.groundHeight(x, z);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTex(kind), depthWrite: false, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) })); spr.scale.setScalar(type === 'cash' && o.drop ? 0.6 : 0.85); spr.position.y = 0.9; grp.add(spr);
    if (!o.drop) grp.add(new THREE.Mesh(pillarGeo, pillarMat(col)));
    grp.position.set(x, y, z); this.scene.add(grp);
    const it = { type, kind, x, z, grp, spr, o, active: true, t: Math.random() * 6, life: o.drop ? 40 : Infinity };
    this.items.push(it); return it;
  }
  drop(type, x, z, o = {}) { return this.spawn(type, x, z, { ...o, drop: true }); }

  // Ring markers for shops, fronts and missions
  marker(id, x, z, color, label, o = {}) {
    let m = this.markers.find(k => k.id === id); if (m) return m;
    const grp = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(o.r ? o.r - 0.3 : 1.2, o.r || 1.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false }));
    ring.position.y = 0.06; grp.add(ring); const p = new THREE.Mesh(pillarGeo, pillarMat(color)); p.scale.set((o.r || 1.5) / 0.5 * 0.9, 1.2, (o.r || 1.5) / 0.5 * 0.9); grp.add(p);
    grp.position.set(x, this.g.world.groundHeight(x, z), z); this.scene.add(grp);
    m = { id, x, z, r: o.r || 1.6, grp, ring, color, label, o }; this.markers.push(m); return m;
  }
  removeMarker(id) { const m = this.markers.find(k => k.id === id); if (m) { this.scene.remove(m.grp); this.markers.splice(this.markers.indexOf(m), 1); } }
  markerAt(pos, inVehicle) { return this.markers.find(m => Math.hypot(pos.x - m.x, pos.z - m.z) < m.r + (inVehicle ? 1.5 : 0.4) && (!!m.o.drive === !!inVehicle || m.o.any)); }

  update(dt, P, inVehicle) {
    const g = this.g, cam = g.camera?.position;
    // marker beams fade out when the camera is inside or right next to them (no full-screen haze)
    if (cam) for (const m of this.markers) { const p = m.grp.children[1]; if (!p?.material) continue; const d = Math.hypot(cam.x - m.x, cam.z - m.z) - (m.o.r || 1.5) * 1.8; p.material.opacity = 0.18 * Math.max(0, Math.min(1, d / 4)); p.visible = p.material.opacity > 0.01; }
    for (const it of this.items.slice()) {
      it.t += dt; it.life -= dt;
      if (!it.active) { it.o.respawnT -= dt; if (it.o.respawnT <= 0) { it.active = true; it.grp.visible = true; } continue; }
      if (it.life <= 0) { this.scene.remove(it.grp); this.items.splice(this.items.indexOf(it), 1); continue; }
      it.spr.position.y = 0.9 + Math.sin(it.t * 2.5) * 0.15;
      const d = Math.hypot(P.x - it.x, P.z - it.z);
      if (d < (inVehicle ? 2.2 : 1.2) && this.collect(it)) {
        if (it.o.respawn) { it.active = false; it.grp.visible = false; it.o.respawnT = it.o.respawn; }
        else { this.scene.remove(it.grp); this.items.splice(this.items.indexOf(it), 1); }
      }
    }
    for (const m of this.markers) { m.ring.rotation.y += dt; m.ring.material.opacity = 0.6 + Math.sin(performance.now() / 300) * 0.25; }
  }

  // Returns true if the item was used up.
  collect(it) {
    const g = this.g, p = g.player, t = it.type;
    switch (t) {
      case 'health': if (p.health >= p.maxHealth) { g.inv.medkit++; g.hud.toast('Medkit added to inventory (H)', 1.2); break; } p.health = Math.min(p.maxHealth, p.health + 60); g.hud.toast('+60 health', 1); break;
      case 'armor_light': if (p.armor >= 150) { g.inv.vest++; g.hud.toast('Light vest added to inventory', 1.2); break; } p.addArmor(50, 'Light vest'); g.hud.toast('Light vest +50 armour', 1.2); break;
      case 'armor_heavy': if (p.armor >= 150) { g.inv.kevlar++; g.hud.toast('Kevlar added to inventory', 1.2); break; } p.addArmor(100, 'Kevlar'); g.hud.toast('Kevlar +100 armour', 1.2); break;
      case 'ammo': { const w = it.o.weapon && g.weapons.inv[it.o.weapon] ? it.o.weapon : g.weapons.current; g.weapons.give(w, Math.ceil(WEAPONS[w].mag * 1.5)); g.hud.toast(`${WEAPONS[w].name} ammo`, 1); break; }
      case 'cash': g.addCash(it.o.amount || 100, true); break;
      case 'grenade': g.weapons.grenades += 2; g.hud.toast('Pipe bombs ×2  (G to throw)', 1.6); break;
      case 'adrenaline': p.adrenaline++; g.hud.toast('Adrenaline  (X for slow motion)', 1.6); break;
      case 'tape': g.progress.tapes.add(it.o.tape); g.addCash(250); g.hud.toast(`Cassette ${g.progress.tapes.size}/12 found`, 2); if (g.progress.tapes.size === 12) { g.addCash(5000); g.hud.toast('All 12 cassettes! +$5,000', 3); } g.save(); break;
      default:
        if (t.startsWith('weapon_')) { const w = t.slice(7), n = g.weapons.give(w, WEAPONS[w].mag * 2); g.hud.toast(n ? `Picked up ${WEAPONS[w].name}` : `${WEAPONS[w].name} ammo`, 1.5); }
    }
    g.sfx.pickup(it.kind); return true;
  }
}
