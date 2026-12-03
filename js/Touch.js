// =============================================================================
// Touch.js — on-screen controls for phones and tablets.
//
// Left thumb: a floating joystick (drives WASD, so it works on foot and in
// every vehicle). Right thumb: drag anywhere empty to look. Buttons feed the
// same key codes the keyboard uses, so the rest of the game needs no changes.
// =============================================================================
export const IS_TOUCH = (() => { try { return matchMedia('(hover: none) and (pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches); } catch (e) { return false; } })();

const CSS = `
#touch{position:fixed;inset:0;z-index:40;pointer-events:none;user-select:none;-webkit-user-select:none;touch-action:none}
#touch .zone{position:absolute;pointer-events:auto;touch-action:none}
#tLeft{left:0;bottom:0;width:42%;height:62%}
#tRight{right:0;top:12%;width:58%;height:88%}
#tStick{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(20,10,40,.25);display:none}
#tKnob{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(255,255,255,.55)}
#touch .tb{position:absolute;pointer-events:auto;touch-action:none;width:60px;height:60px;border-radius:50%;border:2px solid rgba(255,255,255,.5);background:rgba(26,15,46,.45);color:#fff;font:700 13px 'Chakra Petch',sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.05;padding:0;min-height:0}
#touch .tb.on{background:rgba(255,47,143,.65);border-color:#ff2f8f}
#touch .tb.big{width:76px;height:76px;font-size:15px}
#touch .tb.sm{width:46px;height:46px;font-size:10px;border-radius:12px}
#touch .top{position:absolute;top:8px;left:50%;transform:translateX(-50%);display:flex;gap:8px;pointer-events:none}
#touch .top .tb{position:static}
body.inmenu #touch .zone, body.inmenu #touch .tb:not(.keep){display:none}
body.touchui #helpHint{display:none!important}
body.touchui #mapwrap{transform:scale(.62);transform-origin:0 100%}
body.touchui #pager{left:10px;right:auto;top:122px;bottom:auto;transform:scale(.56);transform-origin:0 0}
#start .card{max-height:100vh;overflow:auto}
@media (max-height:500px){body.touchui #mapwrap{transform:scale(.48)}}
`;

export class TouchControls {
  constructor(input) {
    this.input = input; this.aimOn = false;
    document.body.classList.add('touchui');
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const root = document.createElement('div'); root.id = 'touch'; document.body.appendChild(root); this.root = root;
    root.innerHTML = `<div class="zone" id="tLeft"><div id="tStick"><div id="tKnob"></div></div></div><div class="zone" id="tRight"></div><div class="top"></div>`;
    this._stick(root.querySelector('#tLeft'));
    this._look(root.querySelector('#tRight'));
    // right-hand action cluster (positions from the bottom-right corner)
    const B = (label, r, b, opts = {}) => {
      const el = document.createElement('button'); el.className = 'tb' + (opts.cls ? ' ' + opts.cls : ''); el.innerHTML = label; el.style.right = r + 'px'; el.style.bottom = b + 'px'; root.appendChild(el); this._bind(el, opts); return el;
    };
    B('JUMP<br>BRAKE', 14, 14, { hold: 'Space' });
    this.aimBtn = B('AIM', 84, 14, { toggleAim: true });
    B('CAR<br>F', 154, 14, { tap: 'KeyF' });
    B('FIRE', 10, 84, { cls: 'big', fire: true });
    B('RUN<br>NITRO', 94, 90, { hold: 'ShiftLeft' });
    B('USE<br>E', 164, 90, { tap: 'KeyE' });
    B('RELOAD<br>RADIO', 14, 170, { tap: 'KeyR', cls: 'sm' });
    B('GUN', 66, 170, { wheel: 1, cls: 'sm' });
    B('BOMB', 118, 170, { tap: 'KeyG', cls: 'sm' });
    // top strip: menus (stay visible inside menus so they can be closed)
    const top = root.querySelector('.top');
    for (const [label, code] of [['❚❚', 'Escape'], ['MAP', 'KeyM'], ['PHONE', 'KeyC'], ['ITEMS', 'Tab'], ['+HP', 'KeyH'], ['HORN', 'KeyQ']]) {
      const el = document.createElement('button'); el.className = 'tb sm keep'; el.textContent = label; top.appendChild(el); this._bind(el, code === 'KeyQ' ? { hold: code } : { tap: code });
    }
    // keep the joystick/buttons out of the way of menus and the title screen
    const upd = () => { const menu = ['mapview', 'phone', 'shop', 'inv', 'pause'].some(id => document.getElementById(id)?.classList.contains('show')) || document.getElementById('choice')?.classList.contains('show') || !document.body.classList.contains('playing'); document.body.classList.toggle('inmenu', menu); root.style.display = document.body.classList.contains('playing') ? '' : 'none'; };
    setInterval(upd, 200); upd();
  }
  _bind(el, o) {
    const I = this.input;
    const down = (e) => {
      e.preventDefault(); e.stopPropagation(); el.classList.add('on');
      if (o.fire) { I.fire = true; I.firePressed = true; }
      if (o.hold) { I.keys.add(o.hold); I.pressed.add(o.hold); }
      if (o.tap) I.pressed.add(o.tap);
      if (o.wheel) I.wheel += o.wheel;
      if (o.toggleAim) { this.aimOn = !this.aimOn; I.rmb = this.aimOn; }
    };
    const up = (e) => {
      e.preventDefault(); el.classList.toggle('on', !!(o.toggleAim && this.aimOn));
      if (o.fire) I.fire = false;
      if (o.hold) I.keys.delete(o.hold);
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  _stick(zone) {
    const I = this.input, stick = zone.querySelector('#tStick'), knob = zone.querySelector('#tKnob'); let id = null, ox = 0, oy = 0;
    const set = (dx, dy) => {
      const R = 50, L = Math.hypot(dx, dy), k = L > R ? R / L : 1; knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
      const x = dx / R, y = -dy / R;
      for (const [c, on] of [['KeyW', y > 0.35], ['KeyS', y < -0.35], ['KeyD', x > 0.35], ['KeyA', x < -0.35]]) on ? I.keys.add(c) : I.keys.delete(c);
    };
    zone.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; try { zone.setPointerCapture(id); } catch (err) { /* synthetic */ } const r = zone.getBoundingClientRect(); ox = e.clientX; oy = e.clientY; stick.style.left = (ox - r.left) + 'px'; stick.style.top = (oy - r.top) + 'px'; stick.style.display = 'block'; set(0, 0); e.preventDefault(); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e.clientX - ox, e.clientY - oy); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; stick.style.display = 'none'; set(0, 0); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }
  _look(zone) {
    const I = this.input; let id = null, lx = 0, ly = 0;
    zone.addEventListener('pointerdown', (e) => { if (id !== null) return; id = e.pointerId; try { zone.setPointerCapture(id); } catch (err) { /* synthetic */ } lx = e.clientX; ly = e.clientY; e.preventDefault(); });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; I.mouseDX += (e.clientX - lx) * 2.2; I.mouseDY += (e.clientY - ly) * 2.2; lx = e.clientX; ly = e.clientY; });
    const end = (e) => { if (e.pointerId === id) id = null; };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }
}
