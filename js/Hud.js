// =============================================================================
// Hud.js — DOM HUD: wanted stars, cash + reputation, health/armour arcs round
// the minimap, weapon + ammo, crosshair with hit markers, damage direction,
// mission objective / timer / boss bar, title cards, pager, choice panel, and
// a rotating minimap with mission, shop and enemy blips.
// =============================================================================
import { CITY } from './World.js';
import { WEAPONS } from './WeaponSystem.js';

const $ = (id) => document.getElementById(id);
export const RANKS = [[0, 'Nobody'], [10, 'Street hustler'], [25, 'Made man'], [45, 'Operator'], [70, 'Boss'], [100, 'Kingpin']];
export function rankOf(rep) { let r = RANKS[0][1]; for (const [n, t] of RANKS) if (rep >= n) r = t; return r; }

export class Hud {
  constructor() {
    this.el = {
      stars: [...document.querySelectorAll('#stars i')], starsBox: $('stars'), cool: $('cool'), coolBar: $('cool').firstElementChild, clock: $('clock'),
      cash: $('cash'), rep: $('rep'), mph: $('mph'), nitro: $('nitro').firstElementChild, speedo: $('speedo'), car: $('carname'), carhp: $('carhp').firstElementChild,
      toast: $('toast'), prompt: $('prompt'), big: $('big'), crime: $('crime'), weapon: $('weapon'), wname: $('wname'), wammo: $('wammo'), wgren: $('wgren'),
      cross: $('cross'), hitm: $('hitmark'), dmg: $('dmgdir'), obj: $('objective'), objText: $('objtext'), objCount: $('objcount'), timer: $('timer'),
      boss: $('boss'), bossName: $('bossname'), bossBar: $('bossbar'), bossArmor: $('bossarmor'), card: $('titlecard'), cardAct: $('cardact'), cardTitle: $('cardtitle'),
      passed: $('passed'), pager: $('pager'), choice: $('choice'), step: $('stepdone'), arcs: $('arcs'), adren: $('adren'),
      district: $('district'), gps: $('gps'), cashDelta: $('cashdelta'),
    };
    this.map = $('minimap'); this.mctx = this.map.getContext('2d'); this.toastT = 0; this.bigT = 0; this.crimeT = 0; this.pagerT = 0; this.stepT = 0; this.dmgT = 0; this.shownCash = 0; this.lastCash = null; this.districtT = 0; this.curDistrict = '';
    this._bakeMap();
  }
  _bakeMap() {
    const c = document.createElement('canvas'), S = 2, size = 1000; c.width = c.height = size; const g = c.getContext('2d');
    const X = (x) => size / 2 + x / S, Z = (z) => size / 2 + z / S;
    g.fillStyle = '#1b6f8a'; g.fillRect(0, 0, size, size);
    g.fillStyle = '#e9ddc9'; g.fillRect(X(-300), Z(-290), 558 / S, 580 / S);
    g.fillStyle = '#f2dcb0'; g.fillRect(X(CITY.promenadeEnd), Z(-290), 16 / S, 580 / S);
    g.fillStyle = '#8bc98a'; g.fillRect(X(CITY.oceanDriveX + 12), Z(-290), (CITY.promenadeEnd - CITY.oceanDriveX - 12) / S, 580 / S);
    g.fillStyle = '#3a3846';
    for (const r of CITY.roads) { g.fillRect(X(r) - 4, Z(-288), 8, 576 / S); g.fillRect(X(-288), Z(r) - 4, (CITY.oceanDriveX + 8 + 288) / S, 8); }
    // Palmetto Heights (north): land, avenues, landmarks
    g.fillStyle = '#e9ddc9'; g.fillRect(X(-300), Z(288), 558 / S, 312 / S); g.fillStyle = '#f2dcb0'; g.fillRect(X(CITY.promenadeEnd), Z(288), 16 / S, 312 / S);
    g.fillStyle = '#a9cf8c'; for (const [x0, z0, w, d] of [[-227, 413, 54, 54], [-227, 493, 54, 54]]) g.fillRect(X(x0), Z(z0), w / S, d / S);
    g.fillStyle = '#3a3846'; for (const r of CITY.roads) g.fillRect(X(r) - 4, Z(240), 8, 328 / S);
    for (const z of [320, 400, 480, 560]) g.fillRect(X(-288), Z(z) - 4, (CITY.oceanDriveX + 8 + 288) / S, 8);
    g.fillStyle = '#d8d4cc'; g.beginPath(); g.arc(X(40), Z(520), 26 / S, 0, 7); g.fill(); g.fillStyle = '#7fc883'; g.beginPath(); g.arc(X(40), Z(520), 15 / S, 0, 7); g.fill();
    g.fillStyle = '#5a5965'; g.fillRect(X(-147), Z(333), 54 / S, 54 / S);
    // West Solis: fields, roads, airport, army base
    const Wd = CITY.west; g.fillStyle = '#a7c486'; g.fillRect(X(-760), Z(-290), 460 / S, 580 / S);
    g.fillStyle = '#3a3846'; for (const z of Wd.roadsZ) g.fillRect(X(Wd.roadX), Z(z) - 4, (-240 - Wd.roadX) / S, 8); g.fillRect(X(Wd.roadX) - 4, Z(-262), 8, 524 / S);
    const r = Wd.runway, a = Wd.apron, b = Wd.base;
    g.fillStyle = '#55535f'; g.fillRect(X(r.x0), Z(r.z - r.w / 2), (r.x1 - r.x0) / S, r.w / S); g.fillRect(X(a.x0), Z(a.z0), (a.x1 - a.x0) / S, (a.z1 - a.z0) / S);
    g.fillStyle = '#7d8366'; g.fillRect(X(b.x0), Z(b.z0), (b.x1 - b.x0) / S, (b.z1 - b.z0) / S);
    g.fillStyle = '#c8ccd2'; g.fillRect(X(-717), Z(177), 34 / S, 56 / S);
    g.fillStyle = '#7fc883'; g.fillRect(X(13), Z(-67), 54 / S, 54 / S); g.fillRect(X(-227), Z(173), 54 / S, 54 / S);
    g.fillStyle = '#5d6b47'; g.fillRect(X(-227), Z(-67), 54 / S, 54 / S);
    g.fillStyle = '#9a8f86'; g.fillRect(X(-227), Z(-227), 54 / S, 54 / S);
    this.base = c; this.S = S;
  }
  // District name card (bottom right), shown when you cross into a new area.
  district(name) { if (name === this.curDistrict) return; this.curDistrict = name; const d = this.el.district; d.textContent = name; d.classList.remove('show'); void d.offsetWidth; d.classList.add('show'); this.districtT = 3.5; }
  toast(msg, t = 2.2) { this.el.toast.textContent = msg; this.el.toast.classList.add('show'); this.toastT = t; }
  crime(label) { this.el.crime.textContent = label; this.el.crime.classList.add('show'); this.crimeT = 2.4; }
  big(text, cls, t = 2.6) { this.el.big.textContent = text; this.el.big.className = 'show ' + (cls || ''); this.bigT = t; }
  pager(text) { this.el.pager.textContent = text; this.el.pager.classList.add('show'); this.pagerT = 4; }
  stepDone(text) { const s = this.el.step; s.textContent = text; s.classList.remove('show'); void s.offsetWidth; s.classList.add('show'); this.stepT = 2.4; }
  hurt(angle) { this.el.dmg.style.transform = `translate(-50%,-50%) rotate(${angle}rad)`; this.el.dmg.classList.add('show'); this.dmgT = 0.7; }
  objective(text, count = '') { this.el.objText.textContent = text; this.el.objCount.textContent = count; this.el.obj.classList.toggle('show', !!text); }
  timer(t) { const e = this.el.timer; e.classList.toggle('show', t > 0); if (t > 0) { const s = Math.ceil(t); e.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; e.classList.toggle('low', t < 15); } }
  boss(b) { this.el.boss.classList.toggle('show', !!b); if (b) { this.el.bossName.textContent = b.name; this.el.bossBar.style.width = `${Math.max(0, b.hp) * 100}%`; this.el.bossArmor.style.width = `${Math.min(1, b.armor / 200) * 100}%`; } }
  titleCard(act, title) { this.el.cardAct.textContent = act; this.el.cardTitle.textContent = title; const c = this.el.card; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); setTimeout(() => c.classList.remove('show'), 2600); }
  passed(title, cash, rep) {
    const p = this.el.passed; p.innerHTML = '';
    const a = document.createElement('div'); a.className = 'ph'; a.textContent = 'Mission passed';
    const b = document.createElement('div'); b.className = 'pt'; b.textContent = title;
    const c = document.createElement('div'); c.className = 'pr'; c.textContent = `+$${cash.toLocaleString()}  ·  +${rep} Rep`; p.append(a, b, c);
    p.classList.remove('show'); void p.offsetWidth; p.classList.add('show'); setTimeout(() => p.classList.remove('show'), 4200);
  }
  choice(prompt, options, cb) {
    const el = this.el.choice; el.innerHTML = ''; const h = document.createElement('div'); h.className = 'ch'; h.textContent = prompt; el.appendChild(h);
    const key = (e) => { const n = +e.key; if (n >= 1 && n <= options.length) pickN(n - 1); };
    const pickN = (i) => { el.classList.remove('show'); removeEventListener('keydown', key); cb(i); };
    options.forEach((o, i) => { const b = document.createElement('button'); b.textContent = `${i + 1}  ${o}`; b.addEventListener('click', () => pickN(i)); el.appendChild(b); });
    addEventListener('keydown', key); el.classList.add('show'); document.exitPointerLock?.();
  }
  ending(flags) {
    this.big({ throne: 'The Throne', tide: 'The Tide Out', council: 'The Council' }[flags.ending] || 'The End', 'ending', 7);
    this.toast('Story complete. Solis Bay stays open: buy every front, find every cassette.', 7);
  }

  update(dt, s) {
    const e = this.el;
    e.stars.forEach((st, i) => st.classList.toggle('on', i < s.stars));
    e.starsBox.classList.toggle('flash', s.stars > 0 && !s.seen);
    e.cool.style.opacity = s.stars > 0 && !s.seen ? 1 : 0;
    e.coolBar.style.width = `${Math.min(100, s.cooldown / s.cooldownNeeded * 100)}%`;
    e.clock.textContent = s.clock + (s.rain > 0.5 ? '  ·  Rain' : '');
    this.shownCash += (s.cash - this.shownCash) * Math.min(1, dt * 8); if (Math.abs(s.cash - this.shownCash) < 1) this.shownCash = s.cash;
    e.cash.textContent = '$' + Math.round(this.shownCash).toLocaleString();
    if (this.lastCash !== null && s.cash !== this.lastCash) { const d = s.cash - this.lastCash, c = e.cashDelta; c.textContent = (d > 0 ? '+$' : '-$') + Math.abs(d).toLocaleString(); c.className = d > 0 ? 'show up' : 'show down'; this.cashT = 2; }
    this.lastCash = s.cash; if (this.cashT > 0 && (this.cashT -= dt) <= 0) e.cashDelta.className = '';
    if (this.districtT > 0 && (this.districtT -= dt) <= 0) e.district.classList.remove('show');
    e.gps.textContent = s.gpsDist ? `${s.gpsLabel}  ${s.gpsDist < 1000 ? Math.round(s.gpsDist) + ' m' : (s.gpsDist / 1000).toFixed(1) + ' km'}` : ''; e.gps.classList.toggle('show', !!s.gpsDist);
    e.rep.textContent = `${rankOf(s.rep)} · ${s.rep} Rep`;
    const hp = Math.max(0, s.health / s.maxHealth), ar = Math.min(1, s.armor / 150);
    e.arcs.style.setProperty('--hp', hp.toFixed(3)); e.arcs.style.setProperty('--ar', ar.toFixed(3)); e.arcs.classList.toggle('low', hp < 0.3);
    e.adren.textContent = s.adrenaline ? `X  Adrenaline ×${s.adrenaline}` : ''; e.adren.classList.toggle('on', !!s.slowmo);
    if (s.vehicle) {
      e.speedo.classList.add('show'); e.mph.textContent = Math.round(s.vehicle.speed * 2.237);
      e.nitro.style.width = `${s.vehicle.nitro * 100}%`; e.car.textContent = s.vehicleName; e.carhp.style.width = `${Math.max(0, s.vehicle.health / (s.vehicle.maxHealth || 100)) * 100}%`;
    } else e.speedo.classList.remove('show');
    const W = WEAPONS[s.weapon], a = s.ammo;
    e.wname.textContent = W.name; e.wammo.textContent = s.reloading ? 'Reloading…' : `${a.mag} / ${a.reserve}`; e.wgren.textContent = s.grenades ? `G  Pipe bombs ×${s.grenades}` : '';
    e.weapon.classList.toggle('dim', !!s.vehicle && !s.aiming);
    const showX = (!s.vehicle || s.aiming) && !s.dead && !s.cinema;
    e.cross.classList.toggle('show', showX); e.cross.classList.toggle('aim', !!s.aiming);
    e.cross.style.setProperty('--gap', `${(6 + s.spread * 900).toFixed(1)}px`);
    e.hitm.classList.toggle('show', s.hitMark > 0); e.hitm.classList.toggle('kill', !!s.hitKill); e.hitm.classList.toggle('head', !!s.hitHead);
    e.prompt.textContent = s.prompt; e.prompt.classList.toggle('show', !!s.prompt);
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) e.toast.classList.remove('show');
    if (this.crimeT > 0 && (this.crimeT -= dt) <= 0) e.crime.classList.remove('show');
    if (this.bigT > 0 && (this.bigT -= dt) <= 0) e.big.className = '';
    if (this.pagerT > 0 && (this.pagerT -= dt) <= 0) e.pager.classList.remove('show');
    if (this.dmgT > 0 && (this.dmgT -= dt) <= 0) e.dmg.classList.remove('show');
    this._drawMap(s);
  }

  _drawMap(s) {
    const g = this.mctx, W = this.map.width, H = this.map.height, S = this.S, p = s.player;
    g.save(); g.clearRect(0, 0, W, H);
    g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, H, 16) : g.rect(0, 0, W, H); g.clip();
    g.fillStyle = '#1b6f8a'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.rotate(Math.PI + s.camYaw);
    const zoom = s.vehicle ? 0.75 : 1.1; g.scale(zoom, zoom);
    g.drawImage(this.base, -this.base.width / 2 - p.x / S, -this.base.height / 2 - p.z / S);
    const R = (Math.min(W, H) / 2 - 12) / zoom;
    const at = (x, z) => { let dx = (x - p.x) / S, dz = (z - p.z) / S; const L = Math.hypot(dx, dz); if (L > R) { dx *= R / L; dz *= R / L; } return [dx, dz]; };
    const dot = (x, z, col, r, edge) => { const [dx, dz] = edge ? at(x, z) : [(x - p.x) / S, (z - p.z) / S]; g.fillStyle = col; g.beginPath(); g.arc(dx, dz, r / zoom, 0, Math.PI * 2); g.fill(); };
    const icon = (x, z, col, ch) => { const [dx, dz] = at(x, z); g.save(); g.translate(dx, dz); g.rotate(-(Math.PI + s.camYaw)); g.fillStyle = col; g.beginPath(); g.arc(0, 0, 7 / zoom, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `bold ${10 / zoom}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 0, 0.5 / zoom); g.restore(); };
    if (s.stars > 0) { g.strokeStyle = 'rgba(255,60,120,0.55)'; g.setLineDash([4, 4]); g.beginPath(); g.arc((s.lastKnown.x - p.x) / S, (s.lastKnown.z - p.z) / S, 30 / S + 6, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    if (s.route && s.route.length > 1) {
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [w, col] of [[7 / zoom, 'rgba(0,0,0,0.35)'], [4.2 / zoom, s.routeColor || '#c77dff']]) {
        g.strokeStyle = col; g.lineWidth = w; g.beginPath(); s.route.forEach((q, i) => { const X = (q.x - p.x) / S, Z = (q.z - p.z) / S; i ? g.lineTo(X, Z) : g.moveTo(X, Z); }); g.stroke();
      }
    }
    if (s.waypoint) icon(s.waypoint.x, s.waypoint.z, '#c77dff', '⚑');
    for (const v of s.vehicles) {
      if (v.role === 'player') continue;
      if (v.role === 'police') dot(v.pos.x, v.pos.z, (Math.floor(performance.now() / 250) % 2) ? '#ff3b5c' : '#3b7bff', 4);
      else if (v.target) dot(v.pos.x, v.pos.z, '#ff2f8f', 5, true);
    }
    for (const n of s.npcs) if (!n.dead && (n.hostile || n.kind === 'cop')) dot(n.pos.x, n.pos.z, n.kind === 'cop' ? '#3b7bff' : '#ff4d4d', 3);
    for (const m of s.markers) { if (m.id === 'obj' || m.id === 'act2') continue; if (m.id === 'act') { icon(m.x, m.z, '#ffd36b', '!'); continue; } icon(m.x, m.z, m.id === 'mission' ? '#ff2f8f' : m.color, m.o.icon || '★'); }
    if (s.objective) icon(s.objective.x, s.objective.z, '#ffd36b', '!');
    if (s.heli) dot(s.heli.x, s.heli.z, '#ffffff', 4);
    g.restore();
    g.save(); g.translate(W / 2, H / 2); g.rotate(-(s.facing - s.camYaw));
    g.fillStyle = '#fff'; g.strokeStyle = '#ff2f8f'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
