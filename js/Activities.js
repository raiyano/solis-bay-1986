// =============================================================================
// Activities.js — side jobs you start from the phone (C → Jobs).
//
//   taxi       Coral Cabs fares: pick up a passenger, drop them off before the
//              meter runs out. Fares chain until you leave the car.
//   race       Street time trial through 8 checkpoints. Gold / silver / bronze
//              against a par time; your best time is saved.
//   vigilante  Track down and wreck a wanted suspect's car before the clock
//              runs out. Each level pays more.
//
// Every job uses the 'act' marker and exposes `target` for the GPS route.
// Add a job: add an entry to JOBS and a branch in start()/update().
// =============================================================================
import { CITY } from './World.js';
import { OUTFITS } from './Characters.js';

export const JOBS = {
  taxi: { name: 'Coral Cabs fares', blurb: 'Pick up and drop off passengers. Faster is better.', car: true },
  race: { name: 'Street time trial', blurb: '8 checkpoints. Beat par for gold.', car: true },
  vigilante: { name: 'Vigilante', blurb: 'Wreck the wanted suspect before time runs out.', car: true },
};
const PASSENGER_LINES = {
  in: ['Take me downtown, and step on it.', 'Nice car. You a real cabbie?', 'I\'m late, man. Really late.', 'Follow that... no, just drive.', 'Is the radio broken, or is this a choice?'],
  happy: ['Now that is service!', 'Keep the change, champ.', 'I\'m telling all my friends about you.'],
  slow: ['I could have walked faster.', 'Next time I\'m taking the bus.'],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export class Activities {
  constructor(game) { this.g = game; this.active = null; this.target = null; }
  get running() { return !!this.active; }

  // Random point on a sidewalk, between rMin and rMax metres from (x, z).
  _curbPoint(x, z, rMin, rMax) {
    const R = CITY.roads;
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * Math.PI * 2, r = rMin + Math.random() * (rMax - rMin);
      let px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (Math.abs(px) > 235 || Math.abs(pz) > 235) continue;
      // snap to the side of the nearest road
      const rx = R.reduce((b, v) => Math.abs(v - px) < Math.abs(b - px) ? v : b), rz = R.reduce((b, v) => Math.abs(v - pz) < Math.abs(b - pz) ? v : b);
      if (Math.abs(rx - px) < Math.abs(rz - pz)) px = rx + (px > rx ? 9.5 : -9.5); else pz = rz + (pz > rz ? 9.5 : -9.5);
      return { x: px, z: pz };
    }
    return { x: x + rMin, z };
  }

  start(id) {
    const g = this.g, P = g.player;
    if (g.story.mission) { g.hud.toast('Finish the current mission first', 2); return false; }
    if (JOBS[id].car && !P.vehicle) { g.hud.toast('Get in a car to start this job', 2); return false; }
    if (this.active) this.stop(true);
    this.active = { id, t: 0, earned: 0, n: 0 };
    g.sfx.sting(); g.hud.titleCard('Side job', JOBS[id].name);
    if (id === 'taxi') this._newFare();
    if (id === 'race') this._setupRace();
    if (id === 'vigilante') { this.active.level = 1; this._newSuspect(); }
    return true;
  }

  stop(quiet, reason) {
    const g = this.g, a = this.active; if (!a) return;
    g.items.removeMarker('act'); g.items.removeMarker('act2'); g.hud.objective(''); g.hud.timer(0);
    if (a.passenger) g.npcs.remove(a.passenger);
    if (a.car && !a.car.disabled) { a.car.keep = false; a.car.target = false; }
    if (!quiet) g.hud.toast(reason || `Job over. You earned $${a.earned.toLocaleString()}`, 3);
    this.active = null; this.target = null; g.save();
  }

  _pay(cash, rep = 1, label = '') {
    const g = this.g; g.addCash(cash); g.addRep(rep); this.active.earned += cash;
    g.hud.stepDone(`${label}+$${cash.toLocaleString()}${rep ? ` · +${rep} Rep` : ''}`); g.sfx.stepDone();
    const f = g.progress.flags; f.jobCash = (f.jobCash || 0) + cash;
  }

  // ---- taxi ----------------------------------------------------------------
  _newFare() {
    const g = this.g, a = this.active, p = g.player.vehicle.pos, c = this._curbPoint(p.x, p.z, 60, 160);
    a.stage = 'pickup'; a.pick = c; this.target = c; a.timer = 0;
    a.passenger = g.npcs.spawnContact('ped', OUTFITS.ped(), c.x, c.z, 0);
    g.items.removeMarker('act'); g.items.marker('act', c.x, c.z, '#ffd36b', 'Passenger', { r: 4, drive: true });
    g.hud.objective('Pick up the passenger', `Fare ${a.n + 1}`);
  }
  _taxi(dt) {
    const g = this.g, a = this.active, v = g.player.vehicle;
    if (!v) { a.outT = (a.outT || 0) + dt; g.hud.objective('Get back in your car', ''); if (a.outT > 10) this.stop(false, `Shift over. You earned $${a.earned.toLocaleString()}`); return; }
    a.outT = 0;
    const d = Math.hypot(v.pos.x - this.target.x, v.pos.z - this.target.z);
    if (a.stage === 'pickup') {
      g.hud.objective('Pick up the passenger', `Fare ${a.n + 1}`);
      if (d < 7 && v.speed < 3) {
        g.npcs.remove(a.passenger); a.passenger = null; g.sfx.door();
        const dst = this._curbPoint(v.pos.x, v.pos.z, 140, 380); a.dist = Math.hypot(dst.x - v.pos.x, dst.z - v.pos.z);
        a.stage = 'drop'; a.drop = dst; this.target = dst; a.timer = a.dist / 11 + 18; a.limit = a.timer;
        g.items.removeMarker('act'); g.items.marker('act', dst.x, dst.z, '#ffd36b', 'Drop-off', { r: 4, drive: true });
        g.voice.say(Math.random() < 0.5 ? 'ped' : 'pedF', pick(PASSENGER_LINES.in), 'bark');
      }
    } else {
      a.timer -= dt; g.hud.timer(Math.max(0.01, a.timer)); g.hud.objective('Drive the passenger to the drop-off', `${Math.round(d)} m`);
      if (a.timer <= 0) { g.hud.toast('The passenger got out without paying', 2.5); g.voice.say('ped', pick(PASSENGER_LINES.slow), 'bark'); g.hud.timer(0); a.n++; this._newFare(); return; }
      if (d < 7 && v.speed < 4) {
        const fast = a.timer > a.limit * 0.35, cash = Math.round(40 + a.dist * 0.4 + (fast ? 60 : 0));
        g.hud.timer(0); g.sfx.door(); g.voice.say('pedF', pick(fast ? PASSENGER_LINES.happy : PASSENGER_LINES.slow), 'bark');
        a.n++; this._pay(cash, 1, fast ? 'Fast fare! ' : '');
        if (a.n % 5 === 0) { this._pay(250 * (a.n / 5), 2, `${a.n} fares bonus `); }
        this._newFare();
      }
    }
  }

  // ---- street race (time trial) ------------------------------------------------
  _setupRace() {
    const g = this.g, a = this.active, G = g.world.graph, v = g.player.vehicle;
    let cur = G.nearest(v.pos.x, v.pos.z); const pts = [], seen = new Set([cur]); let dist = Math.hypot(cur.x - v.pos.x, cur.z - v.pos.z);
    // random walk through intersections, never revisiting one, preferring straights
    let prev = null;
    for (let k = 0; k < 8; k++) {
      let opts = cur.nbrs.filter(n => !seen.has(n)); if (!opts.length) break;
      if (prev && Math.random() < 0.55) { const dx = cur.x - prev.x, dz = cur.z - prev.z; const straight = opts.find(n => Math.sign(n.x - cur.x) === Math.sign(dx) && Math.sign(n.z - cur.z) === Math.sign(dz)); if (straight) opts = [straight]; }
      const n = opts[Math.floor(Math.random() * opts.length)]; dist += Math.hypot(n.x - cur.x, n.z - cur.z); pts.push(n); seen.add(n); prev = cur; cur = n;
    }
    a.pts = pts; a.idx = 0; a.t = -3; a.par = dist / 27; a.count = 3;
    g.hud.toast('3', 0.9); g.sfx.click(500, 0.08);
    this._raceMarkers();
  }
  _raceMarkers() {
    const g = this.g, a = this.active, p = a.pts[a.idx], q = a.pts[a.idx + 1];
    g.items.removeMarker('act'); g.items.removeMarker('act2');
    g.items.marker('act', p.x, p.z, a.idx === a.pts.length - 1 ? '#ffffff' : '#ff2f8f', 'Checkpoint', { r: 7, drive: true });
    if (q) g.items.marker('act2', q.x, q.z, '#5a2a55', 'Next', { r: 5, drive: true });
    this.target = { x: p.x, z: p.z };
  }
  _race(dt) {
    const g = this.g, a = this.active, v = g.player.vehicle;
    if (!v) { this.stop(false, 'Race abandoned'); return; }
    a.t += dt;
    if (a.t < 0) { // countdown: hold the car
      Object.assign(v.control, { throttle: 0, brake: 1 });
      const c = Math.ceil(-a.t); if (c !== a.count) { a.count = c; g.hud.toast(String(c), 0.9); g.sfx.click(500, 0.08); }
      g.hud.objective('Get ready', `0/${a.pts.length}`); return;
    }
    if (a.count !== 0) { a.count = 0; g.hud.toast('GO!', 1); g.sfx.chime(880, 0, 0.05, 0.4); }
    g.hud.objective(`Street time trial  ·  ${a.t.toFixed(1)} s  ·  par ${a.par.toFixed(0)} s`, `${a.idx}/${a.pts.length}`);
    const p = a.pts[a.idx];
    if (Math.hypot(v.pos.x - p.x, v.pos.z - p.z) < 9) {
      a.idx++; g.sfx.chime(660 + a.idx * 30, 0, 0.04, 0.3);
      if (a.idx >= a.pts.length) {
        const t = a.t, f = g.progress.flags, best = f.bestRace; if (!best || t < best) f.bestRace = +t.toFixed(1);
        const medal = t < a.par ? ['Gold', 1500, 3] : t < a.par * 1.25 ? ['Silver', 800, 2] : ['Bronze', 350, 1];
        g.hud.big(medal[0].toUpperCase(), 'ending', 2.5); this._pay(medal[1], medal[2], `${medal[0]} · ${t.toFixed(1)} s  `);
        if (!best || t < best) g.hud.toast(`New best time: ${t.toFixed(1)} s`, 3);
        this.stop(true); return;
      }
      this._raceMarkers();
    }
  }

  // ---- vigilante -----------------------------------------------------------
  _newSuspect() {
    const g = this.g, a = this.active, v = g.player.vehicle, G = g.world.graph;
    const cands = G.nodes.filter(n => { const d = Math.hypot(n.x - v.pos.x, n.z - v.pos.z); return d > 120 && d < 260; });
    const n = cands[Math.floor(Math.random() * cands.length)] || G.nodes[0], b = n.nbrs[0];
    a.car = g.spawner.spawnTarget(Math.random() < 0.5 ? 'muscle' : 'sedan', '#2a2a30', n.x + 3, n.z, Math.atan2(b.x - n.x, b.z - n.z));
    a.car.health = 90 + a.level * 25; a.car.ai.cruise = 14 + a.level * 2; a.timer = 150; this.target = a.car.pos;
    g.voice.bark('dispatch', ['All units, armed robbery suspect fleeing in a dark coupe.', 'Suspect vehicle spotted, black sedan, considered dangerous.'], 'vigi', 2);
  }
  _vigilante(dt) {
    const g = this.g, a = this.active, c = a.car;
    if (!g.player.vehicle) { a.outT = (a.outT || 0) + dt; if (a.outT > 15) { this.stop(false); return; } } else a.outT = 0;
    a.timer -= dt; g.hud.timer(Math.max(0.01, a.timer));
    const d = Math.hypot(c.pos.x - g.player.pos.x, c.pos.z - g.player.pos.z);
    g.hud.objective(`Wreck the suspect's car  ·  level ${a.level}`, `${Math.round(d)} m`);
    this.target = { x: c.pos.x, z: c.pos.z };
    if (d < 45 && c.ai) c.ai.panic = 10; // they know you're coming: flee
    if (c.disabled) {
      this._pay(250 + a.level * 150, 2, `Level ${a.level}  `); a.level++; g.hud.timer(0);
      if (g.wanted.stars <= 2) g.wanted.clear(false); // the cops look the other way
      this._newSuspect(); return;
    }
    if (a.timer <= 0 || d > 420) { this.stop(false, d > 420 ? 'The suspect got away' : 'Out of time. The suspect got away'); }
  }

  update(dt) {
    const a = this.active; if (!a) return;
    if (this.g.story.mission) { this.stop(false, 'Job cancelled for the mission'); return; }
    if (this.g.player.dead) { this.stop(false, 'Job failed'); return; }
    if (a.id === 'taxi') this._taxi(dt); else if (a.id === 'race') this._race(dt); else if (a.id === 'vigilante') this._vigilante(dt);
  }
}
