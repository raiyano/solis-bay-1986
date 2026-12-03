// =============================================================================
// Effects.js — pooled particles (tyre smoke, nitrous flame, damage smoke,
// sparks, muzzle flash) and bullet tracers. One draw call per system.
// =============================================================================
import * as THREE from 'three';

const VERT = `
attribute vec4 aColor; attribute float aSize; varying vec4 vColor;
void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = aSize * (600.0 / -mv.z); gl_Position = projectionMatrix * mv; }`;
const FRAG = `
varying vec4 vColor;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vColor.rgb, vColor.a * a); }`;

class ParticleSystem {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0; this.p = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    this.points.frustumCulled = false; this.points.renderOrder = 3; scene.add(this.points);
  }
  // o: {x,y,z, vx,vy,vz, life, size, grow, r,g,b,a, drag, lift}
  emit(o) { if (this.p.length >= this.max) this.p.shift(); this.p.push({ age: 0, drag: 1.5, lift: 0, grow: 1, ...o }); }
  update(dt) {
    const P = this.p; let w = 0;
    for (let i = 0; i < P.length; i++) {
      const q = P[i]; q.age += dt; if (q.age >= q.life) continue;
      const k = Math.exp(-q.drag * dt); q.vx *= k; q.vy = q.vy * k + q.lift * dt; q.vz *= k;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; P[w++] = q;
    }
    P.length = w;
    for (let i = 0; i < w; i++) {
      const q = P[i], t = q.age / q.life;
      this.pos.set([q.x, q.y, q.z], i * 3);
      this.col.set([q.r, q.g, q.b, q.a * (1 - t) * Math.min(1, q.age * 20)], i * 4);
      this.size[i] = q.size * (1 + t * q.grow);
    }
    this.geo.setDrawRange(0, w);
    for (const a of ['position', 'aColor', 'aSize']) this.geo.attributes[a].needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    this.smoke = new ParticleSystem(scene, 700, false);
    this.glow = new ParticleSystem(scene, 400, true);
    // Tracers: line segments that fade quickly
    this.tracers = []; const max = 16;
    this.tPos = new Float32Array(max * 6); this.tCol = new Float32Array(max * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.tPos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.tCol, 3));
    this.tGeo = g; this.tLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.tLines.frustumCulled = false; scene.add(this.tLines);
    // A single re-used flash light (constant light count = no shader recompiles)
    this.flash = new THREE.PointLight(0xffc070, 0, 14, 2); scene.add(this.flash); this.flashT = 0;
  }
  tyreSmoke(x, y, z, amt = 1) {
    this.smoke.emit({ x: x + (Math.random() - 0.5) * 0.4, y: y + 0.2, z: z + (Math.random() - 0.5) * 0.4, vx: (Math.random() - 0.5) * 1.5, vy: 0.6 + Math.random(), vz: (Math.random() - 0.5) * 1.5, life: 1.4 + Math.random(), size: 1.2 * amt, grow: 3, r: 0.92, g: 0.9, b: 0.92, a: 0.32 * amt, drag: 1.2, lift: 0.3 });
  }
  damageSmoke(x, y, z, dark) {
    const c = dark ? 0.12 : 0.55;
    this.smoke.emit({ x, y, z, vx: (Math.random() - 0.5), vy: 1.8 + Math.random(), vz: (Math.random() - 0.5), life: 2, size: 1.0, grow: 3, r: c, g: c, b: c, a: 0.5, drag: 0.6, lift: 0.8 });
  }
  nitro(x, y, z, vx, vz) {
    this.glow.emit({ x, y, z, vx: vx + (Math.random() - 0.5), vy: Math.random() * 0.4, vz: vz + (Math.random() - 0.5), life: 0.18 + Math.random() * 0.1, size: 0.55, grow: -0.6, r: 0.4, g: 0.7, b: 2.2, a: 1, drag: 4 });
    this.glow.emit({ x, y, z, vx: vx * 0.8, vy: 0, vz: vz * 0.8, life: 0.1, size: 0.35, grow: -0.5, r: 2.5, g: 2.2, b: 2.6, a: 1, drag: 4 });
  }
  sparks(x, y, z, n = 10) {
    for (let i = 0; i < n; i++) this.glow.emit({ x, y, z, vx: (Math.random() - 0.5) * 12, vy: Math.random() * 6, vz: (Math.random() - 0.5) * 12, life: 0.3 + Math.random() * 0.3, size: 0.18, grow: -0.5, r: 3, g: 1.8, b: 0.6, a: 1, drag: 2, lift: -12 });
  }
  muzzle(x, y, z, npc) {
    this.glow.emit({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.06, size: npc ? 0.6 : 0.9, grow: 0, r: 3, g: 2.2, b: 1, a: 1 });
    if (!npc || this.flashT <= 0) { this.flash.position.set(x, y, z); this.flash.intensity = npc ? 12 : 30; this.flashT = 0.05; }
  }
  blood(x, y, z, dir) {
    for (let i = 0; i < 8; i++) this.smoke.emit({ x, y, z, vx: dir.x * 3 + (Math.random() - 0.5) * 2, vy: Math.random() * 2, vz: dir.z * 3 + (Math.random() - 0.5) * 2, life: 0.4 + Math.random() * 0.3, size: 0.22, grow: 0.5, r: 0.45, g: 0.02, b: 0.04, a: 0.9, drag: 2, lift: -9 });
  }
  dust(x, y, z) {
    for (let i = 0; i < 5; i++) this.smoke.emit({ x, y, z, vx: (Math.random() - 0.5) * 2, vy: Math.random() * 1.5, vz: (Math.random() - 0.5) * 2, life: 0.6, size: 0.35, grow: 2, r: 0.8, g: 0.75, b: 0.7, a: 0.5, drag: 3 });
    this.glow.emit({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.05, size: 0.25, grow: 0, r: 3, g: 2, b: 1, a: 1 });
  }
  shell(x, y, z) { this.glow.emit({ x, y, z, vx: (Math.random() - 0.5) * 2 + 1.5, vy: 2.5, vz: (Math.random() - 0.5) * 2, life: 0.5, size: 0.06, grow: 0, r: 1.6, g: 1.2, b: 0.4, a: 1, drag: 0.5, lift: -14 }); }
  splash(x, z) { this.smoke.emit({ x, y: 0.05, z, vx: 0, vy: 0.6, vz: 0, life: 0.25, size: 0.18, grow: 2, r: 0.8, g: 0.85, b: 0.95, a: 0.35, drag: 2 }); }
  explosion(x, y, z) {
    for (let i = 0; i < 40; i++) this.glow.emit({ x, y: y + 0.8, z, vx: (Math.random() - 0.5) * 14, vy: Math.random() * 10, vz: (Math.random() - 0.5) * 14, life: 0.5 + Math.random() * 0.6, size: 1.6, grow: 1.5, r: 3, g: 1.2 + Math.random(), b: 0.3, a: 1, drag: 3 });
    for (let i = 0; i < 30; i++) this.damageSmoke(x + (Math.random() - 0.5) * 3, y + 1, z + (Math.random() - 0.5) * 3, true);
    this.flash.position.set(x, y + 2, z); this.flash.intensity = 400; this.flashT = 0.3;
  }
  tracer(a, b) { if (this.tracers.length >= 16) this.tracers.shift(); this.tracers.push({ a: a.clone(), b: b.clone(), age: 0 }); }
  update(dt) {
    this.smoke.update(dt); this.glow.update(dt);
    this.flashT -= dt; if (this.flashT <= 0) this.flash.intensity = 0;
    let w = 0;
    for (const t of this.tracers) { t.age += dt; if (t.age < 0.08) this.tracers[w++] = t; }
    this.tracers.length = w;
    for (let i = 0; i < w; i++) {
      const t = this.tracers[i], k = (1 - t.age / 0.08) * 3;
      this.tPos.set([t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z], i * 6);
      this.tCol.set([k, k * 0.8, k * 0.4, k * 0.4, k * 0.3, 0.1], i * 6);
    }
    this.tGeo.setDrawRange(0, w * 2); this.tGeo.attributes.position.needsUpdate = true; this.tGeo.attributes.color.needsUpdate = true;
  }
}
