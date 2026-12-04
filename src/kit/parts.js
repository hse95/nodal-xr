// Building blocks for the scenes, in model coordinates: x to the right, y up, z toward the viewer (feet).
import * as THREE from 'three';
import { C } from './theme.js';

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.15, ...o });
const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false, ...o });

/** Outline of an I-shape in (z, n): z across the flange, n along the depth. */
export function iProfile(d, bf, tf, tw) {
  const h = d / 2, b = bf / 2, w = tw / 2;
  return [[-b, -h], [b, -h], [b, -h + tf], [w, -h + tf], [w, h - tf], [b, h - tf], [b, h], [-b, h], [-b, h - tf], [-w, h - tf], [-w, -h + tf], [-b, -h + tf]];
}
export const rectProfile = (d, b) => [[-b / 2, -d / 2], [b / 2, -d / 2], [b / 2, d / 2], [-b / 2, d / 2]];

/**
 * A member as a solid that follows a curve: the cross-section is swept along points [{x, y}] in the model plane.
 * update(points) moves it without rebuilding anything, so it can follow a live deflected shape.
 */
export class SweptSolid extends THREE.Mesh {
  constructor(profile, stations, color = C.member, o = {}) {
    const P = profile.length, pos = new Float32Array(stations * P * 2 * 3 + 2 * P * 3), idx = [];
    // Each profile edge gets its own vertices so that faces shade flat without computing normals on the CPU.
    for (let s = 0; s + 1 < stations; s++) for (let p = 0; p < P; p++) {
      const a = (s * P + p) * 2, b = ((s + 1) * P + p) * 2;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const caps = stations * P * 2, tri = THREE.ShapeUtils.triangulateShape(profile.map(q => new THREE.Vector2(q[0], q[1])), []);
    for (const t of tri) { idx.push(caps + t[0], caps + t[2], caps + t[1]); idx.push(caps + P + t[0], caps + P + t[1], caps + P + t[2]); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    super(g, mat(color, { flatShading: true, side: THREE.DoubleSide, ...o }));
    this.material.userData.structure = true;          // can be shown see-through (see applyGlass in app.js)
    this.profile = profile; this.stations = stations; this.frustumCulled = false;
  }
  update(points) {
    const P = this.profile.length, pos = this.geometry.attributes.position.array, n = this.stations, pr = this.profile;
    const put = (o, p, tx, ty, q) => { pos[o] = p.x - ty * q[1]; pos[o + 1] = p.y + tx * q[1]; pos[o + 2] = q[0]; };
    for (let s = 0; s < n; s++) {
      const p = points[s], a = points[Math.max(0, s - 1)], b = points[Math.min(n - 1, s + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, tx = (b.x - a.x) / l, ty = (b.y - a.y) / l;
      for (let k = 0; k < P; k++) { const o = (s * P + k) * 6; put(o, p, tx, ty, pr[k]); put(o + 3, p, tx, ty, pr[(k + 1) % P]); }
      if (s === 0 || s === n - 1) for (let k = 0; k < P; k++) put((n * P * 2 + (s ? P : 0) + k) * 3, p, tx, ty, pr[k]);
    }
    this.geometry.attributes.position.needsUpdate = true;
    return this;
  }
}

/** A flat line of constant width through points [{x, y}], lying in the model plane. */
export class Strip extends THREE.Mesh {
  constructor(max, color, width = 0.08, o = {}) {
    const g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 6), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i + 1 < max; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    g.setIndex(idx);
    const { z = 0, ...rest } = o;
    super(g, flat(color, rest));
    this.max = max; this.width = width; this.frustumCulled = false; this.z = z;
  }
  update(points, count = points.length) {
    const pos = this.geometry.attributes.position.array, w = this.width / 2, n = Math.min(count, this.max);
    for (let i = 0; i < n; i++) {
      const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / l, ny = (b.x - a.x) / l;
      pos.set([p.x + nx * w, p.y + ny * w, this.z, p.x - nx * w, p.y - ny * w, this.z], i * 6);
    }
    this.geometry.setDrawRange(0, Math.max(0, n - 1) * 6); this.geometry.attributes.position.needsUpdate = true;
    return this;
  }
}

/** A filled band between a base line and a curve: pairs of points [{x, y}] with the same count. */
export class Band extends THREE.Mesh {
  constructor(max, color, opacity = 0.6, z = 0) {
    const g = new THREE.BufferGeometry(), idx = [];
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 6), 3).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i + 1 < max; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
    g.setIndex(idx);
    super(g, flat(color, { transparent: true, opacity, depthWrite: false }));
    this.max = max; this.frustumCulled = false; this.z = z; this.renderOrder = 2;
  }
  update(base, curve, count = base.length) {
    const pos = this.geometry.attributes.position.array, n = Math.min(count, this.max);
    for (let i = 0; i < n; i++) pos.set([base[i].x, base[i].y, this.z, curve[i].x, curve[i].y, this.z], i * 6);
    this.geometry.setDrawRange(0, Math.max(0, n - 1) * 6); this.geometry.attributes.position.needsUpdate = true;
    return this;
  }
}

const UNIT_CYL = new THREE.CylinderGeometry(1, 1, 1, 14).translate(0, 0.5, 0), UNIT_CONE = new THREE.ConeGeometry(1, 1, 18).translate(0, 0.5, 0);
const Y = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
/** A solid arrow from tail to tip. */
export class Arrow extends THREE.Group {
  constructor(color, radius = 0.12, o = {}) {
    super();
    const m = o.basic ? flat(color) : mat(color, { roughness: 0.4 });
    this.shaft = new THREE.Mesh(UNIT_CYL, m); this.head = new THREE.Mesh(UNIT_CONE, m); this.radius = radius;
    this.add(this.shaft, this.head);
  }
  set(tx, ty, hx, hy, z = 0) {
    dir.set(hx - tx, hy - ty, 0); const len = dir.length();
    this.visible = len > 1e-6; if (!this.visible) return this;
    this.position.set(tx, ty, z); this.quaternion.setFromUnitVectors(Y, dir.normalize());
    const r = this.radius, hl = Math.min(len * 0.6, r * 4.2);
    this.shaft.scale.set(r, len - hl, r); this.head.position.y = len - hl; this.head.scale.set(r * 2.4, hl, r * 2.4);
    return this;
  }
}

/** Support symbols. size is the height of the triangle. The node sits at the group's origin, on top. */
export function supportSymbol(type, size = 1, depth = 1) {
  const g = new THREE.Group(), m = mat(C.support, { roughness: 0.6 }), dark = mat(0x55606e, { roughness: 0.8 });
  g.userData.type = type;
  if (type === 'fixed') {
    const block = new THREE.Mesh(new THREE.BoxGeometry(size * 0.5, size * 2.2, depth * 1.5), m); block.position.x = -size * 0.25; g.add(block);
    return g;
  }
  const tri = new THREE.Shape(); tri.moveTo(0, 0); tri.lineTo(size * 0.62, -size); tri.lineTo(-size * 0.62, -size); tri.closePath();
  const prism = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2), m); g.add(prism);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(size * 1.9, size * 0.14, depth * 1.25), dark);
  if (type === 'roller') {
    const r = size * 0.17;
    for (const x of [-0.36, 0.36]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, depth, 16).rotateX(Math.PI / 2), dark); c.position.set(x * size, -size - r, 0); g.add(c); }
    plate.position.y = -size - 2 * r - size * 0.07;
  } else {
    // A pin stands on a block as tall as a roller's wheels, so pins and rollers under one beam reach the same surface.
    const h = size * 0.48; plate.geometry = new THREE.BoxGeometry(size * 1.9, h, depth * 1.25); plate.position.y = -size - h / 2;
  }
  g.add(plate);
  g.userData.bottom = -size * 1.48;
  return g;
}
/** A fixed support that can face any way: the wall block sits on the -n side given by angle (radians, 0 = wall to the left). */
export const fixedAt = (g, angle) => { g.rotation.z = angle; return g; };

/** A round handle that shows where to grab. */
export function knob(radius, color = C.load) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), mat(color, { roughness: 0.35 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.55, radius * 0.1, 8, 40), flat(color, { transparent: true, opacity: 0.55 }));
  m.add(ring); m.userData.ring = ring;
  return m;
}
/** Points along a polyline of members: [{x, y}] every member sampled n times. */
export const lerp2 = (a, b, s) => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s });
/** A circular arc as a Strip-ready list of points. */
export function arcPoints(cx, cy, r, a0, a1, n = 24) { const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }); } return out; }
export { mat, flat };
