// Hand-calculation benchmarks for the frame wrapper. The same list feeds the unit tests, the table in the README
// and the Verification panel in the app. E = 29,000 ksi throughout.
import { solveBeam, solveFrame, influenceLine, muellerBreslau } from './frame.js';

const E = 29000;
export function runBenchmarks() {
  const rows = [];
  const add = (group, quantity, computed, expected, unit, formula) => rows.push({ group, quantity, computed, expected, unit, formula, error: expected === 0 ? Math.abs(computed) : Math.abs(computed - expected) / Math.abs(expected) });

  { // 1. Simply supported beam, point load
    const L = 20, a = 8, b = 12, P = 10, I = 800, EI = E * I, g = 'Simply supported beam, point load (L = 20 ft, P = 10 kip at 8 ft)';
    const r = solveBeam({ L, E, I, supports: [{ x: 0, type: 'pin' }, { x: L, type: 'roller' }] }, [{ type: 'point', x: a, P }]), ex = r.extremes();
    add(g, 'Left reaction', r.reactions[0].Ry, P * b / L, 'kip', 'Pb/L');
    add(g, 'Right reaction', r.reactions[1].Ry, P * a / L, 'kip', 'Pa/L');
    add(g, 'Moment under the load', r.at(a).M, P * a * b / L, 'kip-ft', 'Pab/L');
    add(g, 'Largest deflection', ex.D.value, P * a * 12 * ((L * L - a * a) * 144) ** 1.5 / (9 * Math.sqrt(3) * L * 12 * EI), 'in', 'Pa(L²−a²)^{3/2} / (9√3 L EI)');
    add(g, 'Where it occurs, from the left', ex.D.x, L - Math.sqrt((L * L - a * a) / 3), 'ft', 'L − √((L²−a²)/3)');
  }
  { // 2. Simply supported beam, uniform load
    const L = 24, w = 2, I = 1000, g = 'Simply supported beam, uniform load (L = 24 ft, w = 2 kip/ft)';
    const r = solveBeam({ L, E, I, supports: [{ x: 0, type: 'pin' }, { x: L, type: 'roller' }] }, [{ type: 'udl', w }]);
    add(g, 'Reaction', r.reactions[0].Ry, w * L / 2, 'kip', 'wL/2');
    add(g, 'Midspan moment', r.at(L / 2).M, w * L * L / 8, 'kip-ft', 'wL²/8');
    add(g, 'Midspan deflection', -r.at(L / 2).dy, 5 * (w / 12) * (L * 12) ** 4 / (384 * E * I), 'in', '5wL⁴ / (384 EI)');
  }
  { // 3. Cantilever, point load at the tip
    const L = 10, P = 5, I = 500, g = 'Cantilever, point load at the tip (L = 10 ft, P = 5 kip)';
    const r = solveBeam({ L, E, I, supports: [{ x: 0, type: 'fixed' }] }, [{ type: 'point', x: L, P }]);
    add(g, 'Moment at the wall', r.at(0).M, -P * L, 'kip-ft', '−PL');
    add(g, 'Tip deflection', -r.at(L).dy, P * (L * 12) ** 3 / (3 * E * I), 'in', 'PL³ / (3 EI)');
  }
  { // 4. Cantilever, uniform load
    const L = 12, w = 1.5, I = 600, g = 'Cantilever, uniform load (L = 12 ft, w = 1.5 kip/ft)';
    const r = solveBeam({ L, E, I, supports: [{ x: 0, type: 'fixed' }] }, [{ type: 'udl', w }]);
    add(g, 'Moment at the wall', r.at(0).M, -w * L * L / 2, 'kip-ft', '−wL²/2');
    add(g, 'Tip deflection', -r.at(L).dy, (w / 12) * (L * 12) ** 4 / (8 * E * I), 'in', 'wL⁴ / (8 EI)');
  }
  { // 5. Propped cantilever
    const L = 16, w = 2, P = 12, I = 700, sup = [{ x: 0, type: 'fixed' }, { x: L, type: 'roller' }];
    let g = 'Propped cantilever, uniform load (L = 16 ft, w = 2 kip/ft)';
    let r = solveBeam({ L, E, I, supports: sup }, [{ type: 'udl', w }]);
    add(g, 'Roller reaction', r.reactions[1].Ry, 3 * w * L / 8, 'kip', '3wL/8');
    add(g, 'Moment at the wall', r.at(0).M, -w * L * L / 8, 'kip-ft', '−wL²/8');
    add(g, 'Largest positive moment', r.at(5 * L / 8).M, 9 * w * L * L / 128, 'kip-ft', '9wL²/128');
    g = 'Propped cantilever, point load at midspan (L = 16 ft, P = 12 kip)';
    r = solveBeam({ L, E, I, supports: sup }, [{ type: 'point', x: L / 2, P }]);
    add(g, 'Roller reaction', r.reactions[1].Ry, 5 * P / 16, 'kip', '5P/16');
    add(g, 'Moment at the wall', r.at(0).M, -3 * P * L / 16, 'kip-ft', '−3PL/16');
    add(g, 'Moment under the load', r.at(L / 2).M, 5 * P * L / 32, 'kip-ft', '5PL/32');
    add(g, 'Deflection under the load', -r.at(L / 2).dy, 7 * P * (L * 12) ** 3 / (768 * E * I), 'in', '7PL³ / (768 EI)');
  }
  { // 6. Two-span continuous beam
    const L = 15, w = 3, I = 900, g = 'Two-span continuous beam, uniform load (2 × 15 ft, w = 3 kip/ft)';
    const r = solveBeam({ L: 2 * L, E, I, supports: [{ x: 0, type: 'pin' }, { x: L, type: 'roller' }, { x: 2 * L, type: 'roller' }] }, [{ type: 'udl', w }]);
    add(g, 'End reaction', r.reactions[0].Ry, 3 * w * L / 8, 'kip', '3wL/8');
    add(g, 'Middle reaction', r.reactions[1].Ry, 5 * w * L / 4, 'kip', '5wL/4');
    add(g, 'Moment over the middle support', r.at(L).M, -w * L * L / 8, 'kip-ft', '−wL²/8');
    add(g, 'Largest positive moment', r.at(3 * L / 8).M, 9 * w * L * L / 128, 'kip-ft', '9wL²/128');
  }
  { // 7. Portal frames (axial deformation made negligible so that the slope-deflection results apply)
    const h = 12, L = 20, Ic = 400, Ib = 800, A = 1e7, P = 10;
    const nodes = [{ x: 0, y: 0 }, { x: 0, y: h }, { x: L, y: h }, { x: L, y: 0 }], members = [{ a: 0, b: 1, E, I: Ic, A }, { a: 1, b: 2, E, I: Ib, A }, { a: 3, b: 2, E, I: Ic, A }];
    let g = 'Portal frame, fixed bases, sideways load at the top (h = 12 ft, L = 20 ft, P = 10 kip)';
    let r = solveFrame({ nodes, members, supports: [{ node: 0, type: 'fixed' }, { node: 3, type: 'fixed' }], loads: [{ type: 'point', member: 0, s: 1, Fx: P }] });
    const k = (Ib / L) / (Ic / h);
    add(g, 'Base moment (size)', Math.abs(r.at(0, 0).M), (P * h / 2) * (3 * k + 1) / (6 * k + 1), 'kip-ft', '(Ph/2)(3k+1)/(6k+1)');
    add(g, 'Moment at the top of the column (size)', Math.abs(r.at(0, 1).M), (P * h / 2) * (3 * k) / (6 * k + 1), 'kip-ft', '(Ph/2)(3k)/(6k+1)');
    add(g, 'Sideways reaction at each base (size)', Math.abs(r.reactions[0].Rx), P / 2, 'kip', 'P/2');
    add(g, 'Vertical reaction (size)', Math.abs(r.reactions[0].Ry), 2 * (P * h / 2) * (3 * k) / (6 * k + 1) / L, 'kip', '2M_top/L');
    g = 'Portal frame, pinned bases, point load at midspan (h = 12 ft, L = 20 ft, P = 10 kip)';
    r = solveFrame({ nodes, members, supports: [{ node: 0, type: 'pin' }, { node: 3, type: 'pin' }], loads: [{ type: 'point', member: 1, s: 0.5, Fy: -P }] });
    const k2 = (Ib / Ic) * (h / L), H = 3 * P * L / (8 * h * (2 * k2 + 3));
    add(g, 'Vertical reaction', r.reactions[0].Ry, P / 2, 'kip', 'P/2');
    add(g, 'Thrust at each base (size)', Math.abs(r.reactions[0].Rx), H, 'kip', '3PL / (8h(2k+3))');
    add(g, 'Corner moment (size)', Math.abs(r.at(1, 0).M), H * h, 'kip-ft', 'Hh');
    add(g, 'Moment under the load', r.at(1, 0.5).M, P * L / 4 - H * h, 'kip-ft', 'PL/4 − Hh');
  }
  { // 8. Influence lines, and the Mueller-Breslau shapes computed on their own
    const L = 20, I = 800, ss = { L, E, I, supports: [{ x: 0, type: 'pin' }, { x: L, type: 'roller' }] };
    let g = 'Influence lines, simply supported beam (L = 20 ft)';
    const worst = (il, f) => il.xs.reduce((m, x, i) => Math.max(m, Math.abs(il.values[i] - f(x))), 0);
    add(g, 'Left reaction: largest difference from 1 − x/L', worst(influenceLine(ss, { kind: 'reaction', support: 0 }), x => 1 - x / L), 0, '', '1 − x/L');
    add(g, 'Moment at 8 ft: largest difference from the triangle', worst(influenceLine(ss, { kind: 'moment', x: 8 }), x => x <= 8 ? x * 12 / L : 8 * (L - x) / L), 0, 'ft', 'x b/L, a(L−x)/L');
    add(g, 'Shear at 8 ft: largest difference', worst(influenceLine(ss, { kind: 'shear', x: 8 }), x => x < 8 ? -x / L : 1 - x / L), 0, '', '−x/L, 1 − x/L');
    const two = { L: 2 * L, E, I, supports: [{ x: 0, type: 'pin' }, { x: L, type: 'roller' }, { x: 2 * L, type: 'roller' }] };
    g = 'Influence lines, two-span continuous beam (2 × 20 ft)';
    const ilB = influenceLine(two, { kind: 'reaction', support: 1 }), ilM = influenceLine(two, { kind: 'moment', x: L });
    const mirror = x => (x <= L ? x : 2 * L - x);
    add(g, 'Middle reaction: largest difference', worst(ilB, x => { const u = mirror(x); return u * (3 * L * L - u * u) / (2 * L ** 3); }), 0, '', 'x(3L²−x²) / (2L³)');
    add(g, 'Moment over the middle support: largest difference', worst(ilM, x => { const u = mirror(x); return -u * (L * L - u * u) / (4 * L * L); }), 0, 'ft', '−x(L²−x²) / (4L²)');
    g = 'Müller-Breslau shape against the influence line (largest difference)';
    const diff = (beam, resp) => { const il = influenceLine(beam, resp, 40), mb = muellerBreslau(beam, resp, 40); let m = 0; il.xs.forEach((x, i) => { if (resp.kind === 'shear' && Math.abs(x - resp.x) < 1e-9) return; const j = mb.xs.findIndex(q => Math.abs(q - x) < 1e-9); m = Math.max(m, Math.abs(mb.values[j] - il.values[i])); }); return m; };
    add(g, 'Simply supported: reaction', diff(ss, { kind: 'reaction', support: 0 }), 0, '', 'unit lift');
    add(g, 'Simply supported: moment at 8 ft', diff(ss, { kind: 'moment', x: 8 }), 0, 'ft', 'unit kink');
    add(g, 'Simply supported: shear at 8 ft', diff(ss, { kind: 'shear', x: 8 }), 0, '', 'unit slip');
    add(g, 'Two-span: middle reaction', diff(two, { kind: 'reaction', support: 1 }), 0, '', 'unit lift');
    add(g, 'Two-span: moment at 12 ft', diff(two, { kind: 'moment', x: 12 }), 0, 'ft', 'unit kink');
    add(g, 'Two-span: shear at 12 ft', diff(two, { kind: 'shear', x: 12 }), 0, '', 'unit slip');
    add(g, 'Two-span: moment over the middle support', diff(two, { kind: 'moment', x: L }), 0, 'ft', 'unit kink');
  }
  return rows;
}
