// Putting the model on a real table in passthrough, and keeping it there.
//
// Order of preference: (1) a table found by the headset's room scan (plane detection), (2) the surface a hand or
// controller ray points at (hit-test, or the scanned planes), (3) floating in front of the viewer. Once placed, an
// anchor keeps the model fixed to the room. Everything here is optional: if a feature is missing the next one is used.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0), tmp = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
const HORIZONTAL = n => Math.abs(n.y) > 0.92;

export class Placement {
  constructor(renderer) { Object.assign(this, { renderer, anchor: null, hitSources: new Map(), planes: [], supported: { planes: false, hitTest: false, anchors: false }, status: 'none' }); }
  /** Call when an AR session starts. */
  start(session) {
    this.session = session; this.anchor = null; this.hitSources.clear(); this.planes = [];
    // Older browsers do not list what was granted: then each feature is simply tried and skipped if it is not there.
    const f = session.enabledFeatures, has = name => (f ? Array.from(f).includes(name) : true);
    this.supported = { planes: has('plane-detection'), hitTest: has('hit-test') && !!session.requestHitTestSource, anchors: has('anchors') };
    const addSource = src => { if (!this.supported.hitTest || this.hitSources.has(src) || !src.targetRaySpace) return; this.hitSources.set(src, null); session.requestHitTestSource({ space: src.targetRaySpace })?.then(h => this.hitSources.set(src, h)).catch(() => this.hitSources.delete(src)); };
    session.inputSources?.forEach?.(addSource);
    // Where the viewer is looking, against real surfaces (works without a room scan on headsets with depth sensing).
    this.gaze = null; if (this.supported.hitTest) session.requestReferenceSpace('viewer').then(v => session.requestHitTestSource({ space: v })).then(h => { this.gaze = h; }).catch(() => {});
    session.addEventListener('inputsourceschange', e => { e.added?.forEach(addSource); e.removed?.forEach(s => { this.hitSources.get(s)?.cancel?.(); this.hitSources.delete(s); }); });
    session.addEventListener('end', () => { this.session = null; this.anchor = null; this.hitSources.clear(); this.planes = []; });
  }
  /** Read the scanned planes for this frame: [{ center, normal, polygon (world points), label, matrix }]. */
  readPlanes(frame, ref) {
    this.planes = [];
    const set = frame.detectedPlanes ?? frame.worldInformation?.detectedPlanes;
    if (!set) return this.planes;
    for (const pl of set) {
      const pose = frame.getPose(pl.planeSpace, ref); if (!pose) continue;
      m.fromArray(pose.transform.matrix);
      const normal = new THREE.Vector3(0, 1, 0).transformDirection(m), polygon = Array.from(pl.polygon, p => new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m));
      const center = polygon.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, polygon.length));
      this.planes.push({ center, normal, polygon, label: pl.semanticLabel ?? '', inverse: m.clone().invert(), local: Array.from(pl.polygon, p => ({ x: p.x, z: p.z })) });
    }
    return this.planes;
  }
  /** A table within reach in front of the viewer, or null. Returns the point on it nearest to where the model should go. */
  findTable(head, forward) {
    let best = null;
    const want = tmp.copy(head).addScaledVector(forward.clone().setY(0).normalize(), 0.75);
    for (const p of this.planes) {
      if (!HORIZONTAL(p.normal)) continue;
      const tableLike = /table|desk|couch|bed|storage|counter/i.test(p.label) || (p.label === '' && p.center.y > 0.35 && p.center.y < 1.3);
      if (!tableLike || /floor|ceiling/i.test(p.label)) continue;
      const pt = this.nearestInside(p, want), d = pt.distanceTo(want) + (/table|desk/i.test(p.label) ? 0 : 0.4);
      if (d < 2.2 && (!best || d < best.d)) best = { point: pt, d, plane: p };
    }
    return best;
  }
  nearestInside(p, w) {
    // Work in the plane's own x-z coordinates; pull the wanted point 12 cm inside the outline if it is outside.
    const l = w.clone().applyMatrix4(p.inverse), poly = p.local, c = poly.reduce((s, q) => ({ x: s.x + q.x / poly.length, z: s.z + q.z / poly.length }), { x: 0, z: 0 });
    const inside = (x, z) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) on = !on; } return on; };
    let x = l.x, z = l.z;
    for (let k = 0; k < 24 && !inside(x + Math.sign(c.x - x) * 0.12, z + Math.sign(c.z - z) * 0.12); k++) { x += (c.x - x) * 0.15; z += (c.z - z) * 0.15; }
    return new THREE.Vector3(x, 0, z).applyMatrix4(p.inverse.clone().invert());
  }
  /** Where a pointer ray meets a real surface this frame: { point, normal } or null. */
  cast(frame, ref, slot) {
    const src = slot.source, hs = src && this.hitSources.get(src);
    if (hs) {
      const res = frame.getHitTestResults(hs);
      if (res.length) { const pose = res[0].getPose(ref); if (pose) { m.fromArray(pose.transform.matrix); return { point: new THREE.Vector3().setFromMatrixPosition(m), normal: new THREE.Vector3(0, 1, 0).transformDirection(m) }; } }
    }
    let best = null; const ray = slot.p.ray;
    for (const p of this.planes) {
      const denom = p.normal.dot(ray.direction); if (Math.abs(denom) < 1e-4) continue;
      const t = p.normal.dot(tmp.copy(p.center).sub(ray.origin)) / denom; if (t < 0.05 || t > 8) continue;
      const pt = ray.at(t, new THREE.Vector3()), l = pt.clone().applyMatrix4(p.inverse); let on = false; const poly = p.local;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.z > l.z) !== (b.z > l.z) && l.x < (b.x - a.x) * (l.z - a.z) / (b.z - a.z) + a.x) on = !on; }
      if (on && (!best || t < best.t)) best = { t, point: pt, normal: p.normal.clone() };
    }
    return best;
  }
  /** The real surface the viewer is looking at: { point, normal } or null. Tries the hit-test first, then the scanned planes. */
  look(frame, ref, head, forward) {
    if (this.gaze) { try { const res = frame.getHitTestResults(this.gaze); if (res.length) { const pose = res[0].getPose(ref); if (pose) { m.fromArray(pose.transform.matrix); return { point: new THREE.Vector3().setFromMatrixPosition(m), normal: new THREE.Vector3(0, 1, 0).transformDirection(m) }; } } } catch { /* source gone */ } }
    return this.cast(frame, ref, { source: null, p: { ray: new THREE.Ray(head.clone(), forward.clone().normalize()) } });
  }
  /** Fix a pose to the room. The stage then follows the anchor every frame (see follow). */
  async pin(frame, ref, position, quaternion) {
    this.release();
    if (!this.supported.anchors || !frame?.createAnchor) { this.status = 'no anchors'; return false; }
    const turn = this.turn;
    try {
      const a = await frame.createAnchor(new XRRigidTransform({ x: position.x, y: position.y, z: position.z }, { x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w }), ref);
      // The headset takes a moment to make an anchor. If the model has been moved or pinned again in the meantime,
      // this anchor is out of date: following it would pull the model back to where it used to be.
      if (turn !== this.turn) { try { a.delete?.(); } catch { /* already gone */ } return false; }
      this.anchor = a; this.status = 'anchored'; return true;
    } catch { if (turn === this.turn) this.status = 'anchor failed'; return false; }
  }
  release() { this.turn = (this.turn ?? 0) + 1; try { this.anchor?.delete?.(); } catch { /* already gone */ } this.anchor = null; }
  /** Move an object to the anchor's current pose. Returns false when there is no anchor or it is not tracked this frame. */
  follow(frame, ref, object) {
    if (!this.anchor || !frame.trackedAnchors?.has?.(this.anchor)) return false;
    const pose = frame.getPose(this.anchor.anchorSpace, ref); if (!pose) return false;
    const t = pose.transform; object.position.set(t.position.x, t.position.y, t.position.z); object.quaternion.set(t.orientation.x, t.orientation.y, t.orientation.z, t.orientation.w);
    return true;
  }
}
/** A quaternion that turns the model to face the viewer, upright. */
export function faceViewer(position, head, out = new THREE.Quaternion()) {
  const yaw = Math.atan2(head.x - position.x, head.z - position.z);
  return out.setFromAxisAngle(UP, yaw);
}
