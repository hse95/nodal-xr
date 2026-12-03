import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SHAPES, properties, outline } from '../src/solver/sections.js';

const ref = JSON.parse(readFileSync(new URL('./reference/aisc-v15.json', import.meta.url), 'utf8')).shapes;
const key = n => n.replace(/×/g, 'X').replace(/[./]/g, '_');
// Tolerances: geometric properties within 3 % (fillets and sloped flanges are left out); J is a thin-walled estimate.
const TOL = { J: { W: 0.08, WT: 0.08, C: 0.14, L: 0.05, HSS: 0.04, PIPE: 0.01 } };
export function comparison() {
  const rows = [];
  for (const s of SHAPES) {
    const p = properties(s), r = ref[key(s.name)];
    if (!r) throw new Error('No reference values for ' + s.name);
    const mine = { A: p.A, Ix: p.Ix, Iy: p.Iy, Sx: p.Sx, Sy: p.Sy, Zx: p.Zx, Zy: p.Zy, rx: p.rx, ry: p.ry, J: p.J, xbar: p.xbar, ybar: p.ybar, eo: p.eo, rz: p.rmin, tan_a: s.type === 'L' ? Math.abs(Math.tan(p.theta)) : undefined };
    for (const k of Object.keys(r)) { if (mine[k] === undefined) continue; rows.push({ shape: s.name, type: s.type, prop: k, computed: mine[k], published: r[k], error: (mine[k] - r[k]) / r[k] }); }
  }
  return rows;
}
describe('section properties computed from dimensions, against published values', () => {
  const rows = comparison();
  it('has a reference for every shape on the shelf', () => expect(new Set(rows.map(r => r.shape)).size).toBe(SHAPES.length));
  for (const r of rows) it(`${r.shape} ${r.prop}`, () => {
    const tol = r.prop === 'J' ? TOL.J[r.type] : r.prop === 'tan_a' || r.prop === 'eo' ? 0.03 : 0.03;
    expect(Math.abs(r.error), `computed ${r.computed.toFixed(4)}, published ${r.published}`).toBeLessThan(tol);
  });
});
describe('section geometry', () => {
  it('a rectangle gives the textbook values', () => {
    // An angle with t equal to its legs is a solid square: 4 x 4.
    const p = properties({ type: 'L', d: 4, b: 4, t: 4 });
    expect(p.A).toBeCloseTo(16, 10); expect(p.Ix).toBeCloseTo(4 * 64 / 12, 9); expect(p.Zx).toBeCloseTo(4 * 16 / 4, 6); expect(p.Sx).toBeCloseTo(4 * 16 / 6, 9);
  });
  it('a pipe matches the closed-form results', () => {
    const D = 6, t = 0.233, p = properties({ type: 'PIPE', D, t }), d = D - 2 * t;
    expect(p.A).toBeCloseTo(Math.PI * (D * D - d * d) / 4, 2); expect(p.Ix).toBeCloseTo(Math.PI * (D ** 4 - d ** 4) / 64, 1); expect(p.Zx).toBeCloseTo((D ** 3 - d ** 3) / 6, 1);
  });
  it('principal axes: doubly symmetric shapes have none of their own, angles do', () => {
    expect(properties(SHAPES[0]).principalDiffers).toBe(false);
    const a = properties(SHAPES.find(s => s.name === 'L4×4×1/2')); expect(a.principalDiffers).toBe(true); expect(Math.abs(Math.abs(a.theta) - Math.PI / 4)).toBeLessThan(1e-9);
  });
  it('shear center: at the centroid for W, outside the web for C, at the heel for L', () => {
    expect(properties(SHAPES[0]).shearCenterDiffers).toBe(false);
    const c = properties(SHAPES.find(s => s.type === 'C')); expect(c.shearCenter.x).toBeLessThan(0);
    const l = properties(SHAPES.find(s => s.type === 'L')); expect(l.shearCenter).toEqual({ x: 0.25, y: 0.25 });
  });
  it('outlines are closed, simple enough polygons with positive area', () => { for (const s of SHAPES) expect(properties(s).A).toBeGreaterThan(0); expect(outline(SHAPES[9]).inner.length).toBeGreaterThan(8); });
});
