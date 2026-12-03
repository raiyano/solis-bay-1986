// =============================================================================
// Touch.js — on-screen controls for phones and tablets.
//
// Left thumb: a floating analog joystick (walk speed follows how far you push,
// push past the ring to sprint). Right thumb: drag anywhere empty to look.
// The button cluster changes with what you are doing (on foot, car, boat,
// helicopter, plane, parachute). Buttons feed the same key codes the keyboard
// uses, so the rest of the game needs very few changes.
// Also here: fullscreen helpers, the home-screen install hint, touch settings,
// vibration and optional tilt steering.
// =============================================================================
export const IS_TOUCH = (() => { try { return matchMedia('(hover: none) and (pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches); } catch (e) { return false; } })();
export const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const IS_STANDALONE = (() => { try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true; } catch (e) { return false; } })();

// ---- fullscreen ---------------------------------------------------------------
const FS_OK = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const FS_EL = () => document.fullscreenElement || document.webkitFullscreenElement;
export function enterFullscreen() {
  if (!FS_OK() || FS_EL()) return;
  const d = document.documentElement;
  try { const p = d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen?.(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed here */ }
}
export function toggleFullscreen() {
  if (FS_EL()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* ignore */ } } else enterFullscreen();
}

// ---- touch preferences (saved on the device) -----------------------------------
const TP_KEY = 'solisbay.touch.v1';
const TP_DEF = { size: 1, look: 1, lefty: false, haptics: true, autoRun: true, tilt: false };
function loadTP() { try { return { ...TP_DEF, ...(JSON.parse(localStorage.getItem(TP_KEY)) || {}) }; } catch (e) { return { ...TP_DEF }; } }
function saveTP(p) { try { localStorage.setItem(TP_KEY, JSON.stringify(p)); } catch (e) { /* private mode */ } }
export function buzz(ms) { if (!TOUCH_PREFS.haptics) return; try { navigator.vibrate?.(ms); } catch (e) { /* iOS has no vibrate */ } }
export const TOUCH_PREFS = loadTP();

const CSS = `
#touch{position:fixed;inset:0;z-index:40;pointer-events:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:none}
#touch .zone{position:absolute;pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent}
#tRight{inset:0}
#tLeft{left:0;bottom:0;width:44%;height:66%}
body.lefty #tLeft{left:auto;right:0}
#tStick{position:absolute;width:128px;height:128px;margin:-64px 0 0 -64px;border-radius:50%;border:2px solid rgba(255,255,255,.4);background:radial-gradient(circle,rgba(255,255,255,.06),rgba(20,10,40,.32));display:none;box-shadow:0 0 0 6px rgba(255,255,255,.05)}
#tKnob{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;background:rgba(255,255,255,.75);box-shadow:0 4px 14px rgba(0,0,0,.35);transition:background .15s}
#tStick.run{border-color:#ff2f8f}#tStick.run #tKnob{background:#ff5fa8}
#tGhost{position:absolute;left:calc(env(safe-area-inset-left,0px) + 70px);bottom:calc(env(safe-area-inset-bottom,0px) + 70px);width:96px;height:96px;margin:-48px 0 0 -48px;border-radius:50%;border:2px dashed rgba(255,255,255,.22);pointer-events:none;transform:translate(0,48px)}
body.lefty #tGhost{left:auto;right:calc(env(safe-area-inset-right,0px) + 22px)}
#tCluster{position:absolute;right:env(safe-area-inset-right,0px);bottom:env(safe-area-inset-bottom,0px);width:0;height:0;transform:scale(var(--bs,1));transform-origin:100% 100%}
body.lefty #tCluster{right:auto;left:env(safe-area-inset-left,0px);transform-origin:0 100%}
#touch .tb{position:absolute;pointer-events:auto;touch-action:none;width:54px;height:54px;border-radius:50%;border:1.5px solid rgba(255,255,255,.45);background:rgba(22,14,40,.42);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:#fff;font:700 11px/1.05 Outfit,'Chakra Petch',system-ui,sans-serif;letter-spacing:.04em;display:flex;align-items:center;justify-content:center;text-align:center;padding:0;min-height:0;box-shadow:0 4px 14px rgba(0,0,0,.25);transition:background .12s,transform .08s,opacity .2s;-webkit-tap-highlight-color:transparent}
#touch .tb.on{background:rgba(255,47,143,.7);border-color:#ff8cc3;transform:scale(.94)}
#touch .tb.big{width:72px;height:72px;font-size:14px;border-width:2px}
#touch .tb.sm{width:40px;height:40px;font-size:9px;border-radius:12px}
#touch .tb.hide{display:none}
#touch .tb.glow{border-color:#ffd36b;background:rgba(255,190,60,.45);animation:tpulse 1s ease-in-out infinite}
@keyframes tpulse{50%{box-shadow:0 0 0 8px rgba(255,211,107,.18),0 4px 14px rgba(0,0,0,.25)}}
#touch .top{position:absolute;top:calc(env(safe-area-inset-top,0px) + 8px);left:50%;transform:translateX(-50%);display:flex;gap:7px;pointer-events:none}
#touch .top .tb{position:static;width:46px;height:34px;font-size:10px;border-radius:11px}
body.inmenu #touch .zone,body.inmenu #touch #tGhost,body.inmenu #touch .tb:not(.keep){display:none}
body.touchui #helpHint,body.touchui #pause .ctl{display:none!important}
body.touchui #mapwrap{transform:scale(.62);transform-origin:0 100%;pointer-events:auto;cursor:pointer;left:calc(env(safe-area-inset-left,0px) + 14px)}
body.touchui #prompt{pointer-events:auto;cursor:pointer}
body.touchui #prompt:not(:empty)::after{content:'TAP';margin-left:10px;font-size:10px;letter-spacing:.12em;padding:2px 6px;border-radius:6px;background:rgba(255,211,107,.85);color:#1b1030;vertical-align:middle}
body.touchui #pager{left:calc(env(safe-area-inset-left,0px) + 10px);right:auto;top:calc(env(safe-area-inset-top,0px) + 122px);bottom:auto;transform:scale(.56);transform-origin:0 0}
body.touchui #weapon{left:calc(env(safe-area-inset-left,0px) + 14px)}
body.touchui #wanted{right:calc(env(safe-area-inset-right,0px) + 14px)}
#start .card{max-height:calc(100dvh - 24px);overflow:auto;-webkit-overflow-scrolling:touch}
@media (max-height:500px){body.touchui #mapwrap{transform:scale(.48)}}
body.touchui #speedo,body.touchui #speedo.show{right:auto;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 6px);transform:translateX(-50%) scale(.7);transform-origin:50% 100%}
body.touchui #speedo:not(.show){opacity:0}
body.touchui #radio:not(.show){opacity:0;pointer-events:none}
body.touchui #radio{top:calc(env(safe-area-inset-top,0px) + 58px)}
@media (orientation:landscape){body.touchui.lefty #mapwrap{left:auto;right:calc(env(safe-area-inset-right,0px) + 14px);transform-origin:100% 100%}}
/* ---- portrait phones ---- */
@media (orientation:portrait){
  #tLeft{width:52%;height:42%}
  #touch .top{flex-direction:column;left:auto;right:calc(env(safe-area-inset-right,0px) + 8px);top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 47%);transform:none}
  body.lefty #touch .top{right:auto;left:calc(env(safe-area-inset-left,0px) + 8px)}
  #touch .top .tb{width:44px;height:32px}
  body.inmenu #touch .top,body.inmenu.lefty #touch .top{flex-direction:row;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 8px);left:50%;right:auto;transform:translateX(-50%)}
  body.touchui .panel{max-height:calc(100dvh - 70px)}
  body.touchui #weapon{transform:scale(.68);transform-origin:0 0}
  body.touchui #wanted{transform:scale(.68);transform-origin:100% 0}
  body.touchui #mapwrap{transform:scale(.5);transform-origin:0 0;top:calc(env(safe-area-inset-top,0px) + 92px);bottom:auto!important}
  body.touchui #pager{top:calc(env(safe-area-inset-top,0px) + 184px);transform:scale(.5)}
  body.touchui #toast{top:calc(env(safe-area-inset-top,0px) + 34%)!important;font-size:14px;max-width:72vw}
  body.touchui #prompt{bottom:calc(46% + 10px)!important;font-size:14px;max-width:92vw}
  body.touchui #speedo,body.touchui #speedo.show{left:calc(env(safe-area-inset-left,0px) + 10px);bottom:calc(env(safe-area-inset-bottom,0px) + 46%);transform:scale(.6);transform-origin:0 100%}
  body.touchui #radio{top:calc(env(safe-area-inset-top,0px) + 96px)}
  body.touchui #objective{top:calc(env(safe-area-inset-top,0px) + 120px)!important;font-size:13px;max-width:60vw}
  body.touchui #radio{transform:translate(-50%,0) scale(.78);transform-origin:50% 0}
  body.touchui #district{bottom:calc(46% + 60px)!important}
  body.touchui #subs{bottom:calc(46% + 50px)!important;font-size:14px!important}
}
/* ---- touch settings + install hint ---- */
.tset{display:contents}
.tset h3{grid-column:1/-1;margin:10px 0 0;font:700 12px var(--ui,system-ui);letter-spacing:.14em;text-transform:uppercase;opacity:.8}
#mobileTip{position:fixed;z-index:8;top:calc(env(safe-area-inset-top,0px) + 10px);left:50%;transform:translateX(-50%);width:min(92vw,520px);box-sizing:border-box;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);padding:10px 14px;border-radius:14px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.22);font:500 14px/1.4 var(--ui,system-ui);display:flex;gap:10px;align-items:center;text-align:left}
#mobileTip b{color:#ffd36b}
#mobileTip button{margin-left:auto;flex:none;padding:8px 12px;font-size:13px}
#mobileTip .x{background:none;border:0;color:#fff;opacity:.7;font-size:18px;padding:4px 6px}
#tLock{position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border:2px solid #ff2f8f;border-radius:50%;pointer-events:none;display:none;z-index:39;box-shadow:0 0 12px rgba(255,47,143,.6);transition:transform .08s}
#tLock::before,#tLock::after{content:'';position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#ff2f8f}
#rotateTip{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);transform:translateX(-50%);z-index:41;padding:6px 12px;border-radius:999px;background:rgba(18,10,36,.7);font:500 12px var(--ui,system-ui);color:#fff;opacity:0;pointer-events:none;transition:opacity .4s}
`;

// Layout per mode: [label, right, bottom, opts]. Positions are from the corner.
const LAYOUT = {
  foot:  { A: 'JUMP', B: 'SPRINT', F: 'CAR', R: 'RELOAD', show: ['fire', 'aim', 'gun', 'bomb', 'r', 'f', 'b', 'heal'] },
  car:   { A: 'BRAKE', B: 'NITRO', F: 'EXIT', R: 'RADIO', show: ['fire', 'horn', 'r', 'f', 'b'] },
  moto:  { A: 'BRAKE', B: 'NITRO', F: 'EXIT', R: 'RADIO', show: ['horn', 'r', 'f', 'b'] },
  boat:  { A: 'BRAKE', B: 'BOOST', F: 'EXIT', R: 'RADIO', show: ['horn', 'r', 'f', 'b'] },
  heli:  { A: 'UP', B: 'DOWN', F: 'EXIT', R: 'RADIO', show: ['r', 'f', 'b'] },
  plane: { A: 'CLIMB', B: 'DIVE', F: 'BAIL', R: 'RADIO', show: ['r', 'f', 'b'] },
  chute: { A: 'OPEN', B: '', F: '', R: '', show: [] },
};

export class TouchControls {
  constructor(input, game) {
    this.input = input; this.game = game; this.aimOn = false; this.prefs = TOUCH_PREFS; this.mode = '';
    document.body.classList.add('touchui');
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const root = document.createElement('div'); root.id = 'touch'; document.body.appendChild(root); this.root = root;
    root.innerHTML = `<div id="tLock"></div><div class="zone" id="tRight"></div><div class="zone" id="tLeft"><div id="tGhost"></div><div id="tStick"><div id="tKnob"></div></div></div><div id="tCluster"></div><div class="top"></div>`;
    this._stick(root.querySelector('#tLeft'));
    this._look(root.querySelector('#tRight'));
    const cl = root.querySelector('#tCluster'); this.cluster = cl;
    const B = (key, r, b, opts = {}) => {
      const el = document.createElement('button'); el.className = 'tb' + (opts.cls ? ' ' + opts.cls : ''); el.dataset.r = r; el.dataset.b = b; el.dataset.k = key; cl.appendChild(el); this._bind(el, opts); return el;
    };
    this.btn = {
      a: B('a', 12, 12, { hold: 'Space' }),
      aim: B('aim', 74, 12, { toggleAim: true }),
      f: B('f', 136, 12, { tap: 'KeyF' }),
      fire: B('fire', 8, 74, { cls: 'big', fire: true }),
      b: B('b', 88, 80, { hold: 'ShiftLeft' }),
      use: B('use', 150, 80, { tap: 'KeyE' }),
      r: B('r', 12, 156, { tap: 'KeyR', cls: 'sm' }),
      gun: B('gun', 58, 156, { wheel: 1, cls: 'sm' }),
      bomb: B('bomb', 104, 156, { tap: 'KeyG', cls: 'sm' }),
      heal: B('heal', 150, 156, { tap: 'KeyH', cls: 'sm' }),
      horn: B('horn', 74, 12, { hold: 'KeyQ' }),
    };
    this.btn.aim.textContent = 'LOCK'; this.btn.heal.textContent = '+HP'; this.btn.fire.textContent = 'FIRE'; this.btn.use.textContent = 'USE'; this.btn.gun.textContent = 'GUN'; this.btn.bomb.textContent = 'BOMB'; this.btn.horn.textContent = 'HORN';
    this._place();
    // top strip: menus (stay visible inside menus so they can be closed)
    const top = root.querySelector('.top');
    const tops = [['❚❚', 'Escape'], ['MAP', 'KeyM'], ['PHONE', 'KeyC'], ['BAG', 'Tab']];
    for (const [label, code] of tops) { const el = document.createElement('button'); el.className = 'tb sm keep'; el.textContent = label; top.appendChild(el); this._bind(el, { tap: code }); }
    if (FS_OK() && !IS_STANDALONE) { const pb = document.querySelector('#pause .pbtns'); if (pb) { const el = document.createElement('button'); el.className = 'alt'; el.textContent = 'Fullscreen on / off'; pb.prepend(el); el.addEventListener('click', () => toggleFullscreen()); } }
    // tap the on-screen prompt to do it; tap the minimap to open the map
    const prompt = document.getElementById('prompt');
    prompt?.addEventListener('pointerdown', (e) => { const t = prompt.textContent.trim(); const m = /^([A-Z])\s/.exec(t); if (!m) return; e.preventDefault(); input.pressed.add('Key' + m[1]); buzz(8); });
    document.getElementById('mapwrap')?.addEventListener('pointerdown', (e) => { if (!document.body.classList.contains('playing')) return; e.preventDefault(); input.pressed.add('KeyM'); });
    // stop iOS pinch / double-tap zoom and rubber-banding during play
    for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if (!document.body.classList.contains('playing')) return; if (e.target.closest?.('.panel,#phone,#mapview,#shop,#inv,#pause,#choice')) return; e.preventDefault(); }, { passive: false });
    // the audio context can be suspended by the OS (calls, lock screen); wake it on touch
    addEventListener('pointerdown', () => { const c = game?.audio?.ctx; if (c && c.state !== 'running') c.resume?.(); }, true);
    this._tilt();
    let lastHp = null;
    const upd = () => {
      const g = this.game, playing = document.body.classList.contains('playing');
      const menu = ['mapview', 'phone', 'shop', 'inv', 'pause'].some(id => document.getElementById(id)?.classList.contains('show')) || document.getElementById('choice')?.classList.contains('show') || !playing || document.body.classList.contains('photo');
      document.body.classList.toggle('inmenu', menu); root.style.display = playing ? '' : 'none';
      if (!g?.player) return;
      const P = g.player, v = P.vehicle;
      const mode = v ? (v.isHeli ? 'heli' : v.kind === 'plane' ? 'plane' : v.kind === 'boat' ? 'boat' : v.isMoto ? 'moto' : 'car') : P.chute === 'fall' ? 'chute' : 'foot';
      if (mode !== this.mode) this._setMode(mode);
      const hasPrompt = !!(document.getElementById('prompt')?.textContent.trim());
      this.btn.use.classList.toggle('glow', hasPrompt);
      if (mode === 'plane' || mode === 'heli') this.btn.f.textContent = (v.alt || 0) > 25 ? 'BAIL' : 'EXIT';
      this.btn.heal.classList.toggle('hide', !(mode !== 'chute' && P.health < P.maxHealth * 0.7 && (g.inv?.medkit || 0) > 0 && !P.dead));
      if (lastHp !== null && P.health < lastHp - 2) buzz(P.health <= 0 ? 220 : 35);
      lastHp = P.health;
      if (!v && !this.fireHeld && this.aimOn !== !!this.input.rmb) this.input.rmb = this.aimOn;
    };
    setInterval(upd, 120); upd();
  }
  _setMode(mode) {
    this.mode = mode; const L = LAYOUT[mode], b = this.btn;
    if (mode !== 'foot' && this.aimOn) { this.aimOn = false; this.input.rmb = false; b.aim.classList.remove('on'); }
    b.a.textContent = L.A; b.b.textContent = L.B; b.f.textContent = L.F; b.r.textContent = L.R;
    for (const k of ['fire', 'aim', 'gun', 'bomb', 'r', 'f', 'b', 'horn']) b[k].classList.toggle('hide', !L.show.includes(k));
    b.fire.textContent = mode === 'foot' ? 'FIRE' : 'SHOOT';
  }
  // place the cluster buttons (mirrored for left-handed play) and apply the size setting
  _place() {
    const lefty = this.prefs.lefty; document.body.classList.toggle('lefty', lefty);
    this.cluster.style.setProperty('--bs', this.prefs.size);
    for (const el of this.cluster.children) { el.style.bottom = el.dataset.b + 'px'; if (lefty) { el.style.left = el.dataset.r + 'px'; el.style.right = ''; } else { el.style.right = el.dataset.r + 'px'; el.style.left = ''; } }
  }
  setPref(k, v) { this.prefs[k] = v; saveTP(this.prefs); if (k === 'size' || k === 'lefty') this._place(); }
  _bind(el, o) {
    const I = this.input;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation(); el.classList.add('on');
      if (o.fire) { I.fire = true; I.firePressed = true; buzz(10); I.rmb = true; this.fireHeld = true; }
      if (o.hold) { I.keys.add(o.hold); I.pressed.add(o.hold); }
      if (o.tap) I.pressed.add(o.tap);
      if (o.wheel) I.wheel += o.wheel;
      if (o.toggleAim) { this.aimOn = !this.aimOn; I.rmb = this.aimOn; }
    };
    const up = (e) => {
      e.preventDefault(); el.classList.toggle('on', !!(o.toggleAim && this.aimOn));
      if (o.fire) { I.fire = false; this.fireHeld = false; I.rmb = this.mode === 'foot' && this.aimOn; }
      if (o.hold) I.keys.delete(o.hold);
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  // Analog stick: sets input.tx / input.ty (-1..1). Cars read throttle and brake
  // from it too. Pushing well past the ring sprints on foot.
  _stick(zone) {
    const I = this.input, stick = zone.querySelector('#tStick'), knob = zone.querySelector('#tKnob'), ghost = zone.querySelector('#tGhost'); let id = null, ox = 0, oy = 0;
    const set = (dx, dy) => {
      const R = 52, L = Math.hypot(dx, dy), k = L > R ? R / L : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
      let x = dx * k / R, y = -dy * k / R; const m = Math.hypot(x, y);
      if (m < 0.12) { x = 0; y = 0; } // dead zone
      I.tx = x; I.ty = y;
      I.tThrottle = Math.max(0, Math.min(1, (y - 0.15) / 0.55)); I.tBrake = Math.max(0, Math.min(1, (-y - 0.25) / 0.5));
      // digital keys for code that reads them (heli tilt, menus)
      for (const [c, on] of [['KeyW', y > 0.5], ['KeyS', y < -0.5]]) on ? I.keys.add(c) : I.keys.delete(c);
      const run = this.prefs.autoRun && L > R * 1.35 && this.mode === 'foot'; I.tSprint = run; stick.classList.toggle('run', run);
    };
    zone.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; try { zone.setPointerCapture(id); } catch (err) { /* synthetic */ } const r = zone.getBoundingClientRect(); ox = e.clientX; oy = e.clientY; stick.style.left = (ox - r.left) + 'px'; stick.style.top = (oy - r.top) + 'px'; stick.style.display = 'block'; ghost.style.display = 'none'; set(0, 0); e.preventDefault(); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e.clientX - ox, e.clientY - oy); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; stick.style.display = 'none'; ghost.style.display = ''; set(0, 0); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }
  _look(zone) {
    const I = this.input; let id = null, lx = 0, ly = 0;
    zone.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; try { zone.setPointerCapture(id); } catch (err) { /* synthetic */ } lx = e.clientX; ly = e.clientY; e.preventDefault(); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const k = 2.2 * this.prefs.look * (this.aimOn ? 0.6 : 1); I.mouseDX += (e.clientX - lx) * k; I.mouseDY += (e.clientY - ly) * k; this.swipe = (this.swipe || 0) + Math.abs(e.clientX - lx); lx = e.clientX; ly = e.clientY; });
    const end = (e) => { if (e.pointerId === id) id = null; };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }
  // Optional tilt steering for vehicles (phone held in landscape like a wheel).
  _tilt() {
    this.tiltSteer = 0;
    addEventListener('deviceorientation', (e) => {
      if (!this.prefs.tilt || e.beta == null) return;
      const ang = (screen.orientation?.angle ?? window.orientation ?? 0);
      let t = ang === 90 ? e.beta : ang === -90 || ang === 270 ? -e.beta : e.gamma; // left/right tilt in the current orientation
      this.tiltSteer = Math.max(-1, Math.min(1, (t || 0) / 28));
    });
  }
  async enableTilt(on) {
    if (on && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      try { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') on = false; } catch (e) { on = false; }
    }
    this.setPref('tilt', on); return on;
  }
  // per-frame: tilt overrides the stick's steering while driving
  frame() {
    const I = this.input, g = this.game, L = g?.weapons?.lock, el = this.lockEl || (this.lockEl = document.getElementById('tLock'));
    if (L && !L.dead && g.camera) {
      const p = this._v || (this._v = g.camera.position.clone()); p.set(L.pos.x, L.pos.y + 1.25, L.pos.z).project(g.camera);
      if (p.z < 1) { el.style.display = 'block'; el.style.left = ((p.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - p.y) / 2 * innerHeight) + 'px'; } else el.style.display = 'none';
    } else if (el) el.style.display = 'none';
    if (this.prefs.tilt && this.mode !== 'foot' && this.mode !== 'chute') I.tiltX = this.tiltSteer; else I.tiltX = null;
  }
  // Touch section for the pause menu.
  settingsHTML() {
    const p = this.prefs;
    return `<div class="tset"><h3>Touch controls</h3>
<label for="tpSize">Button size</label><input id="tpSize" type="range" min="0.8" max="1.3" step="0.05" value="${p.size}">
<label for="tpLook">Look speed</label><input id="tpLook" type="range" min="0.4" max="2.2" step="0.05" value="${p.look}">
<label for="tpLefty">Left-handed layout</label><input id="tpLefty" type="checkbox" ${p.lefty ? 'checked' : ''}>
<label for="tpRun">Push stick to the edge to sprint</label><input id="tpRun" type="checkbox" ${p.autoRun ? 'checked' : ''}>
<label for="tpTilt">Tilt phone to steer vehicles</label><input id="tpTilt" type="checkbox" ${p.tilt ? 'checked' : ''}>
<label for="tpHap">Vibration (Android)</label><input id="tpHap" type="checkbox" ${p.haptics ? 'checked' : ''}></div>`;
  }
  bindSettings() {
    const $ = (id) => document.getElementById(id);
    $('tpSize')?.addEventListener('input', (e) => this.setPref('size', +e.target.value));
    $('tpLook')?.addEventListener('input', (e) => this.setPref('look', +e.target.value));
    $('tpLefty')?.addEventListener('change', (e) => this.setPref('lefty', e.target.checked));
    $('tpRun')?.addEventListener('change', (e) => this.setPref('autoRun', e.target.checked));
    $('tpHap')?.addEventListener('change', (e) => { this.setPref('haptics', e.target.checked); buzz(30); });
    $('tpTilt')?.addEventListener('change', async (e) => { e.target.checked = await this.enableTilt(e.target.checked); });
  }
}

// Start-screen tip: on iPhone, explain Add to Home Screen (Safari cannot hide its
// bars for a web page); on Android/Chrome, offer the install prompt.
export function mobileStartTip() {
  if (!IS_TOUCH || IS_STANDALONE) return;
  const card = document.getElementById('start'); if (!card) return;
  try { if (localStorage.getItem('solisbay.tip.closed')) return; } catch (e) { /* ignore */ }
  const tip = document.createElement('div'); tip.id = 'mobileTip';
  const close = () => { tip.remove(); try { localStorage.setItem('solisbay.tip.closed', '1'); } catch (e) { /* ignore */ } };
  if (IS_IOS) {
    tip.innerHTML = `<span>For <b>true fullscreen</b> on iPhone: tap <b>Share</b> <span aria-hidden="true">⎙</span> then <b>Add to Home Screen</b>, and play from the new icon.</span><button class="x" aria-label="Close">✕</button>`;
    card.appendChild(tip); tip.querySelector('.x').onclick = close;
  } else {
    let deferred = null;
    tip.innerHTML = `<span>The game goes <b>fullscreen</b> when you press play. You can also install it as an app.</span><button class="alt" hidden>Install</button><button class="x" aria-label="Close">✕</button>`;
    card.appendChild(tip); tip.querySelector('.x').onclick = close;
    const ib = tip.querySelector('button.alt');
    addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; ib.hidden = false; });
    ib.onclick = async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (e) { /* ignore */ } deferred = null; close(); };
  }
}
