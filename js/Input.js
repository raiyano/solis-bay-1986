// =============================================================================
// Input.js — keyboard, mouse and gamepad, merged into one interface.
//
// Keyboard/mouse: pointer lock when the page allows it (click the game);
// otherwise hold the right mouse button to look. Gamepad (Xbox layout):
//   left stick move/steer · right stick camera · RT shoot/accelerate
//   LT aim/brake · A jump/handbrake · B sprint/nitrous · Y enter/exit car
//   X reload · LB/RB switch weapon · D-pad up interact · View radio · Menu pause
// =============================================================================
export class Input {
  constructor(dom) {
    this.dom = dom; this.keys = new Set(); this.pressed = new Set();
    this.mouseDX = 0; this.mouseDY = 0; this.fire = false; this.firePressed = false; this.rmb = false; this.locked = false; this.wheel = 0;
    this.gp = null; this._gpPrev = {};
    addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (e.repeat) return; this.keys.add(e.code); this.pressed.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fire = false; this.rmb = false; });
    dom.addEventListener('mousedown', (e) => { if (e.button === 0) { this.fire = true; this.firePressed = true; } if (e.button === 2) this.rmb = true; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.fire = false; if (e.button === 2) this.rmb = false; });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    addEventListener('mousemove', (e) => { if (this.locked || this.rmb) { this.mouseDX += e.movementX || 0; this.mouseDY += e.movementY || 0; } });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === dom; this.onLockChange?.(this.locked); });
  }
  requestLock() { try { const p = this.dom.requestPointerLock?.(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* sandboxed: RMB-drag fallback */ } }
  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  axis(neg, pos) {
    let v = (this.keys.has(pos) ? 1 : 0) - (this.keys.has(neg) ? 1 : 0);
    if (this.gp) { if (neg === 'KeyA') v += this.gp.lx; if (neg === 'KeyS') v -= this.gp.ly; }
    // touch: analog stick, or tilt steering while in a vehicle
    if (neg === 'KeyA') v += this.tiltX != null ? this.tiltX : (this.tx || 0); if (neg === 'KeyS' && !this.keys.has('KeyW') && !this.keys.has('KeyS')) v += this.ty || 0;
    return Math.max(-1, Math.min(1, v));
  }
  // Poll the first connected gamepad once per frame.
  poll(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; const p = pads && [...pads].find(Boolean);
    if (!p) { this.gp = null; this.gpAim = this.gpSprint = this.gpJump = this.gpEnter = false; this.gpThrottle = this.gpBrake = 0; return; }
    const dz = (v) => Math.abs(v) < 0.15 ? 0 : v, b = (i) => !!p.buttons[i]?.pressed, val = (i) => p.buttons[i]?.value || 0;
    const edge = (i) => { const now = b(i), was = this._gpPrev[i]; this._gpPrev[i] = now; return now && !was; };
    this.gp = { lx: dz(p.axes[0]), ly: dz(p.axes[1]) };
    const rx = dz(p.axes[2] || 0), ry = dz(p.axes[3] || 0);
    this.mouseDX += rx * 900 * dt; this.mouseDY += ry * 600 * dt;
    this.gpThrottle = val(7); this.gpBrake = val(6);
    this.gpAim = val(6) > 0.4; this.gpAimCar = b(4) && b(5);
    if (val(7) > 0.5) { if (!this.fire) this.firePressed = true; this.fire = true; this._gpFire = true; } else if (this._gpFire) { this.fire = false; this._gpFire = false; }
    this.gpJump = edge(0); this.gpHandbrake = b(0); this.gpSprint = b(1); this.gpNitro = b(1); this.gpEnter = edge(3);
    if (edge(2)) this.pressed.add('KeyR'); if (edge(12)) this.pressed.add('KeyE');
    if (edge(4)) this.wheel -= 1; if (edge(5)) this.wheel += 1;
    if (edge(8)) this.pressed.add('KeyQ'); if (edge(9)) this.pressed.add('Escape'); if (edge(13)) this.pressed.add('KeyG'); if (edge(14)) this.pressed.add('KeyC'); if (edge(15)) this.pressed.add('KeyM');
  }
  endFrame() { this.pressed.clear(); this.mouseDX = 0; this.mouseDY = 0; this.firePressed = false; this.wheel = 0; }
}
