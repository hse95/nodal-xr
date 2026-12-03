// Steel cross-sections: only the dimensions are stored. Every property is computed here from the outline.
//
// The outline of each shape is a polygon (with a second polygon for the hole of a hollow shape). Area, centroid and
// second moments come from exact polygon formulas; plastic moduli from cutting the polygon at the equal-area axis.
// What is left out: the fillets of W, WT, C and L shapes, so areas and moments of inertia come out one to two
// percent low. C shapes are drawn with their standard 1-in-6 flange slope (the listed tf is the average thickness). Rectangular HSS use the design wall thickness with rounded corners
// (outside radius 2t). J is a thin-walled estimate (sum of b t^3 / 3 for open shapes, Bredt's formula for closed ones).
// Units: inches.

export const SHAPES = [
  { name: 'W8×31', type: 'W', d: 8.0, bf: 8.0, tf: 0.435, tw: 0.285 },
  { name: 'W10×49', type: 'W', d: 10.0, bf: 10.0, tf: 0.56, tw: 0.34 },
  { name: 'W14×90', type: 'W', d: 14.0, bf: 14.5, tf: 0.71, tw: 0.44 },
  { name: 'W18×50', type: 'W', d: 18.0, bf: 7.5, tf: 0.57, tw: 0.355 },
  { name: 'W24×68', type: 'W', d: 23.7, bf: 8.97, tf: 0.585, tw: 0.415 },
  { name: 'WT8×25', type: 'WT', d: 8.13, bf: 7.07, tf: 0.63, tw: 0.38 },
  { name: 'C10×15.3', type: 'C', d: 10.0, bf: 2.6, tf: 0.436, tw: 0.24, slope: 1 / 6 },   // tf is the average flange thickness; standard channels slope 1 in 6
  { name: 'L4×4×1/2', type: 'L', d: 4.0, b: 4.0, t: 0.5 },
  { name: 'L6×4×1/2', type: 'L', d: 6.0, b: 4.0, t: 0.5 },
  { name: 'HSS8×4×3/8', type: 'HSS', H: 8.0, B: 4.0, t: 0.349 },
  { name: 'HSS6×6×1/4', type: 'HSS', H: 6.0, B: 6.0, t: 0.233 },
  { name: 'HSS6.000×0.250', type: 'PIPE', D: 6.0, t: 0.233 },
];

const rounded = (B, H, r, n = 10) => {            // rectangle B x H with corner radius r, counter-clockwise from the bottom
  const pts = [], corner = (cx, cy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI / 2) * i / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  if (r <= 1e-9) return [[0, 0], [B, 0], [B, H], [0, H]];
  corner(B - r, r, -Math.PI / 2); corner(B - r, H - r, 0); corner(r, H - r, Math.PI / 2); corner(r, r, Math.PI);
  return pts;
};
/** The outline in inches: { outer: [[x, y]], inner?: [[x, y]] }, x across, y up, lower-left corner of the bounding box at the origin. */
export function outline(s) {
  if (s.type === 'W') { const { d, bf: b, tf, tw } = s, w0 = (b - tw) / 2, w1 = (b + tw) / 2; return { outer: [[0, 0], [b, 0], [b, tf], [w1, tf], [w1, d - tf], [b, d - tf], [b, d], [0, d], [0, d - tf], [w0, d - tf], [w0, tf], [0, tf]] }; }
  if (s.type === 'WT') { const { d, bf: b, tf, tw } = s, w0 = (b - tw) / 2, w1 = (b + tw) / 2; return { outer: [[w0, 0], [w1, 0], [w1, d - tf], [b, d - tf], [b, d], [0, d], [0, d - tf], [w0, d - tf]] }; }
  if (s.type === 'C') { const { d, bf: b, tf, tw } = s, k = (s.slope ?? 0) * (b - tw) / 2, toe = tf - k, root = tf + k; return { outer: [[0, 0], [b, 0], [b, toe], [tw, root], [tw, d - root], [b, d - toe], [b, d], [0, d]] }; }
  if (s.type === 'L') { const { d, b, t } = s; return { outer: [[0, 0], [b, 0], [b, t], [t, t], [t, d], [0, d]] }; }
  if (s.type === 'HSS') { const { H, B, t } = s; return { outer: rounded(B, H, 2 * t), inner: rounded(B - 2 * t, H - 2 * t, t).map(([x, y]) => [x + t, y + t]) }; }
  if (s.type === 'PIPE') { const { D, t } = s, n = 96, ring = r => Array.from({ length: n }, (_, i) => [D / 2 + r * Math.cos(2 * Math.PI * i / n), D / 2 + r * Math.sin(2 * Math.PI * i / n)]); return { outer: ring(D / 2), inner: ring(D / 2 - t) }; }
  throw new Error('Unknown shape type ' + s.type);
}
/** Area and first and second moments of a polygon about the origin (counter-clockwise positive). */
function integrals(p) {
  let A = 0, Qx = 0, Qy = 0, Ixx = 0, Iyy = 0, Ixy = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % n], c = x0 * y1 - x1 * y0;
    A += c / 2; Qy += (x0 + x1) * c / 6; Qx += (y0 + y1) * c / 6;
    Ixx += (y0 * y0 + y0 * y1 + y1 * y1) * c / 12; Iyy += (x0 * x0 + x0 * x1 + x1 * x1) * c / 12; Ixy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c / 24;
  }
  return { A, Qx, Qy, Ixx, Iyy, Ixy };
}
const combine = o => { const a = integrals(o.outer), b = o.inner ? integrals(o.inner) : null, out = {}; for (const k in a) out[k] = Math.abs(a[k] * Math.sign(a.A)) * 0 + (a[k] * Math.sign(a.A)) - (b ? b[k] * Math.sign(b.A) : 0); return out; };
/** The part of a polygon with coordinate `axis` (0 = x, 1 = y) not greater than `value`. */
function clip(p, axis, value) {
  const out = [];
  for (let i = 0, n = p.length; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], ia = a[axis] <= value, ib = b[axis] <= value;
    if (ia) out.push(a);
    if (ia !== ib) { const t = (value - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
function plastic(o, axis, A, lo, hi) {
  const below = v => { const q = { outer: clip(o.outer, axis, v), inner: o.inner ? clip(o.inner, axis, v) : undefined }; if (q.outer.length < 3) return { A: 0, Q: 0 }; if (q.inner && q.inner.length < 3) delete q.inner; const g = combine(q); return { A: g.A, Q: axis === 1 ? g.Qx : g.Qy }; };
  let a = lo, b = hi;
  for (let i = 0; i < 80; i++) { const m = (a + b) / 2; if (below(m).A < A / 2) a = m; else b = m; }
  const pna = (a + b) / 2, part = below(pna), total = below(hi + 1);
  // First moments of the two halves about the plastic neutral axis.
  return { Z: (pna * part.A - part.Q) + ((total.Q - part.Q) - pna * (total.A - part.A)), pna };
}
/** All properties of a shape, in inches. x is the horizontal centroidal axis (strong axis for W shapes). */
export function properties(s) {
  const o = outline(s), g = combine(o), A = g.A, cx = g.Qy / A, cy = g.Qx / A;
  const Ix = g.Ixx - A * cy * cy, Iy = g.Iyy - A * cx * cx, Ixy = g.Ixy - A * cx * cy;
  const xs = o.outer.map(p => p[0]), ys = o.outer.map(p => p[1]), w = Math.max(...xs), h = Math.max(...ys);
  const Sx = Ix / Math.max(cy, h - cy), Sy = Iy / Math.max(cx, w - cx);
  const px = plastic(o, 1, A, 0, h), py = plastic(o, 0, A, 0, w);
  const avg = (Ix + Iy) / 2, rad = Math.hypot((Ix - Iy) / 2, Ixy), I1 = avg + rad, I2 = avg - rad;
  let theta = Math.abs(Ixy) < 1e-9 * avg ? (Ix >= Iy ? 0 : Math.PI / 2) : 0.5 * Math.atan2(-2 * Ixy, Ix - Iy);   // direction of the major principal axis
  let J, sc = { x: cx, y: cy };
  if (s.type === 'W') J = (2 * s.bf * s.tf ** 3 + (s.d - 2 * s.tf) * s.tw ** 3) / 3;
  else if (s.type === 'WT') { J = (s.bf * s.tf ** 3 + (s.d - s.tf) * s.tw ** 3) / 3; sc = { x: cx, y: s.d - s.tf / 2 }; }
  else if (s.type === 'C') { const k = (s.slope ?? 0) * (s.bf - s.tw) / 2, t1 = s.tf - k, t2 = s.tf + k; J = 2 * (s.bf - s.tw) * (t1 + t2) * (t1 * t1 + t2 * t2) / 12 + s.d * s.tw ** 3 / 3; const b = s.bf - s.tw / 2, hh = s.d - s.tf, e = 3 * b * b * s.tf / (6 * b * s.tf + hh * s.tw); sc = { x: s.tw / 2 - e, y: cy }; }
  else if (s.type === 'L') { J = (s.d + s.b - s.t) * s.t ** 3 / 3; sc = { x: s.t / 2, y: s.t / 2 }; }
  else if (s.type === 'HSS') { const t = s.t, rc = 1.5 * t, p = 2 * ((s.H - t) + (s.B - t)) - 2 * rc * (4 - Math.PI), Ap = (s.H - t) * (s.B - t) - rc * rc * (4 - Math.PI); J = 4 * Ap * Ap * t / p + p * t ** 3 / 3; }
  else if (s.type === 'PIPE') J = Math.PI * (s.D ** 4 - (s.D - 2 * s.t) ** 4) / 32;
  return {
    A, cx, cy, width: w, height: h, Ix, Iy, Ixy, Sx, Sy, Zx: px.Z, Zy: py.Z, rx: Math.sqrt(Ix / A), ry: Math.sqrt(Iy / A), J,
    I1, I2, theta, rmin: Math.sqrt(I2 / A), principalDiffers: Math.abs(Ixy) > 1e-6 * avg,
    shearCenter: sc, shearCenterDiffers: Math.hypot(sc.x - cx, sc.y - cy) > 1e-6,
    xbar: cx, ybar: s.type === 'WT' ? h - cy : cy,          // AISC measures y-bar of a tee from the top of the flange
    eo: s.type === 'C' ? -sc.x : undefined,                  // shear center to the back of the web
  };
}
export const E_STEEL = 29000;   // ksi
