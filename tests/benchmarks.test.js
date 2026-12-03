import { describe, it, expect } from 'vitest';
import { runBenchmarks } from '../src/solver/benchmarks.js';
import { solveBeam, beamIndeterminacy } from '../src/solver/frame.js';

describe('hand-calculation benchmarks', () => {
  const rows = runBenchmarks();
  for (const r of rows) it(`${r.group}: ${r.quantity}`, () => {
    expect(Number.isFinite(r.computed)).toBe(true);
    expect(r.error, `computed ${r.computed}, expected ${r.expected} ${r.unit}`).toBeLessThan(1e-6);
  });
  it('covers every case asked for', () => expect(rows.length).toBeGreaterThanOrEqual(40));
});
describe('stability and indeterminacy', () => {
  const b = supports => ({ L: 24, E: 29000, I: 800, supports });
  it('refuses a beam with no horizontal restraint', () => expect(solveBeam(b([{ x: 0, type: 'roller' }, { x: 24, type: 'roller' }]), [{ type: 'udl', w: 1 }])).toBeNull());
  it('refuses a beam on one pin', () => expect(solveBeam(b([{ x: 12, type: 'pin' }]), [{ type: 'udl', w: 1 }])).toBeNull());
  it('counts the degree of indeterminacy', () => {
    expect(beamIndeterminacy(b([{ x: 0, type: 'pin' }, { x: 24, type: 'roller' }]))).toBe(0);
    expect(beamIndeterminacy(b([{ x: 0, type: 'fixed' }, { x: 24, type: 'roller' }]))).toBe(1);
    expect(beamIndeterminacy(b([{ x: 0, type: 'fixed' }, { x: 12, type: 'roller' }, { x: 24, type: 'fixed' }]))).toBe(4);
  });
  it('keeps equilibrium', () => { const r = solveBeam(b([{ x: 0, type: 'fixed' }, { x: 12, type: 'roller' }, { x: 24, type: 'pin' }]), [{ type: 'udl', w: 2 }, { type: 'point', x: 7, P: 9 }]); expect(r.reactions.reduce((s, q) => s + q.Ry, 0)).toBeCloseTo(2 * 24 + 9, 8); });
});
