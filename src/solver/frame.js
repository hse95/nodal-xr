// Plane frames in US customary units (kip, ft, in), solved by Nodal's solver.
//
// This file does no structural analysis of its own. It turns a small description of a plane frame
// into a Nodal model (SI units, global Z up), calls Nodal's static solver, and converts what comes
// back to kip, ft and in. Members are Euler-Bernoulli (no shear deformation), as in hand calculations.
//
// Frame plane: x to the right, y up (ft). Sign conventions, per member, with t the direction from its
// start to its end and n = t turned 90 degrees counter-clockwise (so n is "up" for a left-to-right beam):
//   N  positive in tension
//   V  positive when the part to the left of a cut is pushed toward +n by the part to the right... in beam
//      terms: positive shear is "left side up", the usual textbook convention
//   M  positive when the +n side is in compression (sagging for a left-to-right beam)
//   deflection positive toward +n in member terms; dx, dy are global (in)
import * as S from '../../vendor/nodal-solver.js';

export const FT = 0.3048, IN = 0.0254, KIP = 4448.2216152605, KSI = 6894757.293168361;
export const SOLVER_VERSION = S.NODAL_SOLVER_VERSION;
export const SUPPORT_TYPES = ['roller', 'pin', 'fixed'];
/** Number of reaction components of a support type in the plane. */
export const reactionCount = type => ({ roller: 1, pin: 2, fixed: 3, rollerX: 1 })[type] ?? 0;

const FIX = {            // [ux, uy, uz, rx, ry, rz] in Nodal axes; the frame lies in the x-z plane
  roller: [false, true, true, true, false, true],
  pin: [true, true, true, true, false, true],
  fixed: [true, true, true, true, true, true],
  rollerX: [true, true, false, true, false, true],   // free to move vertically (rarely used)
};
const EPS = 1e-9;

/**
 * Solve a plane frame.
 * def = {
 *   nodes:   [{ x, y }]                              ft
 *   members: [{ a, b, E, I, A }]                     node indices; ksi, in^4, in^2
 *   supports:[{ node, type, settle? }]               'roller' | 'pin' | 'fixed'; settle = prescribed upward movement (ft)
 *   loads:   [{ type: 'point', member, s, Fx, Fy, M } | { type: 'udl', member, w }]
 *            s in [0, 1] along the member; Fx, Fy in kip (Fy negative = downward); M in kip-ft, counter-clockwise positive;
 *            w in kip/ft, positive downward (gravity)
 *   cuts:    [{ member, s }]                         extra points where a node is wanted (optional)
 *   kinks:   [{ member, s, rotation?, slip? }]       imposed unit discontinuities (Mueller-Breslau), see below
 * }
 * Returns null when the frame is not stable.
 */
export function solveFrame(def) {
  const mat = S.material('steel', 1, 0.3, 0, 1, 0), nodes3 = def.nodes.map(n => S.v(n.x * FT, 0, n.y * FT));
  // Break points on each member: its ends, point loads, cuts and kinks.
  const breaks = def.members.map(() => [0, 1]);
  const addBreak = (m, s) => { const list = breaks[m]; if (s > EPS && s < 1 - EPS && !list.some(q => Math.abs(q - s) < 1e-7)) list.push(s); };
  for (const l of def.loads ?? []) if (l.type === 'point') addBreak(l.member, l.s);
  for (const c of def.cuts ?? []) addBreak(c.member, c.s);
  for (const k of def.kinks ?? []) addBreak(k.member, k.s);
  const els = [], segs = def.members.map(() => []), loads = [];
  const point = (m, s) => { const a = nodes3[def.members[m].a], b = nodes3[def.members[m].b]; return S.v(a.x + (b.x - a.x) * s, 0, a.z + (b.z - a.z) * s); };
  def.members.forEach((mem, m) => {
    const list = breaks[m].sort((p, q) => p - q);
    const E = mem.E * KSI, I = mem.I * IN ** 4, A = mem.A * IN ** 2;
    const sec = S.secGeneric(`m${m}`, A, I, I, I);
    const mt = { ...mat, E, G: E / 2.6 };
    for (let k = 0; k + 1 < list.length; k++) {
      const id = `m${m}_${k}`;
      els.push(S.beam(point(m, list[k]), point(m, list[k + 1]), mt, sec, { id, shear: false }));
      segs[m].push({ id, s0: list[k], s1: list[k + 1], e: -1, EI: E * I });
    }
  });
  const memLen = m => { const a = def.nodes[def.members[m].a], b = def.nodes[def.members[m].b]; return Math.hypot(b.x - a.x, b.y - a.y); };
  for (const l of def.loads ?? []) {
    if (l.type === 'point') loads.push(S.pointLoad(point(l.member, Math.min(1, Math.max(0, l.s))), S.v((l.Fx ?? 0) * KIP, 0, (l.Fy ?? 0) * KIP), S.v(0, -(l.M ?? 0) * KIP * FT, 0)));
    else if (l.type === 'udl' && l.w) loads.push(S.lineLoad(S.v(0, 0, -l.w * KIP / FT), undefined, { ids: segs[l.member].map(q => q.id) }));
  }
  // Mueller-Breslau: an imposed unit kink (relative rotation) or slip (relative transverse movement) at a point,
  // applied as the equivalent nodal loads -k_e * (imposed end movement) of the element to the left of the point.
  const imposed = [];
  for (const k of def.kinks ?? []) {
    const list = segs[k.member], i = list.findIndex(q => Math.abs(q.s1 - k.s) < 1e-7);
    if (i < 0) continue;                      // at the start of a member there is no element to the left
    const q = list[i], L = (q.s1 - q.s0) * memLen(k.member) * FT, EI = q.EI, a = point(k.member, q.s0), b = point(k.member, q.s1);
    const t = { x: (b.x - a.x) / (L || 1), z: (b.z - a.z) / (L || 1) }, n = { x: -t.z, z: t.x };
    const kap = k.rotation ?? 0, del = (k.slip ?? 0) * FT;
    // Element stiffness in (w_i, s_i, w_j, s_j), w along n and s = dw/dx: columns for s_j and w_j.
    const fi = -(kap * 6 * EI / L ** 2 + del * -12 * EI / L ** 3), mi = -(kap * 2 * EI / L + del * -6 * EI / L ** 2);
    const fj = -(kap * -6 * EI / L ** 2 + del * 12 * EI / L ** 3), mj = -(kap * 4 * EI / L + del * -6 * EI / L ** 2);
    // A generalized moment conjugate to dw/dx along n is a moment about -y in Nodal axes.
    loads.push(S.pointLoad(a, S.v(n.x * fi, 0, n.z * fi), S.v(0, -mi, 0)), S.pointLoad(b, S.v(n.x * fj, 0, n.z * fj), S.v(0, -mj, 0)));
    imposed.push({ id: q.id, kap, del });
  }
  const sups = (def.supports ?? []).map(s => S.support(nodes3[s.node], FIX[s.type], s.settle ? { disp: [0, 0, s.settle * FT, 0, 0, 0] } : {}));
  if (!loads.length) loads.push(S.pointLoad(nodes3[0], S.v(0, 0, 0)));
  let model, cr;
  try {
    model = S.buildModel(els, sups, loads);
    const r = S.solveStatic(model);
    cr = r.cases[0];
    if (!cr || !Number.isFinite(cr.u[0]) || r.messages.some(t => /unstable|singular|mechanism/i.test(t))) return null;
    let big = 0; for (let i = 0; i < cr.u.length; i++) big = Math.max(big, Math.abs(cr.u[i]));
    if (!(big < 1e6)) return null;
  } catch { return null; }
  const byId = new Map(model.beams.map((b, e) => [b.id, e]));
  for (const list of segs) for (const q of list) q.e = byId.get(q.id);
  const nodeOf = p => S.nearestNode(model, p);
  const frame = def.members.map((mem, m) => {
    const a = def.nodes[mem.a], b = def.nodes[mem.b], L = memLen(m), t = { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, n = { x: -t.y, y: t.x };
    const ax = S.memberAxes(nodes3[mem.a], nodes3[mem.b], null, 0), sz = Math.sign(ax[6] * n.x + ax[8] * n.y) || 1;
    return { a, b, L, t, n, sz };
  });
  const segAt = (m, s, side) => {
    const list = segs[m];
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      if (s < q.s1 - 1e-9 || i === list.length - 1) return q;
      if (Math.abs(s - q.s1) <= 1e-9) return side < 0 ? q : list[i + 1];
    }
    return list[list.length - 1];
  };
  /** Internal forces and displacement at s along member m. side = -1 or +1 picks the left or right of a load point. */
  const at = (m, s, side = 1) => {
    s = Math.min(1, Math.max(0, s));
    const q = segAt(m, s, side), f = frame[m], Le = (q.s1 - q.s0) * f.L * FT, xi = q.s1 > q.s0 ? (s - q.s0) / (q.s1 - q.s0) : 0;
    const F = S.memberForces(model, cr, q.e, xi * Le), p = S.memberDeflected(model, cr, q.e, xi, 1);
    let dx = (p.x - (f.a.x + (f.b.x - f.a.x) * s) * FT) / IN, dy = (p.z - (f.a.y + (f.b.y - f.a.y) * s) * FT) / IN;
    for (const k of imposed) if (k.id === q.id) {   // the imposed movement belongs to the left element: add its Hermite shape
      const w = (k.del * (3 * xi * xi - 2 * xi ** 3) + k.kap * Le * (xi ** 3 - xi * xi)) / IN;
      dx += f.n.x * w; dy += f.n.y * w;
    }
    return { N: F[0] / KIP, V: -f.sz * F[2] / KIP, M: f.sz * F[4] / (KIP * FT), dx, dy, d: dx * f.n.x + dy * f.n.y, x: f.a.x + (f.b.x - f.a.x) * s, y: f.a.y + (f.b.y - f.a.y) * s };
  };
  /** Stations along member m: n per element plus both sides of every element boundary, in order. */
  const stations = (m, n = 24) => {
    const out = [];
    for (const q of segs[m]) for (let i = 0; i <= n; i++) { const s = q.s0 + (q.s1 - q.s0) * i / n; out.push({ s, ...at(m, s, i === n ? -1 : 1) }); }
    return out;
  };
  const reactions = (def.supports ?? []).map(s => {
    const R = S.nodeReaction(cr, nodeOf(nodes3[s.node]));
    return { node: s.node, type: s.type, Rx: R[0] / KIP, Ry: R[2] / KIP, M: -R[4] / (KIP * FT) };   // M counter-clockwise positive
  });
  /** Largest |M| and largest deflection (in), with where they occur. */
  const extremes = () => {
    let M = { value: 0, abs: -1 }, D = { value: 0, abs: -1 };
    def.members.forEach((_, m) => {
      const st = stations(m, 40);
      st.forEach((p, i) => {
        if (Math.abs(p.M) > M.abs) M = { value: p.M, abs: Math.abs(p.M), member: m, s: p.s, x: p.x, y: p.y };
        const mag = Math.hypot(p.dx, p.dy);
        if (mag > D.abs) D = { value: mag, abs: mag, member: m, s: p.s, i, st };
      });
    });
    if (D.st) {                                  // refine the deflection maximum by golden-section search around the best station
      const m = D.member, st = D.st, lo = st[Math.max(0, D.i - 1)].s, hi = st[Math.min(st.length - 1, D.i + 1)].s, g = (Math.sqrt(5) - 1) / 2;
      const mag = s => { const p = at(m, s); return Math.hypot(p.dx, p.dy); };
      let a = lo, b = hi, c = b - g * (b - a), d = a + g * (b - a);
      for (let k = 0; k < 60 && b - a > 1e-12; k++) { if (mag(c) > mag(d)) b = d; else a = c; c = b - g * (b - a); d = a + g * (b - a); }
      const s = (a + b) / 2, p = at(m, s);
      D = { value: Math.hypot(p.dx, p.dy), member: m, s, x: p.x, y: p.y, dx: p.dx, dy: p.dy, d: p.d };
    }
    return { M, D };
  };
  /** Where member m is split (0..1): its ends, load points and cuts. Shear may jump at these. */
  const breaksOf = m => [...segs[m].map(q => q.s0), 1];
  return { def, frame, at, stations, breaks: breaksOf, reactions, extremes, equilibrium: cr.equilibrium.relError };
}

// ---- beams: a convenience layer over solveFrame for straight horizontal beams --------------------------------------
/**
 * beam = { L (ft), E (ksi), I (in^4), A (in^2), supports: [{ x (ft), type }] }
 * loads = [{ type: 'point', x, P }]  P in kip, positive downward;  [{ type: 'udl', w }] over the whole beam, kip/ft downward
 * extra = { cuts: [x], kinks: [{ x, rotation?, slip? }], settle: { index: movement ft } }
 */
export function beamFrame(beam, loads = [], extra = {}) {
  const xs = [...new Set([0, beam.L, ...beam.supports.map(s => s.x)].map(x => +x.toFixed(9)))].sort((a, b) => a - b);
  const nodes = xs.map(x => ({ x, y: 0 })), members = xs.slice(1).map((_, i) => ({ a: i, b: i + 1, E: beam.E, I: beam.I, A: beam.A ?? 20 }));
  const locate = (x, side = 1) => {
    x = Math.min(beam.L, Math.max(0, x));
    let m = 0;
    for (let i = 0; i < members.length; i++) if (x > xs[i] + 1e-9 || (side > 0 && Math.abs(x - xs[i]) <= 1e-9)) m = i;
    if (side < 0) for (let i = 0; i < members.length; i++) if (Math.abs(x - xs[i + 1]) <= 1e-9) { m = i; break; }
    return { member: m, s: (x - xs[m]) / (xs[m + 1] - xs[m]) };
  };
  const def = {
    nodes, members,
    supports: beam.supports.map((s, i) => ({ node: xs.findIndex(x => Math.abs(x - s.x) < 1e-8), type: s.type, settle: extra.settle?.[i] })),
    loads: loads.flatMap(l => l.type === 'point' ? [{ type: 'point', ...locate(l.x), Fy: -l.P }] : members.map((_, m) => ({ type: 'udl', member: m, w: l.w }))),
    cuts: (extra.cuts ?? []).map(x => locate(x)),
    kinks: (extra.kinks ?? []).map(k => ({ ...locate(k.x, -1), rotation: k.rotation, slip: k.slip })),
  };
  return { def, xs, locate };
}
export function solveBeam(beam, loads = [], extra = {}) {
  // A beam needs at least one horizontal restraint and must not be a mechanism vertically.
  if (!beam.supports.some(s => s.type === 'pin' || s.type === 'fixed')) return null;
  const { def, xs, locate } = beamFrame(beam, loads, extra);
  const r = solveFrame(def);
  if (!r) return null;
  const at = (x, side = 1) => { const q = locate(x, side); return r.at(q.member, q.s, side); };
  const samples = (n = 24) => def.members.flatMap((_, m) => r.stations(m, n));
  const breaksX = () => [...new Set(def.members.flatMap((_, m) => r.breaks(m).map(q => +(xs[m] + q * (xs[m + 1] - xs[m])).toFixed(9))))].sort((p, q) => p - q);
  return { ...r, xs, at, samples, breaksX, beam };
}
/** Degree of static indeterminacy of a beam in the plane: reactions minus 3. Negative or unstable beams return null from solveBeam. */
export const beamIndeterminacy = beam => beam.supports.reduce((n, s) => n + reactionCount(s.type), 0) - 3;

// ---- influence lines ---------------------------------------------------------------------------------------------
/**
 * Influence line of a response for a unit downward load moving across a beam.
 * response = { kind: 'reaction', support: index } | { kind: 'moment-reaction', support } | { kind: 'shear', x } | { kind: 'moment', x }
 * Returns { xs, values } with n + 1 load positions. Units: reaction and shear in kip/kip, moment in kip-ft/kip (= ft).
 */
export function influenceLine(beam, response, n = 96) {
  const xs = [], values = [];
  for (let i = 0; i <= n; i++) { const x = beam.L * i / n; xs.push(x); values.push(influenceOrdinate(beam, response, x)); }
  return { xs, values };
}
/** One ordinate: the response with the unit load at x. For shear at the section itself the load is taken just to the right. */
export function influenceOrdinate(beam, response, x) {
  const r = solveBeam(beam, [{ type: 'point', x, P: 1 }], { cuts: response.x !== undefined ? [response.x] : [] });
  if (!r) return NaN;
  if (response.kind === 'reaction') return r.reactions[response.support].Ry;
  if (response.kind === 'moment-reaction') return r.reactions[response.support].M;
  // With the load exactly at the section, the shear just left of the section is the limit for a load approaching from the right.
  const p = r.at(response.x, response.kind === 'shear' && Math.abs(x - response.x) < 1e-9 ? -1 : 1);
  return response.kind === 'shear' ? p.V : p.M;
}
/**
 * Mueller-Breslau: the deflected shape of the beam when the restraint that carries the response is removed and a
 * unit movement is imposed there. It is computed on its own (no moving load) and equals the influence line.
 * Returns { xs, values } with values upward-positive, in the same units as influenceLine.
 */
export function muellerBreslau(beam, response, n = 96) {
  let extra;
  if (response.kind === 'reaction') extra = { settle: { [response.support]: 1 } };
  else if (response.kind === 'moment') extra = { kinks: [{ x: response.x, rotation: 1 }] };
  else if (response.kind === 'shear') extra = { kinks: [{ x: response.x, slip: -1 }] };
  else return null;
  const r = solveBeam(beam, [], extra);
  if (!r) return null;
  const xs = [], values = [], add = (x, side) => { xs.push(x); values.push(r.at(x, side).dy * IN / FT); };
  for (let i = 0; i <= n; i++) {
    const x = beam.L * i / n;
    if (response.x !== undefined && i > 0 && xs[xs.length - 1] < response.x - 1e-9 && x > response.x + 1e-9) { add(response.x, -1); add(response.x, 1); }
    if (response.x !== undefined && Math.abs(x - response.x) < 1e-9) { add(x, -1); add(x, 1); } else add(x, 1);
  }
  return { xs, values };
}
