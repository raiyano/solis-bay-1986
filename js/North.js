// =============================================================================
// North.js — Palmetto Heights, the district north of downtown (z 289 → 600).
//
// Four new east-west avenues (z = 320, 400, 480, 560) carry the downtown grid
// north. Blocks mix leafy suburbs (pitched roofs, pools, fences), a shopping
// mall with a parking lot, the Solis Coliseum stadium, the Sunset Motel, a golf
// park with a lake, a school with a court, a fire station and a chapel, plus
// Art Deco hotels continuing along Ocean Drive. Everything is batched into the
// same merged meshes as downtown, so the extra district costs few draw calls.
// =============================================================================
import * as THREE from 'three';
import { CITY, Batch, mat, PASTELS, NEON_KEYS, NEON, TEX } from './World.js';

export const NORTH = { zs: [320, 400, 480, 560], z0: 289, z1: 600, x0: -300, x1: 258 };

const ROOFS = ['#b5523b', '#8a4a3a', '#5b6b7a', '#c9a27a', '#3f5f58', '#a8553f'];
function prism(w, h, d) { // gable roof: triangle (w x h) extruded along d, centred
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2); return g;
}

// Called from World._buildBlocks() with the shared batches (before they are built).
export function buildNorth(world, B, W, N) {
  const R = world.rng, C = world.colliders, { roads, roadW, sidewalk } = CITY, ZS = [240, ...NORTH.zs];
  const box = (w, h, d, x, y, z, col, solid = true, ry = 0) => { B.add(new THREE.BoxGeometry(w, h, d), mat(x, y, z, ry), col); if (solid) { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2; C.addBox(x - hw, z - hd, x + hw, z + hd); } };
  const flat = (w, d, x, z, col, y = 0.04) => B.add(new THREE.BoxGeometry(w, 0.08, d), mat(x, y, z), col);
  const pick = (a) => a[Math.floor(R() * a.length)];
  world.landmarks.NORTH = { x: 0, z: 440 };

  // ---- land, seawall, roads ---------------------------------------------------
  const tiles = TEX.tiles(); tiles.repeat.set((NORTH.x1 - NORTH.x0) / 3, (NORTH.z1 - NORTH.z0) / 3);
  const land = new THREE.Mesh(new THREE.BoxGeometry(NORTH.x1 - NORTH.x0, 2, NORTH.z1 - NORTH.z0), new THREE.MeshStandardMaterial({ color: '#efe5d6', map: tiles, roughness: 0.92 }));
  land.position.set((NORTH.x0 + NORTH.x1) / 2, -1, (NORTH.z0 + NORTH.z1) / 2 - 0.5); land.receiveShadow = true; world.scene.add(land);
  const sand = new THREE.Mesh(new THREE.BoxGeometry(18, 2, NORTH.z1 - NORTH.z0), new THREE.MeshStandardMaterial({ color: '#f2dcb0', roughness: 1 }));
  sand.position.set(NORTH.x1 + 8, -1.15, (NORTH.z0 + NORTH.z1) / 2 - 0.5); world.scene.add(sand);
  box(NORTH.x1 - NORTH.x0 + 18, 1.2, 1.2, (NORTH.x0 + NORTH.x1 + 18) / 2, 0.6, NORTH.z1 + 0.6, '#efe6d8', false);
  box(1.2, 1.2, NORTH.z1 - NORTH.z0, NORTH.x0 - 0.6, 0.6, (NORTH.z0 + NORTH.z1) / 2, '#efe6d8', false);
  C.addBox(NORTH.x0 - 3, NORTH.z0 - 2, NORTH.x0, NORTH.z1 + 3); C.addBox(NORTH.x0 - 3, NORTH.z1, NORTH.x1 + 20, NORTH.z1 + 3);
  C.addBox(-762, 289, NORTH.x0, 292); // West Solis's north shore stays closed

  const rb = new Batch(9), mk = new Batch(), xe = CITY.oceanDriveX + roadW / 2;
  for (const r of roads) rb.add(new THREE.PlaneGeometry(roadW, 568 - 288).rotateX(-Math.PI / 2), mat(r, 0.02, (568 + 288) / 2), '#3b3a45');
  for (const z of NORTH.zs) rb.add(new THREE.PlaneGeometry(xe + 288, roadW).rotateX(-Math.PI / 2), mat((xe - 288) / 2, 0.021, z), '#3b3a45');
  for (let a = 0; a < roads.length; a++) for (let b = 0; b < ZS.length - 1; b++) { // N-S centre lines between avenues
    const s0 = ZS[b] + roadW / 2 + 3, s1 = ZS[b + 1] - roadW / 2 - 3;
    for (const o of [-0.18, 0.18]) mk.add(new THREE.PlaneGeometry(0.16, s1 - s0).rotateX(-Math.PI / 2), mat(roads[a] + o, 0.03, (s0 + s1) / 2), '#ffcf3a');
  }
  for (const z of NORTH.zs) for (let a = 0; a < roads.length - 1; a++) { // E-W centre lines
    const s0 = roads[a] + roadW / 2 + 3, s1 = roads[a + 1] - roadW / 2 - 3;
    for (const o of [-0.18, 0.18]) mk.add(new THREE.PlaneGeometry(s1 - s0, 0.16).rotateX(-Math.PI / 2), mat((s0 + s1) / 2, 0.03, z + o), '#ffcf3a');
  }
  for (const x of roads) for (const z of NORTH.zs) for (let s = -6; s <= 6; s += 1.6) { const e = roadW / 2 + 1.6;
    mk.add(new THREE.PlaneGeometry(0.8, 3).rotateX(-Math.PI / 2), mat(x + s, 0.031, z + e), '#f4f1ea'); mk.add(new THREE.PlaneGeometry(0.8, 3).rotateX(-Math.PI / 2), mat(x + s, 0.031, z - e), '#f4f1ea');
    mk.add(new THREE.PlaneGeometry(3, 0.8).rotateX(-Math.PI / 2), mat(x + e, 0.031, z + s), '#f4f1ea'); mk.add(new THREE.PlaneGeometry(3, 0.8).rotateX(-Math.PI / 2), mat(x - e, 0.031, z + s), '#f4f1ea'); }
  // street palms
  for (const r of roads) for (let s = 262; s <= 590; s += 26) { if (ZS.some(q => Math.abs(s - q) < 14)) continue; if (r !== CITY.oceanDriveX && R() < 0.6) world.palmSpots.push([r - roadW / 2 - 2.2, s, 0.9 + R() * 0.3]); }
  for (const z of NORTH.zs) for (let s = -262; s <= 230; s += 26) { if (roads.some(q => Math.abs(s - q) < 14)) continue; if (R() < 0.5) world.palmSpots.push([s, z + roadW / 2 + 2.2, 0.9 + R() * 0.3]); }

  // ---- road graph: extend the grid north so traffic and police drive here ------
  const G = world.graph, link = (p, q) => { if (!p.nbrs.includes(q)) p.nbrs.push(q); if (!q.nbrs.includes(p)) q.nbrs.push(p); };
  const col = roads.map((x, i) => { const top = G.nodes.find(n => n.x === x && n.z === 240); let prev = top; return NORTH.zs.map((z, k) => { const n = { id: 3000 + i * 10 + k, i, j: CITY.roads.length + k, x, z, nbrs: [] }; G.nodes.push(n); if (prev) link(prev, n); prev = n; return n; }); });
  for (let k = 0; k < NORTH.zs.length; k++) for (let i = 0; i < roads.length - 1; i++) link(col[i][k], col[i + 1][k]);

  // ---- blocks ------------------------------------------------------------------
  const inset = roadW / 2 + sidewalk;
  const house = (x, z, ry) => {
    const w = 10 + R() * 3, d = 8 + R() * 3, h = 3.6 + (R() < 0.3 ? 3.2 : 0), wall = pick(['#fff3e2', '#f6d7c3', '#dff1ea', '#f9f0c8', '#e8e0f3', '#f4e1e8']);
    box(w, h, d, x, h / 2, z, wall, true, ry);
    B.add(prism(w + 1, 2.4, d + 1), mat(x, h, z, ry), pick(ROOFS));
    const fx = Math.sin(ry), fz = Math.cos(ry); // front direction
    box(1.4, 2.4, 0.2, x + fx * (d / 2 + 0.05), 1.2, z + fz * (d / 2 + 0.05), '#6b4a34', false, ry); // door
    for (const s of [-1, 1]) W.add(new THREE.PlaneGeometry(1.6, 1.3), mat(x + fx * (d / 2 + 0.06) + fz * s * w * 0.28, 2.0, z + fz * (d / 2 + 0.06) - fx * s * w * 0.28, ry), '#ffffff');
    if (R() < 0.35) { flat(6, 3.5, x - fx * (d / 2 + 3.5), z - fz * (d / 2 + 3.5), '#38d1d6', 0.12); } // backyard pool
    if (R() < 0.5) world.palmSpots.push([x + fz * (w / 2 + 2), z - fx * (w / 2 + 2), 0.8 + R() * 0.3]);
  };
  const suburb = (x0, z0, x1, z1) => {
    flat(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2, '#9cc07a', 0.03);
    const cx = (x0 + x1) / 2;
    for (const [side, zz] of [[-1, z0 + 9], [1, z1 - 9]]) for (let k = 0; k < 3; k++) house(x0 + 9 + k * ((x1 - x0 - 18) / 2), zz, side < 0 ? Math.PI : 0);
    if (R() < 0.6) house(cx, (z0 + z1) / 2, R() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
  };
  const sign = (text, key, x, y, z, ry, w = 16, h = 3) => world._sign(text, NEON[key], false, w, h, mat(x, y, z, ry), "'Monoton'");

  for (let bi = 0; bi < roads.length - 1; bi++) for (let bj = 0; bj < ZS.length - 1; bj++) {
    const x0 = roads[bi] + inset, x1 = roads[bi + 1] - inset, z0 = ZS[bj] + inset, z1 = ZS[bj + 1] - inset;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, bw = x1 - x0, bd = z1 - z0;
    if (bi === roads.length - 2) { // Ocean Drive keeps going: hotels facing the beach
      for (let k = 0; k < 3; k++) world._decoBuilding(B, W, N, x1 - 12, z0 + bd * (k + 0.5) / 3, bd / 3 - 3, 22, 12 + Math.floor(R() * 4) * 3.4, Math.PI / 2, PASTELS[Math.floor(R() * PASTELS.length)], bj === 1 && k === 1 ? 'RIVIERA' : bj === 3 && k === 0 ? 'COCONUT' : null, NEON_KEYS[(bj + k) % NEON_KEYS.length]);
      world._decoBuilding(B, W, N, x0 + 10, cz, bd - 6, 18, 18 + R() * 10, -Math.PI / 2, PASTELS[Math.floor(R() * PASTELS.length)], null, 'cyan');
    } else if (bi === 3 && bj === 3) { // Solis Coliseum
      flat(bw, bd, cx, cz, '#8a8a90', 0.03);
      const r = 24, seg = 28;
      for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; B.add(new THREE.BoxGeometry(2.2, 13, 5.6), mat(x, 6.5, z, -a), k % 2 ? '#f2ede4' : '#e6dfd2'); }
      for (let k = 0; k < seg; k++) { const a = (k + 0.5) / seg * Math.PI * 2; N.cyan.add(new THREE.BoxGeometry(0.2, 0.25, 5.5), mat(cx + Math.cos(a) * (r + 1.2), 12.6, cz + Math.sin(a) * (r + 1.2), -a), '#fff'); }
      C.addCircle(cx, cz, r + 1.5);
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = cx + dx * 25, z = cz + dz * 25; box(0.8, 22, 0.8, x, 11, z, '#cfd2d8'); N.amber.add(new THREE.BoxGeometry(3, 1.6, 0.6), mat(x, 22.5, z, Math.atan2(dx, dz)), '#fff'); }
      sign('SOLIS COLISEUM', 'pink', cx, 15.5, z0 - 0.5, Math.PI, 22, 3);
      world.landmarks.STADIUM = { x: cx, z: z0 - 4 };
    } else if (bi === 1 && bj === 1) { // Palmetto Plaza mall + parking
      flat(bw, bd, cx, cz, '#4a4954', 0.03);
      for (let k = -4; k <= 4; k++) for (const z of [z0 + 10, z0 + 20]) B.add(new THREE.BoxGeometry(0.2, 0.06, 4.5), mat(cx + k * 3, 0.07, z), '#f4f1ea');
      box(bw - 6, 9, 20, cx, 4.5, z1 - 11, '#f6e6d6'); box(bw - 4, 0.8, 22, cx, 9.4, z1 - 11, '#ff7aa8', false);
      for (let k = -3; k <= 3; k++) W.add(new THREE.PlaneGeometry(4.6, 4), mat(cx + k * 6.2, 3, z1 - 21.05, Math.PI), '#ffffff');
      sign('PALMETTO PLAZA', 'pink', cx, 11.6, z1 - 21.5, Math.PI, 24, 3.4);
      world.landmarks.MALL = { x: cx, z: z1 - 24 };
    } else if (bi === 4 && bj === 0) { // Sunset Motel: L-shape, two floors, pool
      flat(bw, bd, cx, cz, '#d9cdb8', 0.03);
      box(bw - 6, 7, 9, cx, 3.5, z1 - 6, '#ffd6a8'); box(9, 7, bd - 18, x0 + 6, 3.5, cz - 4, '#ffd6a8');
      box(bw - 6, 0.3, 2.2, cx, 3.6, z1 - 11.4, '#f4efe6', false);
      for (let k = 0; k < 6; k++) for (const y of [1.2, 4.8]) B.add(new THREE.BoxGeometry(1.2, 2.2, 0.1), mat(x0 + 14 + k * 6, y, z1 - 10.55), '#2fb6c9');
      flat(12, 6, cx + 8, cz - 6, '#38d1d6', 0.12);
      box(0.6, 12, 0.6, x1 - 3, 6, z0 + 3, '#e0dccf'); sign('SUNSET MOTEL', 'amber', x1 - 3, 12.5, z0 + 3.4, 0, 14, 3.4);
      world.landmarks.MOTEL = { x: cx, z: z1 - 13 };
    } else if (bi === 0 && (bj === 2 || bj === 3)) { // golf park with a lake
      flat(bw, bd, cx, cz, '#7fbf6a', 0.03);
      const lake = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 0.1, 28), new THREE.MeshStandardMaterial({ color: '#2f8fb0', roughness: 0.08, metalness: 0.4 }));
      lake.position.set(cx + (bj === 2 ? 6 : -8), 0.1, cz); lake.scale.z = 0.6; world.scene.add(lake);
      for (let k = 0; k < 7; k++) world.palmSpots.push([x0 + 4 + R() * (bw - 8), z0 + 4 + R() * (bd - 8), 1 + R() * 0.3]);
      flat(4, 4, cx - 14, cz + 14, '#a8e08a', 0.05); box(0.08, 2, 0.08, cx - 14, 1, cz + 14, '#fff', false); B.add(new THREE.BoxGeometry(0.8, 0.5, 0.05), mat(cx - 13.6, 1.8, cz + 14), '#ff2f8f');
      if (bj === 3) { box(16, 5, 10, cx, 2.5, z1 - 7, '#fff6ea'); B.add(prism(17, 2.4, 11), mat(cx, 5, z1 - 7), '#3f5f58'); sign('PALM LINKS', 'lime', cx, 6.6, z1 - 12.2, Math.PI, 10, 2.2); world.landmarks.GOLF = { x: cx, z: z1 - 14 }; }
    } else if (bi === 2 && bj === 0) { // fire station + chapel
      flat(bw, bd, cx, cz, '#cfc6b8', 0.03);
      box(22, 8, 14, x0 + 13, 4, z0 + 9, '#c0392b'); for (let k = 0; k < 3; k++) B.add(new THREE.BoxGeometry(5, 5, 0.1), mat(x0 + 6 + k * 7, 2.5, z0 + 1.95), '#f4f1ea');
      sign('STATION 7', 'amber', x0 + 13, 6.6, z0 + 1.8, Math.PI, 10, 2);
      box(10, 7, 16, x1 - 8, 3.5, z1 - 10, '#fbf8f2'); B.add(prism(11, 4, 17).rotateY(0), mat(x1 - 8, 7, z1 - 10, Math.PI / 2), '#c9a27a');
      box(3, 16, 3, x1 - 8, 8, z1 - 19, '#fbf8f2'); B.add(new THREE.ConeGeometry(2.4, 5, 4), mat(x1 - 8, 18.5, z1 - 19, Math.PI / 4), '#c9a27a');
      world.landmarks.CHAPEL = { x: x1 - 8, z: z1 - 21 };
    } else if (bi === 3 && bj === 1) { // Coral Heights High + court
      flat(bw, bd, cx, cz, '#cfc6b8', 0.03);
      box(bw - 8, 9, 14, cx, 4.5, z1 - 9, '#f3d9a6'); for (let k = -3; k <= 3; k++) W.add(new THREE.PlaneGeometry(4, 2.4), mat(cx + k * 6, 5.5, z1 - 16.06, Math.PI), '#ffffff');
      sign('CORAL HEIGHTS HIGH', 'cyan', cx, 8, z1 - 16.3, Math.PI, 18, 2.2);
      flat(26, 15, cx, z0 + 10, '#c8643c', 0.06); for (const s of [-1, 1]) { box(0.2, 3.2, 0.2, cx + s * 12, 1.6, z0 + 10, '#ddd'); B.add(new THREE.BoxGeometry(0.1, 1, 1.6), mat(cx + s * 11.8, 3, z0 + 10), '#fff'); }
      world.landmarks.SCHOOL = { x: cx, z: z1 - 18 };
    } else if ((bi === 3 && bj === 2) || (bi === 4 && bj === 2) || (bi === 2 && bj === 3)) { // condo towers
      for (let a = 0; a < 2; a++) { const px = x0 + bw * (a + 0.5) / 2, h = 22 + R() * 30; world._tower(B, W, N, px, cz, bw / 2 - 6, bd - 12, h, PASTELS[Math.floor(R() * PASTELS.length)]); }
    } else suburb(x0, z0, x1, z1);
  }
  const rm = rb.build(world.roadMat); rm.receiveShadow = true; world.scene.add(rm);
  const mm = mk.build(world.markMat); mm.receiveShadow = true; world.scene.add(mm);
}
