// =============================================================================
// World.js — Solis Bay city block, sky, water, lighting and time of day.
//
// Everything here is procedural: no external models or textures.
//   • CITY         layout constants (road grid, bounds, Ocean Drive)
//   • Colliders    static collision (building AABBs + palm/pole circles)
//                  with a spatial hash and a 2D raycast used for camera
//                  collision and police line-of-sight.
//   • RoadGraph    intersections + edges, used by TrafficSpawner for AI
//                  lanes and police pathfinding.
//   • World        builds the scene and runs the sunset-to-night cycle.
//
// To expand the map: add values to CITY.roads, or add new block "recipes"
// in World._buildBlocks() (see the district switch).
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';
import { buildNorth, NORTH } from './North.js';

export const CITY = {
  roads: [-240, -160, -80, 0, 80, 160, 240], // road centre lines, both axes
  roadW: 16,           // full road width (2 lanes each way)
  sidewalk: 5,
  laneOff: 3.6,        // lane centre offset from road centre (right-hand traffic)
  oceanDriveX: 240,    // the beachfront boulevard
  promenadeEnd: 258,   // grass + palms between Ocean Drive and the sand
  waterY: -0.35,
  bounds: { minX: -752, maxX: 273, minZ: -276, maxZ: 596 }, // drivable area (north edge is Palmetto Heights)
  roadsZ: [-240, -160, -80, 0, 80, 160, 240, 320, 400, 480, 560], // east-west avenues, downtown + Palmetto Heights
  // West Solis: airport (north), farmland + warehouses (middle), Fort Calloway army base (south)
  west: { x0: -760, x1: -300, roadX: -640, roadsZ: [-160, 0, 160],
          runway: { x0: -720, x1: -330, z: 262, w: 30 }, apron: { x0: -640, x1: -350, z0: 176, z1: 240 },
          base: { x0: -740, x1: -330, z0: -285, z1: -180 } },
};

// Small seeded RNG so the city is the same every load.
export function makeRng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PASTELS = ['#f6b3c8', '#9fe3d6', '#ffe1a6', '#c9b6f2', '#a6d8f2', '#fff1dc', '#ffc4a3', '#b8f0c0', '#f9cfe0'];
const ACCENTS = ['#25b5b0', '#ff5c9a', '#ffb347', '#6a7bff', '#36d6c4'];
export const NEON = { pink: new THREE.Color('#ff3fb4'), cyan: new THREE.Color('#2ff3ff'), amber: new THREE.Color('#ffb02e'), lime: new THREE.Color('#9dff4a') };
export const NEON_KEYS = Object.keys(NEON);

// -----------------------------------------------------------------------------
// Static colliders: AABBs (buildings) and circles (palms, poles).
// -----------------------------------------------------------------------------
export class Colliders {
  constructor(cell = 24) { this.cell = cell; this.map = new Map(); this.boxes = []; this._stamp = 0; }
  _key(i, j) { return i * 4096 + j; }
  _insert(o, minX, minZ, maxX, maxZ) {
    const c = this.cell;
    for (let i = Math.floor(minX / c); i <= Math.floor(maxX / c); i++)
      for (let j = Math.floor(minZ / c); j <= Math.floor(maxZ / c); j++) {
        const k = this._key(i, j); let a = this.map.get(k); if (!a) this.map.set(k, a = []); a.push(o);
      }
  }
  addBox(minX, minZ, maxX, maxZ) { const b = { box: true, minX, minZ, maxX, maxZ, s: 0 }; this.boxes.push(b); this._insert(b, minX, minZ, maxX, maxZ); }
  addCircle(x, z, r) { this._insert({ box: false, x, z, r, s: 0 }, x - r, z - r, x + r, z + r); }
  query(x, z, r, out = []) {
    out.length = 0; const c = this.cell, st = ++this._stamp;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const a = this.map.get(this._key(i, j)); if (!a) continue;
        for (const o of a) if (o.s !== st) { o.s = st; out.push(o); }
      }
    return out;
  }
  // Push a circle out of everything it overlaps. Returns the summed push normal
  // {nx, nz, depth} or null when there was no contact.
  resolveCircle(p, r) {
    const list = this.query(p.x, p.z, r, this._tmp || (this._tmp = []));
    let nx = 0, nz = 0, depth = 0;
    for (const o of list) {
      let dx, dz, d, rr = r;
      if (o.box) {
        const cx = Math.max(o.minX, Math.min(p.x, o.maxX)), cz = Math.max(o.minZ, Math.min(p.z, o.maxZ));
        dx = p.x - cx; dz = p.z - cz; d = Math.hypot(dx, dz);
        if (d === 0) { // centre inside the box: leave by the shortest side
          const l = p.x - o.minX, ri = o.maxX - p.x, b = p.z - o.minZ, t = o.maxZ - p.z, m = Math.min(l, ri, b, t);
          if (m === l) { dx = -1; dz = 0; } else if (m === ri) { dx = 1; dz = 0; } else if (m === b) { dx = 0; dz = -1; } else { dx = 0; dz = 1; }
          p.x += dx * (m + r); p.z += dz * (m + r); nx += dx; nz += dz; depth = Math.max(depth, m + r); continue;
        }
      } else { dx = p.x - o.x; dz = p.z - o.z; d = Math.hypot(dx, dz); rr = r + o.r; if (d === 0) { dx = 1; dz = 0; d = 1; } }
      const pen = rr - d;
      if (pen > 0) { dx /= d; dz /= d; p.x += dx * pen; p.z += dz * pen; nx += dx; nz += dz; depth = Math.max(depth, pen); }
    }
    const L = Math.hypot(nx, nz);
    return L > 0 ? { nx: nx / L, nz: nz / L, depth } : null;
  }
  // 2D segment vs all boxes. Returns fraction [0..1] of first hit (1 = clear).
  raycast(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0; let best = 1;
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1), minZ = Math.min(z0, z1), maxZ = Math.max(z0, z1);
    for (const b of this.boxes) {
      if (b.maxX < minX || b.minX > maxX || b.maxZ < minZ || b.minZ > maxZ) continue;
      let t0 = 0, t1 = best;
      if (Math.abs(dx) < 1e-9) { if (x0 < b.minX || x0 > b.maxX) continue; }
      else { let a = (b.minX - x0) / dx, c = (b.maxX - x0) / dx; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue; }
      if (Math.abs(dz) < 1e-9) { if (z0 < b.minZ || z0 > b.maxZ) continue; }
      else { let a = (b.minZ - z0) / dz, c = (b.maxZ - z0) / dz; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) continue; }
      best = Math.min(best, t0);
    }
    return best;
  }
}

// -----------------------------------------------------------------------------
// Road graph: one node per intersection, edges along road segments.
// -----------------------------------------------------------------------------
export class RoadGraph {
  constructor(roads) {
    this.nodes = []; const n = roads.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) this.nodes.push({ id: i * n + j, i, j, x: roads[i], z: roads[j], nbrs: [] });
    for (const a of this.nodes) for (const b of this.nodes)
      if (Math.abs(a.i - b.i) + Math.abs(a.j - b.j) === 1) a.nbrs.push(b);
  }
  nearest(x, z) { let best = null, bd = 1e18; for (const n of this.nodes) { const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; } } return best; }
  // A* over the grid; returns node list from a to b (inclusive).
  path(a, b) {
    if (a === b) return [a];
    const open = [a], came = new Map(), g = new Map([[a, 0]]), h = n => Math.abs(n.x - b.x) + Math.abs(n.z - b.z), f = new Map([[a, h(a)]]);
    while (open.length) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (f.get(open[k]) < f.get(open[bi])) bi = k;
      const cur = open.splice(bi, 1)[0];
      if (cur === b) { const out = [cur]; let c = cur; while (came.has(c)) { c = came.get(c); out.unshift(c); } return out; }
      for (const nb of cur.nbrs) {
        const t = g.get(cur) + Math.abs(nb.x - cur.x) + Math.abs(nb.z - cur.z);
        if (t < (g.get(nb) ?? 1e18)) { came.set(nb, cur); g.set(nb, t); f.set(nb, t + h(nb)); if (!open.includes(nb)) open.push(nb); }
      }
    }
    return [a];
  }
}

// -----------------------------------------------------------------------------
// Geometry batch: collects coloured pieces, merges into one mesh (one draw).
// -----------------------------------------------------------------------------
export class Batch {
  // worldUV: replace UVs with planar world-space UVs (so detail textures tile evenly)
  constructor(worldUV = 0) { this.parts = []; this.worldUV = worldUV; }
  add(geo, matrix, color) {
    if (geo.index === null) geo.setIndex([...Array(geo.attributes.position.count).keys()]); // e.g. ExtrudeGeometry
    geo.applyMatrix4(matrix);
    if (this.worldUV) {
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const P = geo.attributes.position, Nn = geo.attributes.normal, n = P.count, uv = new Float32Array(n * 2), s = 1 / this.worldUV;
      for (let i = 0; i < n; i++) {
        const ax = Math.abs(Nn.getX(i)), ay = Math.abs(Nn.getY(i)), az = Math.abs(Nn.getZ(i));
        if (ay >= ax && ay >= az) { uv[i * 2] = P.getX(i) * s; uv[i * 2 + 1] = P.getZ(i) * s; }
        else if (ax >= az) { uv[i * 2] = P.getZ(i) * s; uv[i * 2 + 1] = P.getY(i) * s; }
        else { uv[i * 2] = P.getX(i) * s; uv[i * 2 + 1] = P.getY(i) * s; }
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    const c = new THREE.Color(color), n = geo.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.parts.push(geo);
  }
  build(material) {
    const geo = mergeGeometries(this.parts, false); this.parts.forEach(p => p.dispose()); this.parts = [];
    return new THREE.Mesh(geo, material);
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3();
export function mat(x, y, z, ry = 0, rx = 0, rz = 0) { _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); return new THREE.Matrix4().compose(_p, _q, _s); }

// Canvas helpers -----------------------------------------------------------------
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function radialTex() {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}
// Neon sign texture: glowing tube lettering with a hot white core.
function neonSignTex(text, color, vertical, font) {
  const w = vertical ? 160 : 640, h = vertical ? 640 : 160;
  return canvasTex(w, h, (g) => {
    g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle';
    const draw = (blur, lw, style) => {
      g.shadowColor = color; g.shadowBlur = blur; g.lineWidth = lw; g.strokeStyle = style; g.fillStyle = style;
      if (vertical) {
        const letters = text.split(''); const step = Math.min(110, (h - 40) / letters.length);
        g.font = `${Math.floor(step * 0.95)}px ${font}`;
        letters.forEach((ch, i) => g.strokeText(ch, w / 2, 20 + step * (i + 0.5)));
      } else {
        let size = 110; g.font = `${size}px ${font}`;
        while (g.measureText(text).width > w - 50 && size > 30) { size -= 4; g.font = `${size}px ${font}`; }
        g.strokeText(text, w / 2, h / 2 + 4);
      }
    };
    draw(28, 9, color); draw(10, 5, color); draw(0, 2, 'rgba(255,255,255,0.95)');
  });
}

// Procedural detail textures: stucco grain, asphalt with cracks + puddles, sidewalk tiles.
function noiseTex(size, draw, repeat = true) { const t = canvasTex(size, size, draw); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
function grain(g, w, h, lo, hi, n = 9000, sz = 2) { for (let i = 0; i < n; i++) { const v = lo + Math.random() * (hi - lo); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * w, Math.random() * h, sz, sz); } }
export const TEX = {
  stucco: () => noiseTex(256, (g, w, h) => { g.fillStyle = '#ececec'; g.fillRect(0, 0, w, h); grain(g, w, h, 205, 255, 14000, 2); g.globalAlpha = 0.12; for (let i = 0; i < 30; i++) { g.fillStyle = '#9a8f86'; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 30, 1 + Math.random() * 3); } g.globalAlpha = 1; }),
  stuccoBump: () => noiseTex(256, (g, w, h) => { g.fillStyle = '#808080'; g.fillRect(0, 0, w, h); grain(g, w, h, 60, 200, 20000, 2); }),
  asphalt: () => noiseTex(512, (g, w, h) => {
    g.fillStyle = '#bdbdbd'; g.fillRect(0, 0, w, h); grain(g, w, h, 150, 235, 40000, 2);
    g.strokeStyle = 'rgba(60,60,60,0.45)'; g.lineWidth = 1.5; for (let i = 0; i < 18; i++) { g.beginPath(); let x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 40; y += (Math.random() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(90,90,90,0.25)'; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 40, 10 + Math.random() * 25, Math.random() * 3, 0, 7); g.fill(); }
  }),
  puddles: () => { // roughness: white = rough, soft grey patches = standing water (tiles every ~36 m)
    const t = noiseTex(512, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { const x = Math.random() * w, y = Math.random() * h, r = 18 + Math.random() * 40; for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r * 1.6); gr.addColorStop(0, 'rgba(95,95,95,0.85)'); gr.addColorStop(0.55, 'rgba(140,140,140,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x + ox, y + oy, r * 1.6, r, 0.3, 0, 7); g.fill(); } }
      grain(g, w, h, 200, 255, 6000, 3);
    });
    t.repeat.set(0.25, 0.25); return t;
  },
  tiles: () => noiseTex(256, (g, w, h) => { g.fillStyle = '#e4dbcf'; g.fillRect(0, 0, w, h); grain(g, w, h, 200, 245, 8000, 2); g.strokeStyle = 'rgba(120,105,95,0.55)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } }),
};
function flareTex(core) {
  return canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); if (core) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,220,170,0.8)'); gr.addColorStop(1, 'rgba(255,140,60,0)'); } else { gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.15)'); gr.addColorStop(0.85, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); } g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
}

// -----------------------------------------------------------------------------
// Time-of-day palette keyframes (hour → colours). Colours are sRGB hex.
// -----------------------------------------------------------------------------
const SKY_KEYS = [
  { h: 0,    top: '#04051a', hor: '#1d1848', sun: '#8fa6ff', sunI: 0.35, hemi: 0.45, exp: 0.95, night: 1 },
  { h: 5.2,  top: '#0b0a2c', hor: '#3a2558', sun: '#8fa6ff', sunI: 0.3,  hemi: 0.45, exp: 0.95, night: 1 },
  { h: 6.3,  top: '#3b3b8f', hor: '#ff9e86', sun: '#ffa070', sunI: 1.2,  hemi: 0.7,  exp: 0.9,  night: 0.4 },
  { h: 8.5,  top: '#2f7fd6', hor: '#bde6f5', sun: '#fff1d8', sunI: 2.6,  hemi: 1.0,  exp: 0.72, night: 0 },
  { h: 15,   top: '#2b74cf', hor: '#c9ecf7', sun: '#fff6e8', sunI: 2.8,  hemi: 1.0,  exp: 0.72, night: 0 },
  { h: 17.4, top: '#3f62bf', hor: '#ffd29a', sun: '#ffc27a', sunI: 2.6,  hemi: 0.9,  exp: 0.75, night: 0 },
  { h: 18.4, top: '#4b3aa0', hor: '#ff9555', sun: '#ff8a3a', sunI: 2.3,  hemi: 0.8,  exp: 0.8,  night: 0.12 }, // golden hour
  { h: 19.2, top: '#3a2477', hor: '#ff5679', sun: '#ff4a5c', sunI: 1.2,  hemi: 0.65, exp: 0.85, night: 0.45 }, // sunset
  { h: 20.1, top: '#1b1556', hor: '#8b3aa6', sun: '#b05ad0', sunI: 0.45, hemi: 0.5,  exp: 0.9,  night: 0.8 },  // dusk
  { h: 21.5, top: '#070826', hor: '#26205a', sun: '#8fa6ff', sunI: 0.35, hemi: 0.45, exp: 0.95, night: 1 },
  { h: 24,   top: '#04051a', hor: '#1d1848', sun: '#8fa6ff', sunI: 0.35, hemi: 0.45, exp: 0.95, night: 1 },
].map(k => ({ ...k, top: new THREE.Color(k.top), hor: new THREE.Color(k.hor), sun: new THREE.Color(k.sun) }));

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`;
const SKY_FRAG = `
uniform vec3 uTop, uHor, uSun, uSunDir; uniform float uNight, uTime;
varying vec3 vDir;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float h31(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir); float y = d.y;
  vec3 col = mix(uHor, uTop, pow(clamp(y,0.,1.), 0.42));
  if (y < 0.) col = mix(uHor, uHor*0.35, clamp(-y*5.,0.,1.));
  float sd = max(dot(d, uSunDir), 0.);
  float sunUp = smoothstep(-0.12, 0.05, uSunDir.y);
  col += uSun * (pow(sd, 6.)*0.35 + pow(sd, 60.)*0.6) * sunUp;
  col += uSun * 0.35 * exp(-abs(y)*8.) * (0.35 + 0.65*pow(sd,2.)) * sunUp;
  col += uSun * smoothstep(0.9990, 0.9995, sd) * 6. * sunUp;
  // moon at night (opposite the sun)
  float md = max(dot(d, -uSunDir), 0.); col += vec3(0.9,0.92,1.0) * smoothstep(0.9993,0.9996,md) * 2.5 * uNight;
  if (y > 0.) {
    vec2 uv = d.xz / (y + 0.15) * 1.3;
    float c = fbm(uv*1.2 + vec2(uTime*0.004, 0.));
    c = smoothstep(0.52, 0.85, c) * smoothstep(0.0, 0.12, y) * (1. - smoothstep(0.45, 0.85, y));
    vec3 cc = mix(uHor*1.05, uSun*1.6, pow(sd, 2.5)*sunUp);
    cc = mix(cc, uTop*0.9 + vec3(0.03,0.02,0.06), uNight*0.75);
    col = mix(col, cc, c*0.7);
    vec3 sp = floor(d*380.); float s = h31(sp);
    col += vec3(step(0.9972, s)) * uNight * smoothstep(0.05, 0.35, y) * (0.55 + 0.45*sin(uTime*2.0 + s*120.));
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const WATER_VERT = `
uniform float uTime; varying vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position,1.0);
  w.y += sin(w.x*0.045+uTime*0.9)*0.12 + sin(w.z*0.06+uTime*1.2)*0.1;
  vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WATER_FRAG = `
uniform vec3 uDeep, uShallow, uSky, uSun, uSunDir, uFog; uniform float uTime, uFogD, uNight;
varying vec3 vW;
void main(){
  vec2 p = vW.xz;
  vec3 n = normalize(vec3(
    cos(p.x*0.21+uTime*1.3)*0.10 + cos(p.x*0.63-p.y*0.31+uTime*2.1)*0.05 + cos((p.x+p.y)*1.7+uTime*3.)*0.03,
    1.0,
    cos(p.y*0.27+uTime*1.1)*0.10 + cos(p.y*0.71+p.x*0.23+uTime*1.9)*0.05 + cos((p.x-p.y)*1.9+uTime*2.6)*0.03));
  vec3 V = normalize(cameraPosition - vW);
  float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
  float shoreD = clamp((vW.x - 272.0)/30.0, 0.0, 1.0);
  vec3 base = mix(uShallow, uDeep, shoreD*step(250.,vW.x) + (1.0-step(250.,vW.x)));
  vec3 col = mix(base, uSky, clamp(fres*0.9 + 0.08, 0.0, 1.0));
  vec3 R = reflect(-V, n);
  float sunUp = smoothstep(-0.1, 0.05, uSunDir.y);
  col += uSun * pow(max(dot(R, uSunDir), 0.0), 180.0) * 4.0 * sunUp;
  col += uSun * pow(max(dot(R, uSunDir), 0.0), 12.0) * 0.18 * sunUp;
  col += vec3(0.8,0.85,1.0) * pow(max(dot(R, -uSunDir), 0.0), 300.0) * 2.0 * uNight;
  float foam = (1.0 - smoothstep(272.0, 278.0, vW.x)) * step(250., vW.x);
  foam *= 0.55 + 0.45*sin(vW.z*0.35 + uTime*1.6 + sin(vW.z*0.07)*3.0);
  col = mix(col, vec3(1.0), foam*0.55*(1.0-uNight*0.6));
  float dist = length(cameraPosition - vW);
  float f = 1.0 - exp(-pow(dist*uFogD, 2.0));
  gl_FragColor = vec4(mix(col, uFog, f), 1.0);
}`;

// -----------------------------------------------------------------------------
export class World {
  constructor(scene, renderer) {
    this.scene = scene; this.renderer = renderer;
    this.colliders = new Colliders();
    this.graph = new RoadGraph(CITY.roads);
    this.rng = makeRng(1986);
    this.hour = 18.2;         // start at golden hour
    this.timeScale = 1 / 30;  // game hours per real second (1 hour = 30 s)
    this.paused = false;
    this.wetness = 0;         // 0 dry .. 1 rain-slick (auto at night, forced in photo mode)
    this.wetOverride = null;
    this.night = 0; this.t = 0;
    this.neonSigns = []; this.landmarks = {};
    this.rain = 0; this.rainTarget = 0; this.weatherT = 3; this.lightning = 0; this.forceWeather = null;      // {mesh, base} for flicker + night brightness
    this.palmSpots = [];      // used by photo mode / spawn logic
    this._envTimer = 0;
    this._buildLights();
    this._buildSky();
    this._buildGround();
    this._buildBlocks();
    this._buildWestside();
    this._buildOceanDrive();
    this._buildStreetFurniture();
    this._buildBackdrop();
    this._buildBoat();
    this._buildWeather();
    this.update(0);
  }

  // --- Lights --------------------------------------------------------------
  _buildLights() {
    const s = this.scene;
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x6a4a40, 0.8); s.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    s.add(this.sun); s.add(this.sun.target);
    s.fog = new THREE.FogExp2(0xffa070, 0.0016);
  }

  _buildSky() {
    this.skyUniforms = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 }, uTime: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), mat); this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    this.scene.add(this.sky);
    // A separate tiny scene with the same sky feeds the reflection environment.
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), mat));
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
  }

  _buildGround() {
    const { roads, roadW, sidewalk } = CITY;
    // Concrete land slab
    const tiles = TEX.tiles(); tiles.repeat.set(558 / 3, 580 / 3);
    const land = new THREE.Mesh(new THREE.BoxGeometry(558, 2, 580), new THREE.MeshStandardMaterial({ color: '#f0e6da', map: tiles, roughness: 0.92 }));
    land.position.set(-21, -1, 0); land.receiveShadow = true; this.scene.add(land);
    // Seawall rim (N, S, W)
    const wall = new Batch(), wc = '#efe6d8';
    wall.add(new THREE.BoxGeometry(558, 1.2, 1.2), mat(-21, 0.6, -289.4), wc);
    // the seawall continues around West Solis instead of closing the city off
    wall.add(new THREE.BoxGeometry(460, 1.2, 1.2), mat(-530, 0.6, 289.4), wc); wall.add(new THREE.BoxGeometry(460, 1.2, 1.2), mat(-530, 0.6, -289.4), wc);
    wall.add(new THREE.BoxGeometry(1.2, 1.2, 580), mat(-760.4, 0.6, 0), wc);
    const wm = wall.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })); wm.receiveShadow = true; this.scene.add(wm);

    // Roads — one merged mesh; material gets wetter/shinier at night.
    const rb = new Batch(9), mk = new Batch(), ext = 300;
    for (const r of roads) {
      rb.add(new THREE.PlaneGeometry(roadW, ext * 2 - 24, 1, 1).rotateX(-Math.PI / 2), mat(r, 0.02, 0), '#3b3a45');
      const xe = CITY.oceanDriveX + roadW / 2; // east-west roads stop at Ocean Drive
      rb.add(new THREE.PlaneGeometry(xe + 288, roadW, 1, 1).rotateX(-Math.PI / 2), mat((xe - 288) / 2, 0.021, r), '#3b3a45');
    }
    // Markings between intersections: double yellow centre, white crosswalk stripes.
    for (let a = 0; a < roads.length; a++) for (let b = 0; b < roads.length - 1; b++) {
      const r = roads[a], s0 = roads[b] + roadW / 2 + 3, s1 = roads[b + 1] - roadW / 2 - 3, len = s1 - s0, mid = (s0 + s1) / 2;
      for (const o of [-0.18, 0.18]) {
        mk.add(new THREE.PlaneGeometry(0.16, len).rotateX(-Math.PI / 2), mat(r + o, 0.03, mid), '#ffcf3a');
        mk.add(new THREE.PlaneGeometry(len, 0.16).rotateX(-Math.PI / 2), mat(mid, 0.03, r + o), '#ffcf3a');
      }
      for (const lo of [-CITY.laneOff * 1.0, CITY.laneOff * 1.0]) for (let k = s0 + 2; k < s1 - 2; k += 6) {
        // dashed lane dividers between the two lanes of each direction
        const off = Math.sign(lo) * (roadW / 4);
        mk.add(new THREE.PlaneGeometry(0.14, 2.6).rotateX(-Math.PI / 2), mat(r + off, 0.03, k), '#f4f1ea');
        mk.add(new THREE.PlaneGeometry(2.6, 0.14).rotateX(-Math.PI / 2), mat(k, 0.03, r + off), '#f4f1ea');
      }
    }
    for (const x of roads) for (const z of roads) for (let s = -6; s <= 6; s += 1.6) {
      const e = roadW / 2 + 1.6;
      mk.add(new THREE.PlaneGeometry(0.8, 3).rotateX(-Math.PI / 2), mat(x + s, 0.031, z + e), '#f4f1ea');
      mk.add(new THREE.PlaneGeometry(0.8, 3).rotateX(-Math.PI / 2), mat(x + s, 0.031, z - e), '#f4f1ea');
      mk.add(new THREE.PlaneGeometry(3, 0.8).rotateX(-Math.PI / 2), mat(x + e, 0.031, z + s), '#f4f1ea');
      mk.add(new THREE.PlaneGeometry(3, 0.8).rotateX(-Math.PI / 2), mat(x - e, 0.031, z + s), '#f4f1ea');
    }
    this.roadMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.asphalt(), roughnessMap: TEX.puddles(), roughness: 0.9, metalness: 0.0 });
    const roadMesh = rb.build(this.roadMat); roadMesh.receiveShadow = true; this.scene.add(roadMesh);
    this.markMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1 });
    const mm = mk.build(this.markMat); mm.receiveShadow = true; this.scene.add(mm);
    void sidewalk;
  }

  // --- Buildings -----------------------------------------------------------
  _windowTextures() {
    const N = 16, S = 512, cell = S / N, r = makeRng(7);
    const lit = [];
    for (let i = 0; i < N * N; i++) lit.push(r());
    const base = canvasTex(S, S, (g) => {
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        g.fillStyle = '#f3efe6'; g.fillRect(i * cell, j * cell, cell, cell);
        const v = 0.25 + lit[i * N + j] * 0.15; g.fillStyle = `rgb(${40 * v + 30},${70 * v + 50},${110 * v + 70})`;
        g.fillRect(i * cell + 4, j * cell + 4, cell - 8, cell - 8);
      }
    });
    const emis = canvasTex(S, S, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        const v = lit[i * N + j]; if (v < 0.45) continue;
        g.fillStyle = v > 0.92 ? '#7fd8ff' : v > 0.85 ? '#ff8fd0' : v > 0.6 ? '#ffd79a' : '#ffbf73';
        g.globalAlpha = 0.55 + (v - 0.45) * 0.8; g.fillRect(i * cell + 4, j * cell + 4, cell - 8, cell - 8);
      }
      g.globalAlpha = 1;
    });
    for (const t of [base, emis]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    return { base, emis };
  }

  // Window strip: plane whose UVs pick a random run of cells from the atlas.
  _winStrip(W, w, h, M) {
    const g = new THREE.PlaneGeometry(w, h); const cells = Math.max(1, Math.round(w / 2.4));
    const u0 = Math.floor(this.rng() * 16) / 16, v0 = Math.floor(this.rng() * 16) / 16;
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * cells / 16, v0 + uv.getY(i) / 16);
    W.add(g, M, '#ffffff');
  }

  _sign(text, color, vertical, w, h, M, font) {
    const tex = neonSignTex(text, '#' + color.getHexString(), vertical, font);
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: color.clone(), toneMapped: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); mesh.applyMatrix4(M); mesh.renderOrder = 2;
    this.scene.add(mesh); this.neonSigns.push({ mesh, base: color.clone(), flick: this.rng() < 0.15, ph: this.rng() * 10 });
    return mesh;
  }

  // Art Deco hotel / apartment. Local frame: facade faces +z, width w along x.
  _decoBuilding(B, W, N, x, z, w, d, h, ry, color, signText, signColorKey) {
    const R = this.rng, M = mat(x, 0, z, ry), L = (lx, ly, lz, rx = 0, ryy = 0) => M.clone().multiply(mat(lx, ly, lz, ryy, rx));
    const trim = '#fdf9f0', accent = ACCENTS[Math.floor(R() * ACCENTS.length)];
    const ncol = NEON[signColorKey];
    B.add(new THREE.BoxGeometry(w, h, d), L(0, h / 2, 0), color);
    // Rounded deco corners on the facade
    for (const sx of [-1, 1]) B.add(new THREE.CylinderGeometry(1.5, 1.5, h + 0.4, 12), L(sx * (w / 2 - 0.6), (h + 0.4) / 2, d / 2 - 0.6), color);
    // Ground floor band + awning
    B.add(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), L(0, 4.1, 0), trim);
    B.add(new THREE.BoxGeometry(w * 0.55, 0.35, 2.4), L(0, 3.5, d / 2 + 1.2), accent);
    // Eyebrow ledges per floor (front only)
    const floors = Math.floor((h - 5) / 3.4);
    for (let k = 1; k <= floors; k++) B.add(new THREE.BoxGeometry(w - 1.4, 0.22, 1.1), L(0, 4.3 + k * 3.4, d / 2 + 0.45), trim);
    // Window strips (front left/right of the fin, and both sides)
    const fw = (w - 2.4) / 2 - 1.6;
    for (let k = 0; k < floors; k++) {
      const y = 6.1 + k * 3.4;
      for (const sx of [-1, 1]) this._winStrip(W, fw, 1.5, L(sx * (fw / 2 + 1.5), y, d / 2 + 0.03));
      for (const sx of [-1, 1]) this._winStrip(W, d - 4, 1.5, L(sx * (w / 2 + 0.03), y, -0.5, 0, sx * Math.PI / 2));
    }
    // Ground floor glazing
    this._winStrip(W, w * 0.5, 2.4, L(0, 1.6, d / 2 + 0.03));
    // Crown: parapet + stepped setbacks
    B.add(new THREE.BoxGeometry(w + 0.3, 1.3, d + 0.3), L(0, h + 0.65, 0), trim);
    const s1 = 2 + R() * 3; B.add(new THREE.BoxGeometry(w * 0.5, s1, d * 0.45), L(0, h + 1.3 + s1 / 2, d * 0.1), color);
    B.add(new THREE.BoxGeometry(w * 0.26, 2.2, d * 0.25), L(0, h + 1.3 + s1 + 1.1, d * 0.1), accent);
    // Vertical blade/fin carrying the hotel name
    const finH = Math.min(h * 0.75, 18) + 4, finY = h + 4 - finH / 2;
    B.add(new THREE.BoxGeometry(0.4, finH, 3.2), L(0, finY, d / 2 + 1.6), trim);
    // Neon outline tubes along parapet and the corners
    N[signColorKey].add(new THREE.BoxGeometry(w + 0.5, 0.16, 0.16), L(0, h + 1.32, d / 2 + 0.22), '#fff');
    const n2 = NEON_KEYS[(NEON_KEYS.indexOf(signColorKey) + 1) % 4];
    for (const sx of [-1, 1]) N[n2].add(new THREE.BoxGeometry(0.16, h - 4.5, 0.16), L(sx * (w / 2 + 0.9), 4.5 + (h - 4.5) / 2, d / 2 - 0.6), '#fff');
    N[n2].add(new THREE.BoxGeometry(w * 0.55, 0.12, 0.12), L(0, 3.72, d / 2 + 2.42), '#fff');
    // Signs
    if (signText) {
      const fx = Math.sin(ry), fz = Math.cos(ry); this.landmarks[signText] = { x: x + fx * (d / 2 + 2.5), z: z + fz * (d / 2 + 2.5) };
      const sh = Math.min(finH - 2, 3 + signText.length * 2.2);
      for (const sx of [-1, 1]) this._sign(signText, ncol, true, 2.9, sh, L(sx * 0.23, h + 3 - sh / 2 - 0.5, d / 2 + 1.6, 0, sx * Math.PI / 2), "'Monoton', 'Arial Black', sans-serif");
      this._sign(signText, NEON[n2], false, w * 0.5, w * 0.5 / 4, L(0, 5.6, d / 2 + 0.6), "'Yellowtail', cursive");
      this._glowPool(L(0, 0.05, d / 2 + 7), ncol, 16, 9);
    }
    // Collision footprint (world AABB of the rotated box)
    const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hx = (w * c + d * s) / 2 + 0.3, hz = (w * s + d * c) / 2 + 0.3;
    this.colliders.addBox(x - hx, z - hz, x + hx, z + hz);
  }

  // Generic pastel tower / mid-rise
  _tower(B, W, N, x, z, w, d, h, color) {
    const R = this.rng, M = mat(x, 0, z, 0), L = (lx, ly, lz, ry = 0) => M.clone().multiply(mat(lx, ly, lz, ry));
    const trim = '#fbf6ee';
    B.add(new THREE.BoxGeometry(w, h, d), L(0, h / 2, 0), color);
    const floors = Math.floor((h - 3) / 3.4);
    for (let k = 0; k < floors; k++) {
      const y = 3.4 + k * 3.4;
      this._winStrip(W, w - 2.5, 1.6, L(0, y, d / 2 + 0.03));
      this._winStrip(W, w - 2.5, 1.6, L(0, y, -d / 2 - 0.03, Math.PI));
      this._winStrip(W, d - 2.5, 1.6, L(w / 2 + 0.03, y, 0, Math.PI / 2));
      this._winStrip(W, d - 2.5, 1.6, L(-w / 2 - 0.03, y, 0, -Math.PI / 2));
      if (k % 3 === 2) B.add(new THREE.BoxGeometry(w + 0.5, 0.35, d + 0.5), L(0, y + 1.5, 0), trim);
    }
    B.add(new THREE.BoxGeometry(w + 0.4, 1, d + 0.4), L(0, h + 0.5, 0), trim);
    if (h > 30) {
      const ch = 4 + R() * 6; B.add(new THREE.BoxGeometry(w * 0.6, ch, d * 0.6), L(0, h + 1 + ch / 2, 0), color);
      const key = NEON_KEYS[Math.floor(R() * 4)];
      for (const [px, pz, rw, rd] of [[0, d * 0.3 + 0.1, w * 0.6, 0.16], [0, -d * 0.3 - 0.1, w * 0.6, 0.16], [w * 0.3 + 0.1, 0, 0.16, d * 0.6], [-w * 0.3 - 0.1, 0, 0.16, d * 0.6]])
        N[key].add(new THREE.BoxGeometry(rw, 0.2, rd), L(px, h + 1 + ch, pz), '#fff');
      if (R() < 0.5) B.add(new THREE.CylinderGeometry(0.15, 0.15, 8, 6), L(0, h + 1 + ch + 4, 0), '#ddd');
    }
    this.colliders.addBox(x - w / 2 - 0.3, z - d / 2 - 0.3, x + w / 2 + 0.3, z + d / 2 + 0.3);
  }

  _glowPool(M, color, w, d) {
    (this._pools || (this._pools = [])).push({ M, color, w, d });
  }

  _buildBlocks() {
    const R = this.rng, { roads, roadW, sidewalk } = CITY;
    const B = new Batch(3.5), W = new Batch(), N = { pink: new Batch(), cyan: new Batch(), amber: new Batch(), lime: new Batch() };
    this._B = B; this._N = N;
    const hotelNames = ['FLAMINGO', 'MARISOL', 'PELICAN', 'DEL SOL', 'STARLIGHT', 'CORONADO', 'AZUL', 'NEPTUNE', 'PALMERA', 'SEABREEZE', 'MIRAMAR', 'CABANA'];
    const clubNames = ['ZAFIRO', 'VELVET', 'LASER', 'NOVA', 'ARCADE', 'PARADISO', 'CASINO', 'ORCHID', 'TIDES', 'EL GATO'];
    const stripNames = ['PRISMA', 'VELVET', 'ZAFIRO', 'PARADISO', 'EL GATO', 'ORCHID', 'TIDES', 'LASER'];
    let hi = 0, ci = 0, si = 0;
    const inset = roadW / 2 + sidewalk;
    for (let bi = 0; bi < roads.length - 1; bi++) for (let bj = 0; bj < roads.length - 1; bj++) {
      const x0 = roads[bi] + inset, x1 = roads[bi + 1] - inset, z0 = roads[bj] + inset, z1 = roads[bj + 1] - inset;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, bw = x1 - x0, bd = z1 - z0;
      // District recipes ------------------------------------------------
      if (bi === roads.length - 2) {
        // Ocean Drive frontage: three low Art Deco hotels facing the beach (+x)
        const n = 3, seg = bd / n;
        for (let k = 0; k < n; k++) {
          const w = seg - 3, dd = 22 + R() * 6, h = 12 + Math.floor(R() * 4) * 3.4;
          const key = NEON_KEYS[(hi + k) % 3 === 0 ? 0 : (hi + k) % 3 === 1 ? 1 : 2];
          this._decoBuilding(B, W, N, x1 - dd / 2, z0 + seg * (k + 0.5), w, dd, h, Math.PI / 2, PASTELS[(hi * 3 + k) % PASTELS.length], hotelNames[hi % hotelNames.length], key);
          hi++;
        }
        // back row: mid-rise apartments facing west
        for (let k = 0; k < 2; k++) this._decoBuilding(B, W, N, x0 + 10, z0 + bd * (k + 0.5) / 2, bd / 2 - 4, 18, 16 + R() * 10, -Math.PI / 2, PASTELS[Math.floor(R() * PASTELS.length)], null, 'cyan');
      } else if (bi === 3 && bj === 2) {
        this._park(B, x0, z0, x1, z1);
      } else if (bi === 0 && bj === 0) {
        this._docks(B, x0, z0, x1, z1);
      } else if (bi === 0 && bj === 5) {
        this._villa(B, N, x0, z0, x1, z1);
      } else if (bi === 0 && bj === 2) {
        this._lab(B, x0, z0, x1, z1);
      } else if (bj === 3 && bi >= 1 && bi <= 4) {
        // Nightclub strip along z = 0 / 80 (south face of block): low clubs with big neon
        const n = 2, seg = bw / n;
        for (let k = 0; k < n; k++) {
          const key = NEON_KEYS[(ci + k) % 4];
          this._decoBuilding(B, W, N, x0 + seg * (k + 0.5), z0 + 11, seg - 4, 20, 9 + R() * 8, Math.PI, PASTELS[Math.floor(R() * PASTELS.length)], stripNames[si++ % stripNames.length], key);
        }
        this._tower(B, W, N, cx, z1 - 13, bw - 10, 22, 22 + R() * 30, PASTELS[Math.floor(R() * PASTELS.length)]);
      } else {
        // Generic: 2x2 lots, taller towards the middle/west (downtown)
        const downtown = Math.max(0, 1 - Math.hypot(cx + 60, cz) / 260);
        for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
          if (R() < 0.12) { this._lot(B, x0 + bw * (a + 0.5) / 2, z0 + bd * (b + 0.5) / 2, bw / 2 - 4, bd / 2 - 4); continue; }
          const w = bw / 2 - 4 - R() * 6, d = bd / 2 - 4 - R() * 6;
          const h = 10 + R() * 18 + downtown * (30 + R() * 50);
          const px = x0 + bw * (a + 0.5) / 2, pz = z0 + bd * (b + 0.5) / 2;
          if (h < 24 && R() < 0.6) {
            const face = a === 0 ? -Math.PI / 2 : Math.PI / 2;
            const sign = R() < 0.35 ? clubNames[(ci++) % clubNames.length] : null;
            this._decoBuilding(B, W, N, px, pz, d, w, h, face, PASTELS[Math.floor(R() * PASTELS.length)], sign, NEON_KEYS[Math.floor(R() * 4)]);
          } else this._tower(B, W, N, px, pz, w, d, h, PASTELS[Math.floor(R() * PASTELS.length)]);
        }
      }
    }
    buildNorth(this, B, W, N);
    const { base, emis } = this._windowTextures();
    this.buildingMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: TEX.stucco(), bumpMap: TEX.stuccoBump(), bumpScale: 0.8, roughness: 0.82, metalness: 0.0 });
    const bm = B.build(this.buildingMat); bm.castShadow = bm.receiveShadow = true; this.scene.add(bm);
    this.windowMat = new THREE.MeshStandardMaterial({ map: base, emissiveMap: emis, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.25, metalness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    const wm = W.build(this.windowMat); wm.receiveShadow = true; this.scene.add(wm);
    this.neonMats = {};
    for (const k of NEON_KEYS) {
      if (!N[k].parts.length) continue;
      const m = new THREE.MeshBasicMaterial({ color: NEON[k].clone(), toneMapped: false });
      this.neonMats[k] = m; this.scene.add(N[k].build(m));
    }
  }

  _lot(B, x, z, w, d) { // small parking lot with a kiosk
    B.add(new THREE.BoxGeometry(w, 0.06, d), mat(x, 0.03, z), '#3a3940');
    B.add(new THREE.BoxGeometry(5, 3.2, 4), mat(x - w / 2 + 4, 1.6, z - d / 2 + 4), '#ffe1a6');
    this.colliders.addBox(x - w / 2 + 1.5, z - d / 2 + 2, x - w / 2 + 6.5, z - d / 2 + 6);
  }

  _park(B, x0, z0, x1, z1) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    B.add(new THREE.BoxGeometry(x1 - x0, 0.12, z1 - z0), mat(cx, 0.06, cz), '#6fbf73');
    B.add(new THREE.CylinderGeometry(6, 6.4, 0.9, 24), mat(cx, 0.45, cz), '#f3ece0');
    B.add(new THREE.CylinderGeometry(5.3, 5.3, 0.2, 24), mat(cx, 0.85, cz), '#3fd0d6');
    B.add(new THREE.CylinderGeometry(0.5, 0.8, 3, 10), mat(cx, 2, cz), '#f3ece0');
    this.colliders.addCircle(cx, cz, 6.4);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; this.palmSpots.push([cx + Math.cos(a) * 20, cz + Math.sin(a) * 20, 1]); }
  }

  _docks(B, x0, z0, x1, z1) {
    const R = this.rng, cols = ['#c0392b', '#2e86c1', '#e67e22', '#16a085', '#7d3c98', '#d4ac0d'];
    B.add(new THREE.BoxGeometry(x1 - x0, 0.05, z1 - z0), mat((x0 + x1) / 2, 0.03, (z0 + z1) / 2), '#8a8580');
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const x = x0 + 8 + c * 16, z = z0 + 8 + r * 11, stack = 1 + Math.floor(R() * 3);
      for (let s = 0; s < stack; s++) B.add(new THREE.BoxGeometry(12, 2.6, 2.5), mat(x, 1.3 + s * 2.6, z), cols[Math.floor(R() * cols.length)]);
      this.colliders.addBox(x - 6, z - 1.25, x + 6, z + 1.25);
    }
    // Gantry crane
    const gx = x1 - 6, gz = (z0 + z1) / 2;
    for (const dz of [-8, 8]) { B.add(new THREE.BoxGeometry(1.2, 26, 1.2), mat(gx, 13, gz + dz), '#f1c40f'); this.colliders.addCircle(gx, gz + dz, 1); }
    B.add(new THREE.BoxGeometry(2, 2, 34), mat(gx, 26, gz), '#f1c40f');
    B.add(new THREE.BoxGeometry(30, 1.6, 1.6), mat(gx - 10, 24, gz), '#f1c40f');
  }

  // Ocampo's walled estate: white mansion, pool, palms, gate on the south side.
  _villa(B, N, x0, z0, x1, z1) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, wall = '#f6efe4';
    B.add(new THREE.BoxGeometry(w, 0.14, d), mat(cx, 0.07, cz), '#79c07a');
    for (const [ax, az, lw, ld] of [[cx, z1, w, 0.8], [x0, cz, 0.8, d], [x1, cz, 0.8, d], [x0 + w * 0.2, z0, w * 0.4, 0.8], [x1 - w * 0.2, z0, w * 0.4, 0.8]]) {
      B.add(new THREE.BoxGeometry(lw, 2.4, ld), mat(ax, 1.2, az), wall); this.colliders.addBox(ax - lw / 2, az - ld / 2, ax + lw / 2, az + ld / 2);
    }
    // mansion
    const mx = cx, mz = cz + 10, mw = 30, md = 16, mh = 11;
    B.add(new THREE.BoxGeometry(mw, mh, md), mat(mx, mh / 2, mz), '#fbf6ee');
    B.add(new THREE.BoxGeometry(mw + 1.5, 0.6, md + 1.5), mat(mx, mh + 0.3, mz), '#d9c7a8');
    B.add(new THREE.BoxGeometry(12, 4, 10), mat(mx, mh + 2.6, mz), '#fbf6ee');
    for (let i = -3; i <= 3; i++) { B.add(new THREE.CylinderGeometry(0.4, 0.45, 7, 10), mat(mx + i * 3.6, 3.5, mz - md / 2 - 2), '#ffffff'); this.colliders.addCircle(mx + i * 3.6, mz - md / 2 - 2, 0.45); }
    B.add(new THREE.BoxGeometry(mw, 0.5, 4.5), mat(mx, 7.2, mz - md / 2 - 2), '#fbf6ee');
    this.colliders.addBox(mx - mw / 2, mz - md / 2, mx + mw / 2, mz + md / 2);
    N.amber.add(new THREE.BoxGeometry(mw + 1.6, 0.12, 0.12), mat(mx, mh + 0.62, mz - md / 2 - 0.8), '#fff');
    B.add(new THREE.BoxGeometry(14, 0.3, 7), mat(cx, 0.15, cz - 12), '#e8dcc8'); // pool deck
    B.add(new THREE.BoxGeometry(12, 0.32, 5), mat(cx, 0.16, cz - 12), '#38d1d6');
    for (const [px, pz] of [[x0 + 4, z0 + 4], [x1 - 4, z0 + 4], [x0 + 4, z1 - 4], [x1 - 4, z1 - 4], [cx - 10, cz - 4], [cx + 10, cz - 4]]) this.palmSpots.push([px, pz, 1.25]);
    this.landmarks.VILLA = { x: cx, z: z0 - 2.5 };
  }
  // Okeelanta drug lab: murky ground, stilt shacks, chemical tanks.
  _lab(B, x0, z0, x1, z1) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = this.rng;
    B.add(new THREE.BoxGeometry(x1 - x0, 0.08, z1 - z0), mat(cx, 0.04, cz), '#4d5b3a');
    for (let i = 0; i < 5; i++) {
      const x = x0 + 8 + R() * (x1 - x0 - 16), z = z0 + 8 + R() * (z1 - z0 - 16);
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) B.add(new THREE.BoxGeometry(0.25, 1.4, 0.25), mat(x + dx, 0.7, z + dz), '#5b4630');
      B.add(new THREE.BoxGeometry(5, 3, 5), mat(x, 2.9, z), R() < 0.5 ? '#7b6a4f' : '#6a7b5a'); B.add(new THREE.BoxGeometry(5.8, 0.3, 5.8), mat(x, 4.5, z, 0, 0, 0.1), '#5a4a3a');
      this.colliders.addBox(x - 2.5, z - 2.5, x + 2.5, z + 2.5);
    }
    for (let i = 0; i < 4; i++) { const x = x1 - 6, z = z0 + 8 + i * 6; B.add(new THREE.CylinderGeometry(1.6, 1.6, 4, 14), mat(x, 2, z), '#c9d1c4'); this.colliders.addCircle(x, z, 1.7); }
    this.landmarks.LAB = { x: cx, z: cz };
  }

  // ---------------------------------------------------------------------------
  // West Solis: open land past the old seawall. Solis Bay International (runway,
  // apron, terminal, hangars, tower), warehouses and fields along the highway,
  // and Fort Calloway, a fenced army base that is off-limits to civilians.
  _buildWestside() {
    const W = CITY.west, R = this.rng, B = new Batch(3.5), RB = new Batch(9), MK = new Batch(), N = { cyan: new Batch(), pink: new Batch() };
    const grass = new THREE.Mesh(new THREE.BoxGeometry(460, 2, 580), new THREE.MeshStandardMaterial({ color: '#8fae6b', roughness: 1 }));
    grass.position.set(-530, -1.01, 0); grass.receiveShadow = true; this.scene.add(grass);
    const road = (cx, cz, w, d) => RB.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat(cx, 0.021, cz), '#3b3a45');
    for (const z of W.roadsZ) { road((-248 + W.roadX - 8) / 2, z, -248 - W.roadX + 8 + 16, 16); for (let x = -260; x > W.roadX + 10; x -= 9) MK.add(new THREE.PlaneGeometry(4, 0.25).rotateX(-Math.PI / 2), mat(x, 0.03, z), '#fff6c8'); }
    road(W.roadX, 0, 16, 524);
    for (let z = -250; z < 250; z += 9) if (!W.roadsZ.some(q => Math.abs(q - z) < 10)) MK.add(new THREE.PlaneGeometry(0.25, 4).rotateX(-Math.PI / 2), mat(W.roadX, 0.03, z), '#fff6c8');
    // airport: runway with centre line + edge lights, apron, terminal, hangars, tower
    const rw = W.runway; road((rw.x0 + rw.x1) / 2, rw.z, rw.x1 - rw.x0 + 20, rw.w);
    for (let x = rw.x0; x < rw.x1; x += 14) MK.add(new THREE.PlaneGeometry(7, 0.5).rotateX(-Math.PI / 2), mat(x, 0.03, rw.z), '#ffffff');
    for (const e of [-1, 1]) for (let x = rw.x0; x <= rw.x1; x += 20) N.cyan.add(new THREE.BoxGeometry(0.5, 0.35, 0.5), mat(x, 0.2, rw.z + e * (rw.w / 2 + 1)), '#fff');
    for (const x of [rw.x0 + 6, rw.x1 - 6]) for (let k = -5; k <= 5; k++) MK.add(new THREE.PlaneGeometry(1.2, 6).rotateX(-Math.PI / 2), mat(x, 0.03, rw.z + k * 2.4), '#ffffff');
    const a = W.apron; road((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2, a.x1 - a.x0, a.z1 - a.z0);
    road((a.x0 + a.x1) / 2, (a.z1 + rw.z - rw.w / 2) / 2, 18, rw.z - rw.w / 2 - a.z1 + 1); // taxiway
    // terminal: long glass-and-stucco building with a neon sign
    const tx = -700, tz = 205; B.add(new THREE.BoxGeometry(34, 12, 56), mat(tx, 6, tz), '#f2efe8'); B.add(new THREE.BoxGeometry(36, 1, 58), mat(tx, 12.5, tz), '#2fb6c9');
    this.colliders.addBox(tx - 17, tz - 28, tx + 17, tz + 28);
    for (let k = -3; k <= 3; k++) B.add(new THREE.BoxGeometry(0.3, 8, 6), mat(tx + 17.1, 5, tz + k * 7.5), '#203040');
    this._sign('SOLIS BAY INTL', new THREE.Color('#2ff3ff'), false, 26, 3.2, mat(tx + 17.6, 9.6, tz, Math.PI / 2), "'Monoton'");
    // hangars (curved roof), control tower
    for (const hz of [190, 224]) { const hx = -330; B.add(new THREE.BoxGeometry(30, 9, 26), mat(hx, 4.5, hz), '#c8ccd2'); B.add(new THREE.CylinderGeometry(13, 13, 30, 16, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), mat(hx, 9, hz), '#aeb4bc'); this.colliders.addBox(hx - 15, hz - 13, hx + 15, hz + 13); }
    const cx = -620, cz = 186; B.add(new THREE.CylinderGeometry(2.4, 3, 26, 10), mat(cx, 13, cz), '#efe8dc'); B.add(new THREE.CylinderGeometry(5, 4, 4, 10), mat(cx, 28, cz), '#203040'); B.add(new THREE.CylinderGeometry(5.4, 5.4, 0.6, 10), mat(cx, 30.3, cz), '#efe8dc');
    N.pink.add(new THREE.BoxGeometry(0.6, 0.6, 0.6), mat(cx, 31.2, cz), '#fff'); this.colliders.addCircle(cx, cz, 3.1);
    this.landmarks.AIRPORT = { x: -500, z: 205 };
    // warehouses + gas station along the highway, fields with irrigation rows
    for (const [x, z] of [[-360, -40], [-430, -45], [-360, 40], [-430, 45], [-520, 40]]) { const w = 30 + R() * 14, d = 22, h = 8 + R() * 5; B.add(new THREE.BoxGeometry(w, h, d), mat(x, h / 2, z + Math.sign(z) * 4), ['#d9cdb8', '#c7b8a0', '#a9b6b8'][Math.floor(R() * 3)]); B.add(new THREE.BoxGeometry(w + 1, 0.6, d + 1), mat(x, h + 0.3, z + Math.sign(z) * 4), '#7d7a74'); this.colliders.addBox(x - w / 2, z + Math.sign(z) * 4 - d / 2, x + w / 2, z + Math.sign(z) * 4 + d / 2); }
    const gx = -560, gz = -30; B.add(new THREE.BoxGeometry(16, 0.4, 10), mat(gx, 5.4, gz), '#ff5470'); for (const [dx, dz] of [[-6, -3.5], [6, -3.5], [-6, 3.5], [6, 3.5]]) { B.add(new THREE.BoxGeometry(0.5, 5.2, 0.5), mat(gx + dx, 2.6, gz + dz), '#eee'); this.colliders.addCircle(gx + dx, gz + dz, 0.4); }
    N.pink.add(new THREE.BoxGeometry(16.2, 0.2, 0.2), mat(gx, 5.15, gz - 5.05), '#fff'); B.add(new THREE.BoxGeometry(10, 4, 7), mat(gx, 2, gz - 12), '#f4efe6'); this.colliders.addBox(gx - 5, gz - 15.5, gx + 5, gz - 8.5);
    for (let k = 0; k < 9; k++) B.add(new THREE.BoxGeometry(90, 0.25, 2.2), mat(-470, 0.12, 90 + k * 6), k % 2 ? '#6f8f45' : '#8aa654');
    for (let k = 0; k < 9; k++) B.add(new THREE.BoxGeometry(90, 0.25, 2.2), mat(-470, 0.12, -90 - k * 6), k % 2 ? '#b59b52' : '#c9b066');
    for (let i = 0; i < 26; i++) { const x = -320 - R() * 400, z = -140 + R() * 280; if (Math.abs(z) < 14 || Math.abs(x - W.roadX) < 14) continue; this.palmSpots.push([x, z, 0.9 + R() * 0.4]); }
    // Fort Calloway: perimeter wall with a gate on the access road, barracks, towers, helipad
    const b = W.base, bc = '#7d8366';
    B.add(new THREE.BoxGeometry(b.x1 - b.x0, 0.06, b.z1 - b.z0), mat((b.x0 + b.x1) / 2, 0.03, (b.z0 + b.z1) / 2), '#8a8a7a');
    const wallSeg = (x0, z0, x1, z1) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.abs(x1 - x0) || 1, d = Math.abs(z1 - z0) || 1; B.add(new THREE.BoxGeometry(w, 3.2, d), mat(cx, 1.6, cz), '#b9b59c'); this.colliders.addBox(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2); };
    wallSeg(b.x0, b.z1, W.roadX - 10, b.z1); wallSeg(W.roadX + 10, b.z1, b.x1, b.z1); wallSeg(b.x0, b.z0, b.x0, b.z1); wallSeg(b.x1, b.z0, b.x1, b.z1);
    for (const sx of [-1, 1]) { B.add(new THREE.BoxGeometry(1.2, 5, 1.2), mat(W.roadX + sx * 10, 2.5, b.z1), '#d9d4bc'); }
    B.add(new THREE.BoxGeometry(20, 0.4, 0.4), mat(W.roadX, 4.6, b.z1), '#ffcc00');
    for (let i = 0; i < 6; i++) { const x = b.x0 + 40 + i * 38, z = b.z0 + 30; if (Math.abs(x - W.roadX) < 20) continue; B.add(new THREE.BoxGeometry(28, 5, 12), mat(x, 2.5, z), bc); B.add(new THREE.BoxGeometry(29, 0.5, 13), mat(x, 5.2, z), '#5f644e'); this.colliders.addBox(x - 14, z - 6, x + 14, z + 6); }
    for (const [x, z] of [[b.x0 + 4, b.z1 - 4], [b.x1 - 4, b.z1 - 4], [b.x0 + 4, b.z0 + 4], [b.x1 - 4, b.z0 + 4]]) { for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) B.add(new THREE.BoxGeometry(0.3, 9, 0.3), mat(x + dx, 4.5, z + dz), '#6b6b5c'); B.add(new THREE.BoxGeometry(4.4, 2.4, 4.4), mat(x, 10, z), '#6b705a'); this.colliders.addBox(x - 2, z - 2, x + 2, z + 2); }
    B.add(new THREE.CylinderGeometry(9, 9, 0.12, 24), mat(-420, 0.07, -250), '#5c5c55'); MK.add(new THREE.PlaneGeometry(5, 7).rotateX(-Math.PI / 2), mat(-420, 0.14, -250), '#ffffff');
    this.landmarks.BASE = { x: W.roadX, z: b.z1 + 6 };
    const bm = B.build(this.buildingMat); bm.castShadow = bm.receiveShadow = true; this.scene.add(bm);
    const rm = RB.build(this.roadMat); rm.receiveShadow = true; this.scene.add(rm);
    const mm = MK.build(this.markMat); mm.receiveShadow = true; this.scene.add(mm);
    for (const k of ['cyan', 'pink']) this.scene.add(N[k].build(this.neonMats[k]));
    // extend the road graph so traffic and police can drive out here
    const G = this.graph, link = (p, q) => { p.nbrs.push(q); q.nbrs.push(p); };
    const ws = W.roadsZ.map((z, k) => { const n = { id: 1000 + k, i: -1, j: -1, x: W.roadX, z, nbrs: [] }; G.nodes.push(n); return n; });
    link(ws[0], ws[1]); link(ws[1], ws[2]);
    for (const n of ws) { const c = G.nodes.find(q => q.x === -240 && q.z === n.z); if (c) link(c, n); }
  }

  _buildOceanDrive() {
    const B = this._B || new Batch(); const X = CITY.oceanDriveX + CITY.roadW / 2;
    // promenade grass strip, low pastel wall
    const pb = new Batch();
    pb.add(new THREE.BoxGeometry(CITY.promenadeEnd - X - 4, 0.16, 560), mat((X + 4 + CITY.promenadeEnd) / 2, 0.08, 0), '#8fd487');
    pb.add(new THREE.BoxGeometry(0.8, 0.9, 560), mat(CITY.promenadeEnd - 0.4, 0.45, 0), '#f6d9c4');
    // Beach: gentle slope into the water
    const sand = new THREE.PlaneGeometry(80, 580, 16, 1).rotateX(-Math.PI / 2);
    const p = sand.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + CITY.promenadeEnd + 40; p.setY(i, this.groundHeight(x, 0)); }
    sand.computeVertexNormals();
    pb.add(sand, mat(CITY.promenadeEnd + 40, 0, 0), '#f2dcb0');
    // Lifeguard towers — pastel huts on stilts
    const towerCols = ['#ff8fb8', '#5fd6d0', '#ffd36b'];
    [-150, -20, 110, 220].forEach((z, i) => {
      const x = 270, gy = this.groundHeight(x, z), c = towerCols[i % 3];
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pb.add(new THREE.BoxGeometry(0.2, 2.4, 0.2), mat(x + dx * 1.2, gy + 1.2, z + dz * 1.2), '#f5f0e6');
      pb.add(new THREE.BoxGeometry(3.4, 2.2, 3.4), mat(x, gy + 3.5, z), c);
      pb.add(new THREE.BoxGeometry(4, 0.3, 4), mat(x, gy + 4.75, z), '#f5f0e6');
      pb.add(new THREE.BoxGeometry(1.2, 0.15, 4), mat(x - 3, gy + 1.3, z, 0, 0, -0.6), '#f5f0e6');
      this.colliders.addBox(x - 1.4, z - 1.4, x + 1.4, z + 1.4);
    });
    // Sunset Marina pier
    pb.add(new THREE.BoxGeometry(48, 0.5, 5), mat(282, 0.25, 230), '#b08a62');
    for (let x = 262; x <= 304; x += 6) for (const dz of [-2.3, 2.3]) pb.add(new THREE.CylinderGeometry(0.2, 0.2, 3, 6), mat(x, -1, 230 + dz), '#6b5038');
    // Solis Air Tours helipads on the sand
    for (const z of [-190, -215, -231]) { const gy = this.groundHeight(265, z); pb.add(new THREE.CylinderGeometry(6.5, 6.5, 0.2, 20), mat(265, gy + 0.1, z), '#d8d2c4'); pb.add(new THREE.BoxGeometry(0.7, 0.04, 4.2), mat(263.6, gy + 0.22, z), '#ff2f8f'); pb.add(new THREE.BoxGeometry(0.7, 0.04, 4.2), mat(266.4, gy + 0.22, z), '#ff2f8f'); pb.add(new THREE.BoxGeometry(2.2, 0.04, 0.7), mat(265, gy + 0.22, z), '#ff2f8f'); }
    this.landmarks.HELIPAD = { x: 262, z: -190 };
    const pm = pb.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); pm.receiveShadow = true; pm.castShadow = true; this.scene.add(pm);
    // Ocean Drive palms: both sides + promenade rows
    for (let z = -268; z <= 268; z += 14) {
      if (CITY.roads.some(r => Math.abs(z - r) < 12)) continue;
      this.palmSpots.push([X + 2.2, z, 1.15]);
      if ((z / 14) % 2 === 0) this.palmSpots.push([X + 9, z + 7, 1.3]);
    }
    // Water
    this.waterUniforms = { uTime: { value: 0 }, uDeep: { value: new THREE.Color('#0d5f7a') }, uShallow: { value: new THREE.Color('#38d1c6') }, uSky: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() }, uFog: { value: new THREE.Color() }, uFogD: { value: 0.0016 }, uNight: { value: 0 } };
    const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000, 120, 120).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.waterUniforms, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG }));
    water.position.y = CITY.waterY; this.scene.add(water);
  }

  // Beach slope height (0 on land, negative on the sand towards the water).
  groundHeight(x, z) { return x > 1800 ? 0 : x > CITY.promenadeEnd ? -(x - CITY.promenadeEnd) * 0.022 : 0; }
  surfaceAt(x, z) {
    if (x < -296) { const W = CITY.west, r = W.runway, a = W.apron, b = W.base;
      if (Math.abs(z - r.z) < r.w / 2 && x > r.x0 - 10 && x < r.x1 + 10) return 'road';
      if (x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1) return 'road';
      if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return 'road';
      if (Math.abs(x - W.roadX) < 8.5 && Math.abs(z) < 262) return 'road';
      if (W.roadsZ.some(rz => Math.abs(z - rz) < 8.5)) return 'road';
      return 'grass';
    }
    return x > CITY.promenadeEnd ? 'sand' : (x > CITY.oceanDriveX + CITY.roadW / 2 + 4 ? 'grass' : 'road'); }

  _buildStreetFurniture() {
    const R = this.rng, { roads, roadW } = CITY;
    // Street palms along every road (both sides, avoiding intersections)
    for (const r of roads) for (let s = -262; s <= 262; s += 26) {
      if (roads.some(q => Math.abs(s - q) < 14)) continue;
      if (r !== CITY.oceanDriveX && R() < 0.55) this.palmSpots.push([r - roadW / 2 - 2.2, s, 0.9 + R() * 0.3]);
      if (R() < 0.45) this.palmSpots.push([s, r + roadW / 2 + 2.2, 0.9 + R() * 0.3]);
    }
    this._buildPalms();
    // Street lamps: poles in the building batch, glowing heads + light pools.
    const poles = new Batch(), heads = new Batch();
    const lampPos = [];
    for (const r of roads) for (let s = -250; s <= 250; s += 40) {
      if (roads.some(q => Math.abs(s - q) < 14)) continue;
      lampPos.push([r + roadW / 2 + 1.2, s, -1, 0], [s + 20, r - roadW / 2 - 1.2, 0, 1]);
    }
    for (const [x, z, dx, dz] of lampPos) {
      poles.add(new THREE.CylinderGeometry(0.12, 0.16, 7, 6), mat(x, 3.5, z), '#d8d3cc');
      poles.add(new THREE.BoxGeometry(Math.abs(dx) * 2 + 0.2, 0.15, Math.abs(dz) * 2 + 0.2), mat(x + dx, 7, z + dz), '#d8d3cc');
      heads.add(new THREE.BoxGeometry(0.9, 0.18, 0.5), mat(x + dx * 2, 6.88, z + dz * 2, dz ? Math.PI / 2 : 0), '#fff');
      this.colliders.addCircle(x, z, 0.3);
      this._glowPool(mat(x + dx * 2.5, 0.06, z + dz * 2.5), new THREE.Color('#ffb46a'), 11, 11);
    }
    const pm = poles.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 })); pm.castShadow = true; this.scene.add(pm);
    this.lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc98a'), toneMapped: false });
    this.scene.add(heads.build(this.lampMat));
    // Light pools / neon reflections: additive ground decals, brighter when wet.
    const tex = radialTex(); const pools = new Batch();
    for (const p of this._pools) pools.add(new THREE.PlaneGeometry(p.w, p.d).rotateX(-Math.PI / 2), p.M, p.color);
    this.poolMat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 });
    const poolMesh = pools.build(this.poolMat); poolMesh.renderOrder = 1; this.scene.add(poolMesh);
  }

  _buildPalms() {
    // Trunk: stacked tapered segments along a gentle curve (ring texture for free).
    const parts = [], pts = [];
    for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push(new THREE.Vector3(Math.pow(t, 2) * 1.6, t * 9, 0)); }
    for (let i = 0; i < 7; i++) {
      const a = pts[i], b = pts[i + 1], len = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(0.2 - i * 0.012, 0.26 - i * 0.012, len * 1.04, 7);
      const dir = b.clone().sub(a).normalize(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      parts.push(g);
    }
    const trunk = mergeGeometries(parts);
    // Crown: drooping V-shaped fronds
    const fronds = [], top = pts[7];
    for (let k = 0; k < 9; k++) {
      const g = new THREE.PlaneGeometry(1.1, 4.6, 2, 8); const p = g.attributes.position, c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i) + 2.3, t = y / 4.6;
        const w = Math.sin(Math.PI * Math.min(1, t * 1.15)) * (x);
        p.setXYZ(i, w, -t * t * 2.4 + Math.abs(x) * 0.5, y);
        const gc = new THREE.Color().setHSL(0.27 + t * 0.04, 0.55, 0.22 + t * 0.12); c.set([gc.r, gc.g, gc.b], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.applyMatrix4(new THREE.Matrix4().compose(top, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, k / 9 * Math.PI * 2 + 0.3, 0, 'YXZ')), new THREE.Vector3(1, 1, 1)));
      fronds.push(g);
    }
    const crown = mergeGeometries(fronds); crown.computeVertexNormals();
    const n = this.palmSpots.length;
    const tm = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#8a6a4f', roughness: 1 }), n);
    this.palmMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    // Gentle wind sway on the fronds
    this.palmMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.skyUniforms.uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime*1.3 + instanceMatrix[3].x*0.2 + instanceMatrix[3].z*0.13);
         transformed.x += sway * 0.12 * max(position.y-8.5,0.0);
         transformed.z += cos(uTime*1.1 + instanceMatrix[3].x*0.17) * 0.08 * max(position.y-8.5,0.0);`);
    };
    const cm = new THREE.InstancedMesh(crown, this.palmMat, n);
    const M = new THREE.Matrix4(), R = this.rng;
    this.palmSpots.forEach(([x, z, s], i) => {
      M.compose(new THREE.Vector3(x, this.groundHeight(x, z), z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * Math.PI * 2, 0)), new THREE.Vector3(s, s * (0.9 + R() * 0.25), s));
      tm.setMatrixAt(i, M); cm.setMatrixAt(i, M); this.colliders.addCircle(x, z, 0.35 * s);
    });
    tm.castShadow = cm.castShadow = true; tm.receiveShadow = true;
    this.scene.add(tm, cm);
  }

  _buildBackdrop() {
    // Distant mainland skyline silhouettes so the sunset has something to sit behind.
    const b = new Batch(), R = makeRng(42);
    for (let i = 0; i < 160; i++) {
      const a = Math.PI * 0.45 + R() * Math.PI * 1.1, r = 1080 + R() * 320;
      const x = Math.cos(a) * r - 120, z = Math.sin(a) * r, w = 18 + R() * 36, h = 20 + R() * R() * 150;
      b.add(new THREE.BoxGeometry(w, h, w), mat(x, h / 2 - 1, z), R() < 0.5 ? '#6c6a86' : '#857a92');
    }
    for (let i = 0; i < 6; i++) b.add(new THREE.BoxGeometry(260, 4, 260), mat(Math.cos(Math.PI * (0.55 + i * 0.18)) * 1200 - 120, 0, Math.sin(Math.PI * (0.55 + i * 0.18)) * 1200), '#4c6a50');
    const m = b.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); this.scene.add(m);
  }

  // Ambient speedboat cutting across the bay (photo mode repositions it).
  _buildBoat() {
    const g = new THREE.Group(), b = new Batch();
    const hull = new THREE.Shape(); hull.moveTo(-5, 0); hull.lineTo(4, 0); hull.lineTo(6.5, 0.9); hull.lineTo(-5, 1.2); hull.lineTo(-5, 0);
    const hg = new THREE.ExtrudeGeometry(hull, { depth: 2.4, bevelEnabled: false }); hg.translate(0, 0, -1.2); hg.rotateY(-Math.PI / 2);
    b.add(hg, new THREE.Matrix4(), '#fbfbfb');
    b.add(new THREE.BoxGeometry(2.42, 0.25, 8), mat(0, 0.7, 0.5), '#1fb5c9');
    b.add(new THREE.BoxGeometry(2.0, 0.6, 1.6), mat(0, 1.5, -0.6), '#ff4f8f');
    b.add(new THREE.BoxGeometry(1.8, 0.7, 0.1), mat(0, 1.9, 0.6, 0, -0.5), '#223344');
    g.add(b.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 })));
    // wake: additive white streaks
    const wm = new THREE.MeshBasicMaterial({ map: radialTex(), transparent: true, opacity: 0.8, depthWrite: false, color: 0xffffff });
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(7, 40).rotateX(-Math.PI / 2), wm); wake.position.set(0, 0.15, -22); g.add(wake);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.boat = g; this.boatPath = { x: 330, z: -300, dir: 1, speed: 22 }; this.scene.add(g);
  }

  // --- Weather: rain streaks around the camera, lightning, sun lens flare --------
  _buildWeather() {
    const N = 2600, pos = new Float32Array(N * 6); this.rainN = N; this.rainPos = pos; this.rainSeed = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.rainSeed[i * 3] = Math.random() * 80 - 40; this.rainSeed[i * 3 + 1] = Math.random() * 40; this.rainSeed[i * 3 + 2] = Math.random() * 80 - 40; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xaab8d0, transparent: true, opacity: 0, depthWrite: false });
    this.rainLines = new THREE.LineSegments(g, this.rainMat); this.rainLines.frustumCulled = false; this.scene.add(this.rainLines);
    const fl = new Lensflare(), core = flareTex(true), ring = flareTex(false);
    fl.addElement(new LensflareElement(core, 420, 0, new THREE.Color(1, 0.85, 0.7)));
    fl.addElement(new LensflareElement(ring, 80, 0.5, new THREE.Color(1, 0.4, 0.7)));
    fl.addElement(new LensflareElement(ring, 120, 0.75, new THREE.Color(0.4, 0.9, 1)));
    fl.addElement(new LensflareElement(ring, 60, 0.95, new THREE.Color(1, 0.8, 0.4)));
    this.flare = fl; this.scene.add(fl);
  }
  setWeather(w) { this.forceWeather = w; }
  _updateWeather(dt, camera, sunDir) {
    // pick weather every few in-game hours unless the player forced it
    this.weatherT -= dt * this.timeScale;
    if (this.weatherT <= 0) { this.weatherT = 3 + Math.random() * 4; this.rainTarget = Math.random() < 0.3 ? 1 : 0; }
    const target = this.forceWeather === 'rain' ? 1 : this.forceWeather === 'clear' ? 0 : this.rainTarget;
    this.rain += (target - this.rain) * Math.min(1, dt * 0.25);
    this.rainMat.opacity = this.rain * 0.45; this.rainLines.visible = this.rain > 0.02;
    if (this.rainLines.visible && camera) {
      const P = this.rainPos, S = this.rainSeed, c = camera.position, fall = (this.t * 32) % 40;
      for (let i = 0; i < this.rainN; i++) {
        const x = c.x + S[i * 3], z = c.z + S[i * 3 + 2]; let y = c.y + 20 - ((S[i * 3 + 1] + fall) % 40);
        P.set([x, y, z, x + 0.12, y - 1.1, z + 0.05], i * 6);
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }
    // lightning
    this.lightning = Math.max(0, this.lightning - dt * 6);
    if (this.rain > 0.7 && Math.random() < dt * 0.06) { this.lightning = 1; setTimeout(() => this.onThunder?.(), 400 + Math.random() * 1500); }
    if (this.flare) { this.flare.position.copy(camera ? camera.position : new THREE.Vector3()).addScaledVector(sunDir, 1400); this.flare.visible = sunDir.y > -0.02 && this.rain < 0.3 && !this.hideFlare; }
  }

  // --- Time of day ---------------------------------------------------------
  setHour(h) { this.hour = ((h % 24) + 24) % 24; }
  get clockText() { const h = Math.floor(this.hour), m = Math.floor((this.hour - h) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

  _palette(h) {
    let a = SKY_KEYS[0], b = SKY_KEYS[1];
    for (let i = 0; i < SKY_KEYS.length - 1; i++) if (h >= SKY_KEYS[i].h && h <= SKY_KEYS[i + 1].h) { a = SKY_KEYS[i]; b = SKY_KEYS[i + 1]; break; }
    const t = (h - a.h) / Math.max(1e-6, b.h - a.h), s = t * t * (3 - 2 * t);
    const o = this._pal || (this._pal = { top: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color() });
    o.top.copy(a.top).lerp(b.top, s); o.hor.copy(a.hor).lerp(b.hor, s); o.sun.copy(a.sun).lerp(b.sun, s);
    for (const k of ['sunI', 'hemi', 'exp', 'night']) o[k] = a[k] + (b[k] - a[k]) * s;
    return o;
  }

  update(dt, focus = new THREE.Vector3(), camera = null) {
    this.t += dt;
    if (!this.paused) this.setHour(this.hour + dt * this.timeScale);
    const P = this._palette(this.hour); this.night = P.night;
    if (this.rain > 0.01) { const grey = new THREE.Color('#5a5f6e'), k = this.rain * 0.6; P.top.lerp(grey, k); P.hor.lerp(grey.clone().multiplyScalar(1.3), k); P.sunI *= 1 - this.rain * 0.7; }
    // Sun path: rises east (+x, over the bay), sets west behind the skyline.
    const ang = (this.hour - 6.5) / 13 * Math.PI; // sunrise 6:30, sunset 19:30
    const sunDir = new THREE.Vector3(Math.cos(ang), Math.sin(ang) * 0.92, -0.35).normalize();
    const lightDir = sunDir.y > 0.05 ? sunDir.clone() : new THREE.Vector3(-0.4, 0.85, 0.3).normalize(); // moonlight from high
    if (sunDir.y > -0.05 && sunDir.y < 0.12) lightDir.copy(sunDir).setY(Math.max(sunDir.y, 0.12)).normalize();
    const U = this.skyUniforms;
    U.uTop.value.copy(P.top); U.uHor.value.copy(P.hor); U.uSun.value.copy(P.sun); U.uSunDir.value.copy(sunDir); U.uNight.value = P.night; U.uTime.value = this.t;
    if (camera) this.sky.position.copy(camera.position);
    // Lights
    this.sun.color.copy(P.sun); this.sun.intensity = P.sunI;
    this.sun.position.copy(focus).addScaledVector(lightDir, 160); this.sun.target.position.copy(focus);
    this.hemi.color.copy(P.top).lerp(new THREE.Color(1, 0.97, 0.94), 0.65); this.hemi.groundColor.copy(P.hor).lerp(new THREE.Color('#c8b8a8'), 0.5).multiplyScalar(0.5); this.hemi.intensity = P.hemi + this.lightning * 3;
    this.scene.fog.color.copy(P.hor).lerp(P.top, 0.25);
    this.exposure = P.exp;
    // Water
    const W = this.waterUniforms; W.uTime.value = this.t; W.uSky.value.copy(P.hor).lerp(P.top, 0.35); W.uSun.value.copy(P.sun); W.uSunDir.value.copy(sunDir); W.uFog.value.copy(this.scene.fog.color); W.uNight.value = P.night;
    W.uDeep.value.set('#0d5f7a').lerp(new THREE.Color('#050b24'), P.night); W.uShallow.value.set('#38d1c6').lerp(new THREE.Color('#0b2a40'), P.night);
    // Wet streets: after dark the asphalt turns glossy and picks up neon.
    this._updateWeather(dt, camera, sunDir);
    const wetTarget = this.wetOverride ?? Math.max(this.rain, Math.min(1, P.night * 1.2));
    this.wetness += (wetTarget - this.wetness) * Math.min(1, dt * 0.5 + (dt === 0 ? 1 : 0));
    this.roadMat.roughness = 0.9 - this.wetness * 0.6; this.scene.fog.density = 0.0016 + this.rain * 0.0022; this.roadMat.metalness = this.wetness * 0.35;
    this.roadMat.color.setScalar(1 - this.wetness * 0.35);
    this.markMat.roughness = this.roadMat.roughness;
    // Night lighting
    const n = P.night;
    this.windowMat.emissiveIntensity = n * 1.6;
    this.lampMat.color.set('#ffc98a').multiplyScalar(0.4 + n * 3.2);
    const nn = Math.max(n, this.neonOverride ?? 0); // photo mode can force the neon on
    this.poolMat.opacity = nn * (0.35 + this.wetness * 0.45);
    for (const k in this.neonMats) this.neonMats[k].color.copy(NEON[k]).multiplyScalar(0.7 + nn * 1.8);
    for (const s of this.neonSigns) {
      let k = 0.9 + nn * 1.5;
      if (s.flick) { const f = Math.sin(this.t * 23 + s.ph) + Math.sin(this.t * 7.3 + s.ph * 2); if (f > 1.75) k *= 0.15; }
      s.mesh.material.color.copy(s.base).multiplyScalar(k);
    }
    // Reflection environment from the sky, refreshed every couple of seconds.
    this._envTimer -= dt;
    if (this._envTimer <= 0) {
      this._envTimer = 2.5; const rt = this.pmrem.fromScene(this.envScene, 0.02);
      if (this._envRT) this._envRT.dispose(); this._envRT = rt; this.scene.environment = rt.texture;
    }
    this.scene.environmentIntensity = 0.35 + (1 - n) * 0.5; // r160 ignores this; kept for newer three
    // Boat
    if (!this.boatPinned) {
      const bp = this.boatPath; bp.z += bp.dir * bp.speed * dt;
      if (bp.z > 340 || bp.z < -340) { bp.dir *= -1; bp.x = 300 + Math.random() * 90; }
      this.boat.position.set(bp.x, CITY.waterY + 0.1 + Math.sin(this.t * 3) * 0.08, bp.z);
      this.boat.rotation.set(-0.06, bp.dir > 0 ? 0 : Math.PI, Math.sin(this.t * 2.1) * 0.03);
    }
  }
}
