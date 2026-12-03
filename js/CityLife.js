// =============================================================================
// CityLife.js — things that make Solis Bay feel lived in.
//
//   • Street events pop up near you every couple of minutes (shown on the map
//     with a blue "?"): a mugging, a gang stash, a broken-down driver, an
//     armoured cash van. Each one is optional and pays off differently.
//   • Seagull flocks wheel over the beach and the rooftops.
//   • Food carts on the promenade and downtown sell quick health.
//   • Fireworks over the bay every night from midnight until 00:45.
// =============================================================================
import * as THREE from 'three';
import { OUTFITS } from './Characters.js';
import { LINES } from './Voice.js';

const CARTS = [
  { x: 252.5, z: -100, name: 'Coco Loco ice cream', item: 'Ice cream (+20 health)', price: 6, hp: 20, col: '#ff8fb8' },
  { x: 252.5, z: 60, name: 'Ocean Dogs', item: 'Chili dog (+30 health)', price: 9, hp: 30, col: '#ffd36b' },
  { x: 252.5, z: 190, name: 'Pura Vida juice', item: 'Fresh juice (+25 health)', price: 7, hp: 25, col: '#9dff4a' },
  { x: -10.5, z: 52, name: 'Downtown pretzels', item: 'Pretzel and coffee (+25 health)', price: 7, hp: 25, col: '#ffb02e' },
];

export class CityLife {
  constructor(game) {
    this.g = game; this.event = null; this.eventT = 50 + Math.random() * 40; this.t = 0; this.fwT = 0; this.stats = { events: 0 };
    this._buildBirds(); this._buildCarts();
  }

  // ---------------------------------------------------------------- seagulls
  _buildBirds() {
    const N = 42, wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, 0, 0, -0.18, 0.75, 0.02, -0.05], 3)); wing.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: '#f4f1ea', side: THREE.DoubleSide, roughness: 0.8 });
    this.wingL = new THREE.InstancedMesh(wing, mat, N); this.wingR = new THREE.InstancedMesh(wing, mat, N);
    for (const m of [this.wingL, this.wingR]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.g.scene.add(m); }
    const centers = [[300, -120, 22], [300, 120, 26], [40, 0, 70], [-120, -170, 40]];
    this.birds = [];
    for (let i = 0; i < N; i++) { const c = centers[i % centers.length]; this.birds.push({ cx: c[0], cz: c[1], y: c[2] + Math.random() * 10, r: 18 + Math.random() * 26, a: Math.random() * 6.28, s: (0.25 + Math.random() * 0.2) * (i % 2 ? 1 : -1), ph: Math.random() * 6 }); }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._sc = new THREE.Vector3(1.4, 1.4, 1.4);
  }
  _updateBirds(dt) {
    const m = this._m, q = this._q, e = this._e, p = this._p;
    this.birds.forEach((b, i) => {
      b.a += b.s * dt; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, y = b.y + Math.sin(b.a * 3 + b.ph) * 1.5;
      const head = Math.atan2(-Math.sin(b.a) * Math.sign(b.s), Math.cos(b.a) * Math.sign(b.s)), flap = Math.sin(this.t * 9 + b.ph) * 0.6;
      p.set(x, y, z);
      e.set(0, head, flap); q.setFromEuler(e); m.compose(p, q, this._sc); this.wingR.setMatrixAt(i, m);
      e.set(0, head + Math.PI, flap); q.setFromEuler(e); m.compose(p, q, this._sc); this.wingL.setMatrixAt(i, m);
    });
    this.wingL.instanceMatrix.needsUpdate = this.wingR.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------- food carts
  _buildCarts() {
    const g = this.g;
    CARTS.forEach((c, i) => {
      const grp = new THREE.Group(), M = (col, o = {}) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, ...o });
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 0.9), M('#f7f5ef')); box.position.y = 0.75; grp.add(box);
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.2, 0.92), M(c.col)); band.position.y = 1.0; grp.add(band);
      for (const sx of [-0.6, 0.6]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12).rotateX(Math.PI / 2), M('#222')); w.position.set(sx, 0.22, 0.46); grp.add(w); }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), M('#ddd')); pole.position.set(0, 1.9, 0); grp.add(pole);
      const umb = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.5, 10, 1, true), M(c.col, { side: THREE.DoubleSide })); umb.position.set(0, 2.75, 0); grp.add(umb);
      grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
      grp.position.set(c.x, g.world.groundHeight(c.x, c.z), c.z); g.scene.add(grp);
      g.world.colliders.addBox(c.x - 0.8, c.z - 0.45, c.x + 0.8, c.z + 0.45);
      const v = g.npcs.spawnContact(i % 2 ? 'pedF' : 'ped', OUTFITS.ped(), c.x, c.z - 1.0, 0); v.vendor = true;
      g.items.marker('cart_' + i, c.x, c.z + 1.4, c.col, c.name, { icon: '$', r: 1.2 });
    });
  }
  buyCart(i) {
    const g = this.g, c = CARTS[i]; if (!c) return;
    if (g.progress.cash < c.price) return g.hud.toast(`$${c.price} for that`, 1.4);
    if (g.player.health >= g.player.maxHealth) return g.hud.toast('You\'re not hungry', 1.2);
    g.addCash(-c.price); g.player.health = Math.min(g.player.maxHealth, g.player.health + c.hp); g.hud.toast(c.item, 1.6);
    g.voice.bark(i % 2 ? 'pedF' : 'ped', ['Enjoy, papi!', 'Best on the beach!', 'Come back tomorrow!'], 'vendor', 4);
  }
  cartPrompt(id) { const c = CARTS[+id.slice(5)]; return c ? `E  ${c.item}  $${c.price}` : ''; }

  // ------------------------------------------------------------ fireworks
  _fireworks(dt) {
    const g = this.g, h = g.world.hour; if (!(h >= 0 && h < 0.75) || g.interiors.current) return;
    const P = g.player.pos; if (Math.hypot(P.x - 330, P.z) > 520) return;
    this.fwT -= dt; if (this.fwT > 0) return; this.fwT = 0.5 + Math.random() * 1.1;
    const x = 320 + Math.random() * 120, z = (Math.random() - 0.5) * 360, y = 55 + Math.random() * 40;
    const col = new THREE.Color().setHSL(Math.random(), 1, 0.6).multiplyScalar(3);
    for (let k = 0; k < 6; k++) g.fx.glow.emit({ x, y: y - k * 7, z, vx: 0, vy: 0, vz: 0, life: 0.25, size: 0.6, grow: 0, r: 2, g: 1.6, b: 1, a: 0.6, drag: 0 }); // trail
    for (let k = 0; k < 46; k++) {
      const a = Math.random() * 6.28, b = Math.acos(2 * Math.random() - 1), s = 16 + Math.random() * 4;
      g.fx.glow.emit({ x, y, z, vx: Math.sin(b) * Math.cos(a) * s, vy: Math.cos(b) * s, vz: Math.sin(b) * Math.sin(a) * s, life: 1.4 + Math.random() * 0.6, size: 1.3, grow: 0.3, r: col.r, g: col.g, b: col.b, a: 1, drag: 1.4, lift: -4 });
    }
    const d = Math.hypot(P.x - x, P.z - z); setTimeout(() => g.sfx.explode(Math.max(0.05, 0.35 - d / 1500)), Math.min(1500, d * 2.9));
  }

  // --------------------------------------------------------- street events
  _canStart() {
    const g = this.g; return !g.story.mission && !g.jobs.running && g.wanted.stars === 0 && !g.interiors.current && !g.player.dead && !document.body.classList.contains('cinema') && !(g.player.vehicle?.isAir) && !g.player.vehicle?.isBoat;
  }
  _spot(minD, maxD) {
    const g = this.g, P = g.player.pos, cs = g.world.graph.nodes.filter(n => n.id < 1000 && (() => { const d = Math.hypot(n.x - P.x, n.z - P.z); return d > minD && d < maxD; })());
    if (!cs.length) return null; const n = cs[Math.floor(Math.random() * cs.length)];
    return { x: n.x + 11.4 * (Math.random() < 0.5 ? 1 : -1), z: n.z + 11.4 * (Math.random() < 0.5 ? 1 : -1), node: n };
  }
  _start() {
    const types = ['mugging', 'stash', 'breakdown', 'cashvan'], type = types[Math.floor(Math.random() * types.length)];
    const s = this._spot(70, 150); if (!s) return;
    const g = this.g, N = g.npcs, ev = { type, x: s.x, z: s.z, t: 0, limit: 90, npcs: [] };
    if (type === 'mugging') {
      const thug = N.spawnEnemy('lobos', s.x, s.z, 'pistol', { group: 'evt' }); thug.alerted = false; ev.npcs.push(thug);
      const vic = N.spawnContact('pedF', OUTFITS.ped(), s.x + 1.6, s.z + 0.6, 0); vic.handsUp = true; vic.evtVictim = true; ev.victim = vic;
      ev.title = 'Mugging in progress'; ev.hint = 'Someone is being robbed nearby. Step in?';
    } else if (type === 'stash') {
      for (let k = 0; k < 4; k++) { const n = N.spawnEnemy(k % 2 ? 'lobos' : 'union', s.x + Math.cos(k * 1.6) * 3, s.z + Math.sin(k * 1.6) * 3, k === 0 ? 'shotgun' : 'smg', { group: 'evt' }); n.alerted = false; ev.npcs.push(n); }
      ev.title = 'Gang stash'; ev.hint = 'A crew is counting money on the corner. It could be yours.'; ev.limit = 120;
    } else if (type === 'breakdown') {
      const v = g.spawner.spawnParked(s.x, s.z, Math.random() * 6, 'sedan', '#8a2c3a'); v.keep = true; v.health = 30; ev.car = v;
      const d = N.spawnContact('ped', OUTFITS.ped(), s.x + 2, s.z + 1.2, 0); d.talking = true; ev.victim = d;
      g.items.marker('evt_help', s.x + 2, s.z + 2.6, '#4da3ff', 'Help the driver', { icon: '?', r: 1.4 });
      ev.title = 'Broken-down car'; ev.hint = 'A driver is stuck. Lend a hand?';
    } else if (type === 'cashvan') {
      const a = s.node, b = a.nbrs[0], hd = Math.atan2(b.x - a.x, b.z - a.z);
      const v = g.spawner.spawnTarget('van', '#d9d9de', a.x + Math.sin(hd) * 14 - Math.cos(hd) * 3.6, a.z + Math.cos(hd) * 14 + Math.sin(hd) * 3.6, hd); v.name = 'Armoured cash van'; v.health = v.maxHealth = 260; v.T.maxSpeed = 24; ev.car = v;
      ev.title = 'Armoured cash van'; ev.hint = 'A cash van is on its rounds. Stop it and the bags are yours, but it will be reported.'; ev.limit = 100;
    }
    this.event = ev; this.stats.events++;
    g.hud.toast(ev.title, 2.2); g.queuePager(`PAGER: ${ev.hint} (blue ? on the map)`); g.sfx.pager?.();
  }
  _end(ok, msg) {
    const g = this.g, ev = this.event; if (!ev) return; this.event = null;
    g.items.removeMarker('evt'); g.items.removeMarker('evt_help');
    for (const n of ev.npcs) if (!n.dead) n.alerted ? null : g.npcs.remove(n);
    if (ev.victim && !ev.victim.dead) setTimeout(() => { if (g.npcs.list.includes(ev.victim)) g.npcs.remove(ev.victim); }, ok ? 6000 : 0);
    if (ev.car && !ok && ev.car.role !== 'player' && Math.hypot(ev.car.pos.x - g.player.pos.x, ev.car.pos.z - g.player.pos.z) > 60) g.spawner.remove(ev.car);
    else if (ev.car) { ev.car.keep = false; ev.car.target = false; }
    if (msg) g.hud.toast(msg, 2.6);
    this.eventT = 70 + Math.random() * 70;
  }
  helpDriver() {
    const g = this.g, ev = this.event; if (!ev || ev.type !== 'breakdown') return;
    g.items.removeMarker('evt_help'); ev.car.health = ev.car.maxHealth; ev.victim.handsUp = false;
    g.voice.say('ped', ['You\'re a lifesaver, man!', 'Gracias, amigo. Take this.', 'Finally! Thank you!'][Math.floor(Math.random() * 3)], 'bark');
    g.addCash(120); g.addRep(2); this._end(true, 'Helped a stranded driver  +$120  +2 rep');
  }
  _updateEvent(dt) {
    const g = this.g, ev = this.event, P = g.player.vehicle ? g.player.vehicle.pos : g.player.pos;
    ev.t += dt;
    const fx = ev.car && ev.type === 'cashvan' ? ev.car.pos : ev;
    let mk = g.items.markers.find(k => k.id === 'evt');
    if (!mk && ev.type !== 'breakdown') { mk = g.items.marker('evt', fx.x, fx.z, '#4da3ff', ev.title, { icon: '?', r: 1 }); mk.grp.visible = false; }
    if (mk) { mk.x = fx.x; mk.z = fx.z; }
    const d = Math.hypot(P.x - fx.x, P.z - fx.z);
    if (ev.type === 'mugging') {
      const thug = ev.npcs[0];
      if (thug.dead) { if (ev.victim && !ev.victim.dead) { ev.victim.handsUp = false; g.voice.say('pedF', ['Thank you! He took my whole paycheck!', 'Oh my God, thank you!', 'Take this, please, you saved me.'][Math.floor(Math.random() * 3)], 'bark'); } const c = 150 + Math.floor(Math.random() * 150); g.addCash(c); g.addRep(2); return this._end(true, `Stopped a mugging  +$${c}  +2 rep`); }
      if (ev.victim?.dead) return this._end(false, 'The victim didn\'t make it.');
      if (!thug.alerted && d < 22 && !g.player.vehicle) g.voice.bark('thug', ['Walk away, hero.', 'This ain\'t your business!'], 'thug', 6);
    } else if (ev.type === 'stash') {
      if (ev.npcs.every(n => n.dead)) { for (let k = 0; k < 3; k++) g.items.drop('cash', ev.x + (Math.random() - 0.5) * 3, ev.z + (Math.random() - 0.5) * 3, { amount: 200 + Math.floor(Math.random() * 200) }); g.addRep(3); return this._end(true, 'Stash cleared. Grab the cash!'); }
    } else if (ev.type === 'cashvan') {
      const v = ev.car;
      if (v.disabled || v.health < v.maxHealth * 0.35) {
        if (!v.disabled) { v.ai = null; v.control.throttle = 0; v.control.brake = 1; }
        for (let k = 0; k < 4; k++) g.items.drop('cash', v.pos.x + (Math.random() - 0.5) * 5, v.pos.z + (Math.random() - 0.5) * 5, { amount: 300 + Math.floor(Math.random() * 300) });
        g.wanted.reportCrime('robbery', g.player.pos); g.addRep(2); return this._end(true, 'The van is down. Grab the bags and go!');
      }
      if (!g.spawner.vehicles.includes(v)) return this._end(false);
    }
    if (ev.t > ev.limit && d > 40) this._end(false);
  }

  update(dt) {
    this.t += dt;
    this._updateBirds(dt);
    this._fireworks(dt);
    for (const n of this.g.npcs.list) if (n.vendor) n.talking = Math.sin(this.t * 0.7 + n.phase) > 0.6;
    if (this.event) this._updateEvent(dt);
    else if ((this.eventT -= dt) <= 0) { if (this._canStart()) this._start(); else this.eventT = 15; }
  }
}
