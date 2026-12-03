// =============================================================================
// RadioSystem.js — in-car radio with 3 fully synthesized stations, plus the
// game's sound effects (engine, tyres, siren, gunfire, crashes, helicopter).
//
// No audio files: every note is generated with the Web Audio API by a small
// step sequencer (16 steps per bar). Each station is a data object with a
// tempo, chord progressions ("tracks") and a step() function that triggers
// drums, bass, pads and leads. Add a station by appending to STATIONS.
//
//   radio.next()        cycle stations → off → first station
//   radio.setInCar(b)   radio plays only inside a vehicle (muffled fade)
//   The diegetic popup (#radio) shows station, frequency and now-playing.
// =============================================================================

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---- Stations ---------------------------------------------------------------
// Chords are MIDI note triads; bass plays chord[0]-24.
const STATIONS = [
  {
    name: 'LASER 101.5', freq: '101.5 FM', tag: 'Synthwave all night', bpm: 98,
    tracks: [
      { title: 'Neon Tide', artist: 'Magenta Coast', chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], lead: [76, 0, 0, 74, 72, 0, 71, 0, 72, 0, 0, 0, 69, 0, 0, 0] },
      { title: 'Causeway at Midnight', artist: 'The Kassette Kids', chords: [[50, 53, 57], [46, 50, 53], [48, 52, 55], [45, 48, 52]], lead: [69, 0, 72, 0, 74, 0, 0, 77, 76, 0, 74, 0, 72, 0, 0, 0] },
      { title: 'Chrome Horizon', artist: 'Lina & The Lasers', chords: [[52, 55, 59], [48, 52, 55], [55, 59, 62], [50, 54, 57]], lead: [71, 0, 0, 0, 74, 0, 76, 0, 79, 0, 78, 0, 76, 0, 74, 0] },
    ],
    step(s, t, A, tr) {
      const bar = Math.floor(s / 16) % 4, i = s % 16, ch = tr.chords[bar];
      if (i === 0 || i === 8) A.kick(t, 0.9);
      if (i === 4 || i === 12) A.snare(t, 0.5, 0.65);
      if (i % 4 === 2) A.hat(t, 0.13); else if (i % 2 === 1) A.hat(t, 0.05);
      if (i % 2 === 0) A.voice(t, midi(ch[0] - 24 + (i % 4 === 2 ? 12 : 0)), A.spb * 1.6, { type: 'sawtooth', gain: 0.16, cutoff: 520, env: 900, release: 0.06 });
      if (i === 0) for (const n of ch) A.voice(t, midi(n), A.spb * 15, { type: 'sawtooth', gain: 0.045, attack: 0.35, release: 0.6, cutoff: 1400, unison: 2, reverb: 0.4 });
      const arp = [0, 1, 2, 1][i % 4]; A.voice(t, midi(ch[arp] + 12), A.spb * 0.9, { type: 'square', gain: 0.035, cutoff: 2600, release: 0.05, delay: 0.35 });
      const ln = tr.lead[i]; if (ln && (Math.floor(s / 64) % 2 === 1)) A.voice(t, midi(ln), A.spb * 3, { type: 'sawtooth', gain: 0.06, cutoff: 3200, attack: 0.02, release: 0.25, unison: 2, delay: 0.3, reverb: 0.3 });
    },
  },
  {
    name: 'WAVE 86', freq: '86.0 FM', tag: 'The biggest hits of the 80s', bpm: 118,
    tracks: [
      { title: 'Pastel Heartbreak', artist: 'Sunny Delgado', chords: [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]], lead: [72, 0, 74, 0, 76, 0, 79, 0, 76, 0, 74, 0, 72, 0, 74, 0] },
      { title: 'Sunset Telephone', artist: 'Prism Hotel', chords: [[62, 66, 69], [57, 61, 64], [59, 62, 66], [55, 59, 62]], lead: [78, 0, 76, 0, 74, 0, 76, 78, 0, 0, 81, 0, 78, 0, 0, 0] },
      { title: 'Don\'t Stop the Tide', artist: 'Ocean Avenue', chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], lead: [76, 76, 0, 72, 0, 74, 0, 76, 0, 79, 0, 76, 74, 0, 72, 0] },
    ],
    step(s, t, A, tr) {
      const bar = Math.floor(s / 16) % 4, i = s % 16, ch = tr.chords[bar];
      if (i % 4 === 0) A.kick(t, 0.85);
      if (i === 4 || i === 12) { A.clap(t, 0.4); A.snare(t, 0.25, 0.3); }
      A.hat(t, i % 2 ? 0.05 : 0.09, i % 4 === 2);
      if (i % 2 === 0) A.voice(t, midi(ch[0] - 24 + (i % 4 === 2 ? 12 : 0)), A.spb * 1.4, { type: 'square', gain: 0.1, cutoff: 700, env: 1200, release: 0.05 });
      if (i % 4 === 2) for (const n of ch) A.voice(t, midi(n + 12), A.spb * 0.9, { type: 'square', gain: 0.03, cutoff: 3000, env: 2000, release: 0.08, reverb: 0.2 });
      const ln = tr.lead[i]; if (ln && Math.floor(s / 32) % 2 === 0) A.voice(t, midi(ln), A.spb * 1.8, { type: 'triangle', gain: 0.12, cutoff: 5000, release: 0.15, delay: 0.25, reverb: 0.2 });
      if (i === 0) for (const n of ch) A.voice(t, midi(n), A.spb * 15, { type: 'sawtooth', gain: 0.02, attack: 0.2, release: 0.4, cutoff: 1800, unison: 2 });
    },
  },
  {
    name: 'RADIO CALIENTE', freq: '94.9 FM', tag: 'Latin freestyle, sin parar', bpm: 112,
    tracks: [
      { title: 'Corazón de Neón', artist: 'Los Ritmos del Puerto', chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]], lead: [76, 0, 0, 76, 0, 0, 74, 0, 72, 0, 0, 71, 0, 0, 69, 0] },
      { title: 'Baila en la Bahía', artist: 'Marisol Cruz', chords: [[50, 53, 57], [46, 50, 53], [48, 52, 55], [45, 49, 52]], lead: [74, 0, 0, 72, 0, 0, 70, 0, 69, 0, 0, 0, 72, 0, 74, 0] },
      { title: 'Noche Eléctrica', artist: 'Trío Flamingo', chords: [[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 50, 54]], lead: [71, 0, 0, 74, 0, 0, 76, 0, 74, 0, 0, 71, 0, 0, 0, 0] },
    ],
    step(s, t, A, tr) {
      const bar = Math.floor(s / 16) % 4, i = s % 16, ch = tr.chords[bar];
      if ([0, 3, 6, 10].includes(i)) A.kick(t, 0.85);
      if (i === 4 || i === 12) { A.clap(t, 0.45); A.snare(t, 0.3, 0.45); }
      A.hat(t, i % 2 ? 0.04 : 0.08);
      if ([3, 6, 11, 14].includes(i)) A.cowbell(t, 0.07);
      if ([0, 3, 6, 10, 12].includes(i)) A.clave(t, 0.06);
      if ([0, 3, 6, 8, 10, 14].includes(i)) A.voice(t, midi(ch[0] - 24 + (i === 8 || i === 14 ? 12 : 0)), A.spb * 1.2, { type: 'sawtooth', gain: 0.14, cutoff: 600, env: 1400, release: 0.05 });
      if ([0, 3, 6, 10, 12].includes(i) && bar % 2 === 1) for (const n of ch) A.voice(t, midi(n + 12), A.spb * 0.5, { type: 'sawtooth', gain: 0.035, cutoff: 3800, env: 2500, release: 0.06, unison: 2, reverb: 0.3 });
      const ln = tr.lead[i]; if (ln && Math.floor(s / 64) % 2 === 0) A.voice(t, midi(ln), A.spb * 2, { type: 'square', gain: 0.05, cutoff: 3600, release: 0.12, delay: 0.3, reverb: 0.25 });
    },
  },
  {
    name: 'WBAY 1340', freq: '1340 AM', tag: 'Lark Live: talk radio that talks back', bpm: 70, talk: true,
    tracks: [{ title: 'Lark Live', artist: 'Vincent Lark', chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]], lead: [] }],
    step(s, t, A, tr) { // soft jingle bed under the host's voice (spoken with the Web Speech API)
      const bar = Math.floor(s / 16) % 4, i = s % 16, ch = tr.chords[bar];
      if (i === 0) for (const n of ch) A.voice(t, midi(n), A.spb * 15, { type: 'triangle', gain: 0.012, attack: 0.4, release: 0.6, cutoff: 1200 });
    },
  },
];

// ---- Shared audio context + helpers ----------------------------------------
export class AudioEngine {
  init() {
    if (this.ctx) return this.ctx.resume?.();
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = this.ctx = new AC();
    // Mix: music bus + effects bus → master → warm lowpass (tames harsh highs)
    //      → gentle compressor → speakers. Everything is kept soft on purpose.
    this.master = ctx.createGain(); this.master.gain.value = this.masterVol ?? 0.55;
    this.warm = ctx.createBiquadFilter(); this.warm.type = 'lowpass'; this.warm.frequency.value = 6500; this.warm.Q.value = 0.5;
    const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 3000; shelf.gain.value = -5;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3; comp.knee.value = 18; comp.attack.value = 0.01; comp.release.value = 0.3;
    this.master.connect(this.warm); this.warm.connect(shelf); shelf.connect(comp); comp.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol ?? 0.7; this.musicBus.connect(this.master);
    this.fxBus = ctx.createGain(); this.fxBus.gain.value = this.fxVol ?? 0.6; this.fxBus.connect(this.master);
    // 2 s of white noise, reused by drums, tyres, wind and static
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // Reverb impulse response (decaying noise)
    const irLen = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < irLen; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3.2); }
    this.ir = ir;
    return ctx.resume?.();
  }
  setVolumes(master, music, fx) { this.masterVol = master; this.musicVol = music; this.fxVol = fx; if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(master, t, 0.05); this.musicBus.gain.setTargetAtTime(music, t, 0.05); this.fxBus.gain.setTargetAtTime(fx, t, 0.05); }
  noiseSrc(loop = false) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = loop; return s; }
}

// Instrument kit bound to one output bus (used by the radio sequencer).
class Kit {
  constructor(eng, out, reverbIn, delayIn) { this.e = eng; this.ctx = eng.ctx; this.out = out; this.rev = reverbIn; this.dly = delayIn; this.spb = 0.15; }
  voice(t, f, dur, o = {}) {
    const ctx = this.ctx, g = ctx.createGain(), flt = ctx.createBiquadFilter();
    // soften every instrument: square → triangle, darker filter, low resonance
    const type = o.type === 'square' ? 'triangle' : (o.type || 'sawtooth');
    flt.type = 'lowpass'; flt.Q.value = Math.min(1, o.q ?? 0.7); const cut = Math.min(type === 'sawtooth' ? 1600 : 2400, o.cutoff ?? 1600);
    if (o.env) { flt.frequency.setValueAtTime(cut + o.env * 0.4, t); flt.frequency.exponentialRampToValueAtTime(cut, t + Math.min(dur, 0.25)); } else flt.frequency.value = cut;
    const a = Math.max(0.012, o.attack ?? 0.012), r = Math.max(0.12, o.release ?? 0.12), peak = (o.gain ?? 0.1) * (type === 'sawtooth' ? 0.7 : 1.1);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + Math.max(a, dur)); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a, dur) + r);
    const n = o.unison || 1;
    for (let k = 0; k < n; k++) {
      const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = f; osc.detune.value = n > 1 ? (k - (n - 1) / 2) * 14 : 0;
      osc.connect(flt); osc.start(t); osc.stop(t + Math.max(a, dur) + r + 0.05);
    }
    flt.connect(g); g.connect(this.out);
    if (o.reverb) { const s = ctx.createGain(); s.gain.value = o.reverb; g.connect(s); s.connect(this.rev); }
    if (o.delay) { const s = ctx.createGain(); s.gain.value = o.delay; g.connect(s); s.connect(this.dly); }
  }
  kick(t, v = 1) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    v *= 0.7; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.4);
  }
  _noiseHit(t, v, type, freq, dur, rev = 0, q = 1) {
    const ctx = this.ctx, s = this.e.noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out);
    if (rev) { const r = ctx.createGain(); r.gain.value = rev; g.connect(r); r.connect(this.rev); }
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  }
  snare(t, v, rev) { // gated-reverb 80s snare
    v *= 0.6; this._noiseHit(t, v, 'bandpass', 1400, 0.16, rev, 0.8);
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08);
    g.gain.setValueAtTime(v * 0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.15);
  }
  hat(t, v, open) { this._noiseHit(t, v * 0.3, 'bandpass', 6000, open ? 0.16 : 0.04, 0, 0.7); }
  clap(t, v) { v *= 0.5; for (let k = 0; k < 3; k++) this._noiseHit(t + k * 0.011, v * (k === 2 ? 1 : 0.6), 'bandpass', 1300, k === 2 ? 0.16 : 0.03, k === 2 ? 0.3 : 0, 1.2); }
  cowbell(t, v) { for (const f of [587, 845]) this.voice(t, f, 0.05, { type: 'triangle', gain: v * 0.5, cutoff: 2000, release: 0.12 }); }
  clave(t, v) { this.voice(t, 1250, 0.02, { type: 'sine', gain: v * 0.6, cutoff: 3000, release: 0.06 }); }
}

// ---- Radio ---------------------------------------------------------------
export class RadioSystem {
  constructor(engine, ui) {
    this.e = engine; this.ui = ui; this.index = 0; this.on = true; this.inCar = false;
    this.stations = STATIONS; this.step = 0; this.trackIdx = STATIONS.map(s => Math.floor(Math.random() * s.tracks.length)); this.popupT = 0;
  }
  start() {
    const ctx = this.e.ctx; if (!ctx || this.out) return;
    // signal chain: kit → mix → "car speaker" EQ → out (faded by setInCar)
    this.mix = ctx.createGain(); this.mix.gain.value = 0.9;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
    this.speaker = ctx.createBiquadFilter(); this.speaker.type = 'lowpass'; this.speaker.frequency.value = 7000;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    this.mix.connect(hp); hp.connect(this.speaker); this.speaker.connect(this.out); this.out.connect(this.e.musicBus);
    const rev = ctx.createConvolver(); rev.buffer = this.e.ir; const rg = ctx.createGain(); rg.gain.value = 0.5; rev.connect(rg); rg.connect(this.mix);
    const dly = ctx.createDelay(1); const fb = ctx.createGain(); fb.gain.value = 0.25; const df = ctx.createBiquadFilter(); df.type = 'lowpass'; df.frequency.value = 1800;
    dly.connect(df); df.connect(fb); fb.connect(dly); df.connect(this.mix); this.dly = dly;
    this.kit = new Kit(this.e, this.mix, rev, dly);
    this._retime(); this.nextTime = ctx.currentTime + 0.1;
    this.timer = setInterval(() => this._schedule(), 25);
  }
  get station() { return this.on ? this.stations[this.index] : null; }
  get track() { return this.on ? this.stations[this.index].tracks[this.trackIdx[this.index]] : null; }
  _retime() { if (!this.station) return; this.kit.spb = 60 / this.station.bpm / 4; this.dly.delayTime.value = this.kit.spb * 3; }
  _schedule() {
    const ctx = this.e.ctx; if (!ctx || !this.station) { if (ctx) this.nextTime = ctx.currentTime + 0.05; return; }
    if (this.nextTime < ctx.currentTime - 0.3) this.nextTime = ctx.currentTime + 0.05; // tab was asleep
    while (this.nextTime < ctx.currentTime + 0.12) {
      if (this.inCar || this.out.gain.value > 0.01) this.station.step(this.step, this.nextTime, this.kit, this.track);
      this.nextTime += this.kit.spb; this.step++;
      if (this.step % (16 * 32) === 0) { this.trackIdx[this.index] = (this.trackIdx[this.index] + 1) % this.station.tracks.length; this.showPopup(); }
    }
  }
  next() {
    if (!this.on) { this.on = true; this.index = 0; }
    else if (this.index < this.stations.length - 1) this.index++;
    else this.on = false;
    this.step = 0; if (this.kit) this._retime(); this.staticBurst(); this.showPopup();
  }
  staticBurst() {
    const ctx = this.e.ctx; if (!ctx || !this.out) return;
    const s = this.e.noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    f.type = 'bandpass'; f.frequency.value = 1600; f.Q.value = 0.6; g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t); s.stop(t + 0.4);
  }
  setInCar(b) {
    this.inCar = b; const ctx = this.e.ctx; if (!ctx || !this.out) return;
    const t = ctx.currentTime;
    this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(b ? 0.8 : 0.0, t, b ? 0.4 : 0.5);
    this.speaker.frequency.setTargetAtTime(b ? 7000 : 600, t, 0.2);
    if (b) this.showPopup();
  }
  showPopup() {
    const u = this.ui; if (!u.root) return;
    const st = this.station, tr = this.track;
    u.name.textContent = st ? st.name : 'RADIO OFF';
    u.freq.textContent = st ? st.freq : '— — —';
    u.track.textContent = st ? `${tr.title} · ${tr.artist}` : 'Press R to tune in';
    u.root.classList.add('show'); this.popupT = 3.2;
  }
  update(dt) {
    if (this.popupT > 0) { this.popupT -= dt; if (this.popupT <= 0) this.ui.root.classList.remove('show'); }
    // talk station: Vincent Lark speaks through the browser's speech engine
    const v = this.voice;
    if (v && this.station?.talk && this.inCar) { this._gap = (this._gap ?? 1) - dt; if (!v.cur && this._gap <= 0) { this._gap = 1.2; const line = this.talkLine?.(); if (line) v.say('lark', line, 'radio'); } }
    else if (v && v.cur === 'radio') v.stop();
  }
}

// ---- Sound effects ------------------------------------------------------------
export class SoundFX {
  constructor(engine) { this.e = engine; }
  start() {
    const ctx = this.e.ctx; if (!ctx || this.eng) return;
    const mk = (type, f) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    // engine: two detuned oscillators through a lowpass whose cutoff follows throttle
    this.eng = { a: mk('sawtooth', 60), b: mk('triangle', 30), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    this.eng.f.type = 'lowpass'; this.eng.f.frequency.value = 400; this.eng.g.gain.value = 0;
    this.eng.a.connect(this.eng.f); this.eng.b.connect(this.eng.f); this.eng.f.connect(this.eng.g); this.eng.g.connect(this.e.fxBus);
    // tyre screech + nitro whoosh from looped noise
    const loop = (type, f, q) => { const s = this.e.noiseSrc(true), fl = ctx.createBiquadFilter(), g = ctx.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.e.fxBus); s.start(); return { g, fl }; };
    this.skid = loop('bandpass', 1300, 2.5); this.whooshLoop = loop('bandpass', 900, 0.7);
    // helicopter: lowpassed noise, amplitude-chopped by an 11 Hz LFO, then a volume gain
    { const s = this.e.noiseSrc(true), fl = ctx.createBiquadFilter(), am = ctx.createGain(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      fl.type = 'lowpass'; fl.frequency.value = 260; am.gain.value = 0.5; lg.gain.value = 0.5; lfo.frequency.value = 11; g.gain.value = 0;
      lfo.connect(lg); lg.connect(am.gain); s.connect(fl); fl.connect(am); am.connect(g); g.connect(this.e.fxBus); s.start(); lfo.start(); this.rotor = { g }; }
    // siren
    this.siren = { o: mk('triangle', 700), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    this.siren.f.type = 'lowpass'; this.siren.f.frequency.value = 1100; this.siren.g.gain.value = 0;
    this.siren.o.connect(this.siren.f); this.siren.f.connect(this.siren.g); this.siren.g.connect(this.e.fxBus);
  }
  // per-frame continuous sounds
  update(dt, s) {
    const ctx = this.e.ctx; if (!ctx || !this.eng) return; const t = ctx.currentTime, k = 0.05;
    if (s.vehicle) {
      const sp = s.vehicle.speed, gear = Math.min(4, Math.floor(sp / 12)), rpm = 0.25 + ((sp - gear * 12) / 12) * 0.75 * (gear < 4 ? 1 : 0.6) + (s.vehicle.control.throttle ? 0.1 : 0);
      this.eng.a.frequency.setTargetAtTime(45 + rpm * 150 + gear * 8, t, k); this.eng.b.frequency.setTargetAtTime((45 + rpm * 150 + gear * 8) / 2, t, k);
      this.eng.f.frequency.setTargetAtTime(200 + rpm * 550 + (s.vehicle.control.throttle ? 250 : 0), t, k);
      this.eng.g.gain.setTargetAtTime(0.05 + (s.vehicle.control.throttle ? 0.025 : 0), t, 0.15);
      this.skid.g.gain.setTargetAtTime(Math.min(0.045, Math.max(0, s.vehicle.sliding - 4) * 0.008) * (sp > 6 ? 1 : 0), t, 0.08);
      this.whooshLoop.g.gain.setTargetAtTime(s.vehicle.boosting ? 0.05 : 0, t, 0.12);
    } else { this.eng.g.gain.setTargetAtTime(0, t, 0.2); this.skid.g.gain.setTargetAtTime(0, t, 0.05); this.whooshLoop.g.gain.setTargetAtTime(0, t, 0.1); }
    // siren: classic two-speed wail, louder the closer the nearest pursuing unit
    const sv = s.sirenDist < 200 ? Math.pow(Math.max(0, 1 - s.sirenDist / 200), 1.5) * 0.035 : 0;
    this.siren.g.gain.setTargetAtTime(sv, t, 0.2);
    const ph = (performance.now() / 1000) % 4; this.siren.o.frequency.setTargetAtTime(ph < 2 ? 560 + Math.sin(ph * Math.PI) * 300 : (Math.floor(ph * 4) % 2 ? 760 : 620), t, 0.06);
    this.rotor.g.gain.setTargetAtTime(s.heliDist < 250 ? (1 - s.heliDist / 250) * 0.12 : 0, t, 0.3);
  }
  gunshot() {
    const ctx = this.e.ctx; if (!ctx) return; const t = ctx.currentTime;
    const s = this.e.noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(400, t + 0.15);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); s.connect(f); f.connect(g); g.connect(this.e.fxBus); s.start(t, Math.random()); s.stop(t + 0.3);
    const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
    og.gain.setValueAtTime(0.5, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o.connect(og); og.connect(this.e.fxBus); o.start(t); o.stop(t + 0.15);
  }
  crash(intensity = 1) {
    const ctx = this.e.ctx; if (!ctx) return; const t = ctx.currentTime;
    const s = this.e.noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 900 + intensity * 900;
    g.gain.setValueAtTime(Math.min(0.6, 0.15 * intensity), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); s.connect(f); f.connect(g); g.connect(this.e.fxBus); s.start(t, Math.random()); s.stop(t + 0.4);
  }
  // ---- one-shot helpers ----
  _burst(type, f0, f1, dur, gain, q = 1, delay = 0) {
    const ctx = this.e.ctx; if (!ctx) return; const t = ctx.currentTime + delay, s = this.e.noiseSrc(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    if (type === 'highpass') { type = 'bandpass'; q = 0.6; }
    f0 = Math.min(f0, 3500); f1 = Math.min(f1, 3500); q = Math.min(q, 1.5);
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * 0.6, t + 0.004); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f); f.connect(g); g.connect(this.e.fxBus); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  _tone(type, f0, f1, dur, gain, delay = 0) {
    const ctx = this.e.ctx; if (!ctx) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type === 'square' || type === 'sawtooth' ? 'triangle' : type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain * 0.7, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(this.e.fxBus); o.start(t); o.stop(t + dur + 0.02);
  }
  // soft bell-like chime (sine + quiet octave), used for all UI feedback
  chime(f, delay = 0, gain = 0.05, dur = 0.5) { this._tone('sine', f, f, dur, gain, delay); this._tone('sine', f * 2, f * 2, dur * 0.5, gain * 0.25, delay); }
  gun(type, vol = 1) {
    const v = vol * 0.55, far = vol < 0.5;
    if (type === 'pistol') { this._burst('lowpass', far ? 2500 : 7000, 500, 0.2, 0.55 * v); this._tone('sine', 160, 45, 0.12, 0.5 * v); }
    else if (type === 'smg') { this._burst('bandpass', far ? 1500 : 3200, 700, 0.09, 0.45 * v, 0.8); this._tone('square', 120, 50, 0.05, 0.18 * v); }
    else if (type === 'shotgun') { this._burst('lowpass', far ? 1800 : 5000, 200, 0.5, 0.9 * v); this._tone('sine', 110, 30, 0.25, 0.8 * v); }
    else if (type === 'rifle') { this._burst('highpass', 2500, 1200, 0.07, 0.4 * v); this._burst('lowpass', far ? 2000 : 4500, 300, 0.28, 0.6 * v); this._tone('sine', 140, 40, 0.15, 0.55 * v); }
  }
  click(f = 1200, d = 0.03) { this._tone('sine', Math.min(f, 900) * 0.6, Math.min(f, 900) * 0.5, d + 0.03, 0.05); }
  reload(dur) { this.click(900, 0.03); setTimeout(() => this.click(600, 0.05), dur * 450); setTimeout(() => { this.click(1500, 0.03); this.click(1100, 0.04); }, dur * 900); }
  ping() { this._tone('sine', 1400, 1100, 0.1, 0.04); }
  hitmark(kill) { this._tone('sine', kill ? 660 : 880, kill ? 520 : 840, 0.07, 0.045); if (kill) this._tone('sine', 440, 400, 0.12, 0.04, 0.05); }
  whiz() { this._burst('bandpass', 2400, 1200, 0.14, 0.06, 1.2); }
  whoosh() { this._burst('bandpass', 600, 1800, 0.25, 0.1, 2); }
  thud() { this._tone('sine', 120, 50, 0.15, 0.4); this._burst('lowpass', 800, 200, 0.12, 0.25); }
  step(surface) { this._burst(surface === 'sand' ? 'lowpass' : 'bandpass', surface === 'sand' ? 700 : 1800, 400, 0.06, surface === 'sand' ? 0.05 : 0.04, 1.5); }
  door() { this._tone('sine', 140, 80, 0.1, 0.1); this._burst('lowpass', 900, 250, 0.12, 0.1); }
  horn(on) { const ctx = this.e.ctx; if (!ctx) return; if (on && !this._horn) { const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o1.type = o2.type = 'triangle'; o1.frequency.value = 330; o2.frequency.value = 415; f.type = 'lowpass'; f.frequency.value = 1200; g.gain.value = 0.05; o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.e.fxBus); o1.start(); o2.start(); this._horn = [o1, o2, g]; } else if (!on && this._horn) { this._horn[0].stop(); this._horn[1].stop(); this._horn = null; } }
  pickup(kind) { const base = kind === 'cash' ? 659 : kind === 'tape' ? 523 : 587; this.chime(base, 0, 0.04, 0.35); this.chime(base * 1.5, 0.07, 0.03, 0.45); }
  cash() { this.chime(784, 0, 0.035, 0.3); this.chime(988, 0.06, 0.03, 0.4); }
  pager() { this.chime(880, 0, 0.03, 0.25); this.chime(660, 0.16, 0.03, 0.35); }
  stepDone() { [523, 659, 784].forEach((f, i) => this.chime(f, i * 0.09, 0.04, 0.5)); }
  passed() { [392, 494, 587, 784].forEach((f, i) => this.chime(f, i * 0.16, 0.05, 1.0)); this._tone('sine', 196, 196, 1.6, 0.06, 0.1); }
  fail() { [392, 349, 311, 262].forEach((f, i) => this.chime(f, i * 0.22, 0.045, 0.8)); }
  sting() { this._tone('sine', 110, 110, 1.6, 0.06); this._tone('sine', 165, 165, 1.4, 0.035, 0.05); this._tone('sine', 55, 45, 1.6, 0.12); }
  explode(vol = 1) { this._tone('sine', 90, 25, 1.2, 0.9 * vol); this._burst('lowpass', 2500, 80, 1.6, 0.9 * vol); }
  thunder() { this._burst('lowpass', 400, 60, 3.5, 0.6); this._tone('sine', 60, 30, 2.5, 0.4, 0.1); }
  hurt() { this._tone('sine', 90, 60, 0.2, 0.18); }
  jump() { this._burst('bandpass', 900, 500, 0.08, 0.05); }
  ambience(dt, s) { // rain + surf loops
    const ctx = this.e.ctx; if (!ctx) return;
    if (!this.rainL) { const mk = (type, f, q) => { const n = this.e.noiseSrc(true), fl = ctx.createBiquadFilter(), g = ctx.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(this.e.fxBus); n.start(); return g; }; this.rainL = mk('bandpass', 1400, 0.4); this.surf = mk('lowpass', 420, 0.5); }
    const t = ctx.currentTime;
    this.rainL.gain.setTargetAtTime(s.rain * (s.inCar ? 0.03 : 0.05), t, 0.8);
    this.surf.gain.setTargetAtTime(Math.max(0, 1 - Math.abs(s.x - 275) / 60) * (0.05 + Math.sin(performance.now() / 1300) * 0.03), t, 0.4);
  }
  blip(f = 880, d = 0.08, v = 0.08) {
    const ctx = this.e.ctx; if (!ctx) return; const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = Math.min(f, 900); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(Math.min(v, 0.05), t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g); g.connect(this.e.fxBus); o.start(t); o.stop(t + d + 0.02);
  }
}
