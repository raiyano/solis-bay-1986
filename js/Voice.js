// =============================================================================
// Voice.js — spoken dialogue through the browser's Web Speech API.
//
// Each character has a voice profile (pitch, rate, preferred gender/accent).
// We pick the best matching installed system voice, so how natural it sounds
// depends on the player's OS/browser (Chrome and Edge ship the best ones).
// Subtitles always show, so nothing is lost if speech is unavailable.
//
//   voice.say('lu', 'Mateo? They said you were dead.')   → Promise
//   voice.bark('ped', LINES.pedScared, 'scared')        → short ambient line
//   priorities: dialog (story) > bark > radio — higher cancels lower.
// =============================================================================

export const SPEAKERS = {
  mateo:    { name: 'Mateo', color: '#ffffff', pitch: 0.82, rate: 1.0, gender: 'm' },
  lu:       { name: 'Lu', color: '#2ff3ff', pitch: 1.12, rate: 1.03, gender: 'f' },
  benny:    { name: 'Benny', color: '#ffb02e', pitch: 1.2, rate: 1.14, gender: 'm' },
  dex:      { name: 'Dex Calder', color: '#c38bff', pitch: 0.95, rate: 1.06, gender: 'm', accent: 'GB' },
  ocampo:   { name: 'Ocampo', color: '#ff5470', pitch: 0.62, rate: 0.9, gender: 'm' },
  okafor:   { name: 'Marguerite Okafor', color: '#ff9a3c', pitch: 0.92, rate: 0.96, gender: 'f', accent: 'GB' },
  haldane:  { name: 'Det. Haldane', color: '#9fd0ff', pitch: 1.0, rate: 1.05, gender: 'f' },
  skip:     { name: 'Skip', color: '#b8f07a', pitch: 0.75, rate: 0.95, gender: 'm' },
  thug:     { name: 'Gunman', color: '#ff8080', pitch: 0.8, rate: 1.1, gender: 'm' },
  cop:      { name: 'Officer', color: '#7fb0ff', pitch: 0.9, rate: 1.15, gender: 'm' },
  dispatch: { name: 'Dispatch', color: '#7fb0ff', pitch: 1.0, rate: 1.25, gender: 'f', volume: 0.7 },
  ped:      { name: 'Bystander', color: '#dddddd', pitch: 1.1, rate: 1.15, gender: 'any' },
  pedF:     { name: 'Bystander', color: '#dddddd', pitch: 1.25, rate: 1.15, gender: 'f' },
  lark:     { name: 'Vincent Lark, WBAY', color: '#ffd36b', pitch: 1.0, rate: 1.08, gender: 'm', volume: 0.85 },
  narrator: { name: '', color: '#ffd2ea', pitch: 0.9, rate: 0.98, gender: 'm' },
};

export const LINES = {
  pedScared: ['Oh my God!', 'Somebody call the cops!', '¡Ay, Dios mío!', 'Run!', 'He has a gun!', 'Not again, man!', 'Help! Help!'],
  pedHit: ['Watch where you\'re driving!', 'Hey! Are you crazy?', 'My hip!', 'Learn to drive, pal!'],
  pedFan: ['Hey, it\'s Vega! Love the suit.', 'Mister Vega, my cousin says hi.', 'That\'s him, the guy from the news!', 'Respect, man.'],
  pedHandsUp: ['Don\'t shoot! Please!', 'Take whatever you want!', 'I didn\'t see nothing!'],
  pedCalling: ['Police? There\'s a man with a gun!', 'Yes, operator, I saw everything!'],
  pedBump: ['Excuse you.', 'Nice suit, jerk.', 'Hey, watch it!', 'Do I know you?'],
  copFreeze: ['Freeze! Police!', 'Hands where I can see them!', 'Get on the ground!', 'Drop the weapon!', 'Solis Bay P D, stop right there!'],
  dispatch: ['All units, suspect in a white suit, last seen heading for Ocean Drive.', 'Shots fired, requesting backup.', 'Air unit is up, air unit is up.', 'Suspect vehicle is a white wedge coupe.', 'All units, be advised, suspect is armed.'],
  thug: ['There he is!', 'Ocampo wants him dead!', 'Light him up!', 'You should have stayed in the water, Vega!', 'Flank him!', 'Reloading!'],
  thugHurt: ['Argh!', 'I\'m hit!', 'Cover me!'],
};

export class Voice {
  constructor(subEl) {
    this.sub = subEl; this.ok = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
    this.enabled = true; this.volume = 1; this.subtitles = true; this.voices = []; this.cur = null; this.cd = {}; this.subT = 0;
    if (this.ok) { const load = () => { this.voices = speechSynthesis.getVoices() || []; this._cache = {}; }; load(); speechSynthesis.addEventListener?.('voiceschanged', load); }
  }
  // Choose an installed voice that matches the profile (cached per speaker id).
  _voiceFor(id) {
    if (!this.voices.length) return null; this._cache = this._cache || {}; if (this._cache[id] !== undefined) return this._cache[id];
    const p = SPEAKERS[id] || SPEAKERS.ped, en = this.voices.filter(v => /^en/i.test(v.lang));
    const fem = /female|samantha|victoria|karen|zira|susan|moira|tessa|fiona|serena|aria|jenny|libby|sonia|hazel|allison|ava|google uk english female|google us english/i;
    const male = /male|daniel|alex|david|fred|mark|guy|ryan|george|thomas|arthur|google uk english male|aaron|tom/i;
    let pool = en.length ? en : this.voices;
    if (p.accent === 'GB') { const gb = pool.filter(v => /GB|UK/i.test(v.lang + v.name)); if (gb.length) pool = gb; }
    let cand = p.gender === 'f' ? pool.filter(v => fem.test(v.name) && !/\bmale\b/i.test(v.name.replace(/female/i, ''))) : p.gender === 'm' ? pool.filter(v => male.test(v.name) && !/female/i.test(v.name)) : pool;
    if (!cand.length) cand = pool;
    // prefer neural / natural voices when the platform has them
    cand.sort((a, b) => (/natural|neural|online|premium|enhanced/i.test(b.name) ? 1 : 0) - (/natural|neural|online|premium|enhanced/i.test(a.name) ? 1 : 0));
    const v = cand[Math.abs(hash(id)) % Math.min(cand.length, 3)] || cand[0];
    return (this._cache[id] = v);
  }
  get speaking() { return this.ok && speechSynthesis.speaking; }
  stop() { if (this.ok) speechSynthesis.cancel(); this.cur = null; this._hideSub(); }
  _showSub(id, text) {
    if (!this.subtitles || !this.sub) return; const p = SPEAKERS[id] || SPEAKERS.ped;
    this.sub.innerHTML = ''; if (p.name) { const n = document.createElement('b'); n.textContent = p.name + ': '; n.style.color = p.color; this.sub.appendChild(n); }
    this.sub.appendChild(document.createTextNode(text)); this.sub.classList.add('show');
  }
  _hideSub() { this.sub?.classList.remove('show'); }
  // Speak a line. Resolves when finished (or after a reading-time estimate).
  say(id, text, prio = 'dialog') {
    const rank = { radio: 0, bark: 1, dialog: 2 };
    if (this.cur && rank[this.cur] > rank[prio]) return Promise.resolve(false);
    if (this.cur && this.ok) speechSynthesis.cancel();
    this.cur = prio;
    if (prio !== 'radio') this._showSub(id, text);
    const est = 900 + text.length * 62;
    return new Promise((res) => {
      let done = false; const fin = () => { if (done) return; done = true; if (this.cur === prio) { this.cur = null; if (prio !== 'radio') this._hideSub(); } res(true); };
      if (!this.ok || !this.enabled || this.volume <= 0) { setTimeout(fin, est); return; }
      const p = SPEAKERS[id] || SPEAKERS.ped, u = new SpeechSynthesisUtterance(text);
      const v = this._voiceFor(id); if (v) u.voice = v;
      u.pitch = p.pitch; u.rate = p.rate; u.volume = (p.volume ?? 1) * this.volume; u.lang = v?.lang || 'en-US';
      u.onend = fin; u.onerror = fin; setTimeout(fin, est * 2.2 + 2000); // safety net
      try { speechSynthesis.speak(u); } catch (e) { setTimeout(fin, est); }
    });
  }
  // Short ambient line with a per-key cooldown so the street doesn't babble.
  bark(id, lines, key = id, cooldown = 6) {
    const now = performance.now() / 1000; if ((this.cd[key] || 0) > now || this.cur === 'dialog') return;
    this.cd[key] = now + cooldown; this.say(id, lines[Math.floor(Math.random() * lines.length)], 'bark');
  }
}
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }
