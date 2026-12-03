// =============================================================================
// Perf.js — keeps the frame rate up so phones can run High graphics.
//
//  • mergeByMaterial(): folds a model's static parts that share a material into
//    one mesh (fewer draw calls per car).
//  • PerfLOD: far pedestrians are drawn as three instanced meshes (legs, body,
//    head) for the whole crowd instead of ~10 meshes each; cars and people only
//    cast shadows near the camera; far peds think less often.
//  • Graphics ladder: if the frame rate stays low even at reduced resolution,
//    step the heavy effects down one at a time and say so once.
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function mergeByMaterial(group, keep = []) {
  const buckets = new Map();
  for (const c of group.children) {
    if (!c.isMesh || c.children.length || keep.includes(c) || c.material.transparent || Array.isArray(c.material)) continue;
    const k = c.material; if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(c);
  }
  for (const [mat, list] of buckets) {
    if (list.length < 2) continue;
    const geos = [];
    for (const m of list) { m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); geos.push(g); }
    let merged = null; try { merged = mergeGeometries(geos, false); } catch (e) { merged = null; }
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow;
    for (const m of list) { group.remove(m); m.geometry.dispose(); }
    group.add(mesh);
  }
}

const NEAR_PED = 55, FAR_PED = 150, SHADOW_D = 48, MAXI = 160;

export class PerfLOD {
  constructor(game) {
    this.g = game; this.t = 0; this.frame = 0;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const mk = (geo) => { const m = new THREE.InstancedMesh(geo, mat, MAXI); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * 3), 3); game.scene.add(m); return m; };
    this.legs = mk(new THREE.BoxGeometry(0.38, 0.9, 0.24).translate(0, 0.45, 0));
    this.body = mk(new THREE.BoxGeometry(0.5, 0.62, 0.28).translate(0, 1.22, 0));
    this.head = mk(new THREE.BoxGeometry(0.22, 0.26, 0.24).translate(0, 1.68, 0));
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(1, 1, 1); this.p = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.c = new THREE.Color();
  }
  _cols(n) {
    if (n._lod) return n._lod;
    const u = n.rig.root.userData.lod || {}; const col = (v, d) => new THREE.Color(v || d);
    return (n._lod = { top: col(u.top, '#888'), legs: col(u.legs, '#334'), skin: col(u.skin, '#c89070'), k: n.rig.root.scale.x || 1 });
  }
  // Is this NPC drawn as a full model? (NPCManager asks before setting visibility.)
  near(d, n) { return n.kind !== 'ped' || d < NEAR_PED || n.dead || n.hitT > 0 || n.handsUp; }
  update(dt) {
    const g = this.g; this.frame++;
    if (!g.started) return;
    const cam = g.camera.position, inside = !!g.interiors?.current;
    // far pedestrian impostors (every frame: they move)
    let i = 0;
    if (!inside) for (const n of g.npcs.list) {
      if (n.kind !== 'ped' || n.dead || n.interior) continue;
      const d = Math.hypot(n.pos.x - cam.x, n.pos.z - cam.z);
      if (d < NEAR_PED || d > FAR_PED || i >= MAXI) continue;
      const c = this._cols(n), y = n.rig.root.position.y;
      this.q.setFromAxisAngle(this.up, n.facing || 0); this.p.set(n.pos.x, y, n.pos.z); this.s.setScalar(c.k); this.m4.compose(this.p, this.q, this.s);
      this.legs.setMatrixAt(i, this.m4); this.body.setMatrixAt(i, this.m4); this.head.setMatrixAt(i, this.m4);
      this.legs.setColorAt(i, c.legs); this.body.setColorAt(i, c.top); this.head.setColorAt(i, c.skin); i++;
    }
    for (const m of [this.legs, this.body, this.head]) { m.count = i; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    // shadow casting only near the camera (4x a second is plenty)
    this.t -= dt; if (this.t > 0) return; this.t = 0.25;
    for (const v of g.spawner.vehicles) {
      const d = Math.hypot(v.pos.x - cam.x, v.pos.z - cam.z), on = d < SHADOW_D * 1.4;
      if (v._sh !== on) { v._sh = on; v.mesh.traverse(o => { if (o.isMesh && o.material !== undefined && !o.material.transparent) o.castShadow = on; }); }
    }
    for (const n of g.npcs.list) {
      const d = Math.hypot(n.pos.x - cam.x, n.pos.z - cam.z), on = d < SHADOW_D;
      if (n._sh !== on) { n._sh = on; n.rig.root.traverse(o => { if (o.isMesh) o.castShadow = on; }); }
    }
  }
}
