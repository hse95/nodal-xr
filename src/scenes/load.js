// Scene 1: load and deflection. A simply supported beam or a portal frame with one point load that can be slid
// along any member. The deflected shape, the shear and moment ribbons, the reactions and the two maxima follow live.
import { C, fmt, css } from '../kit/theme.js';
import { solveFrame } from '../solver/frame.js';
import { MemberView, LoadHandle, Supports, seatHeight, clearEx, W_PROFILE, COL_PROFILE } from './common.js';

const E = 29000;
// W18x50 beam and W10x49 columns: only I and A are needed here (in^4, in^2).
const BEAM = { I: 800, A: 14.7 }, COL = { I: 272, A: 14.4 };
// The structures stand on the table (or the floor): the beam on its supports, the frame on its bases. The diagrams go above.
const SEAT = seatHeight(1.25), BASE = 0.63;

export const STRUCTURES = {
  beam: {
    label: 'Beam', nodes: [{ x: 0, y: 0 }, { x: 24, y: 0 }], members: [{ a: 0, b: 1, ...BEAM, profile: W_PROFILE, side: 1, V: [9.2, 0.085], M: [13.6, 0.021] }],
    supports: [{ node: 0, type: 'pin' }, { node: 1, type: 'roller' }], load: { member: 0, s: 0.375, P: 20 }, Pmax: 40, exaggeration: 40, seat: SEAT,
    box: { x0: -3.2, x1: 27.2, y0: -SEAT, y1: 19.6 }, note: 'W18×50, $E$ = 29,000 ksi, $L$ = 24 ft',
  },
  frame: {
    label: 'Portal frame', nodes: [{ x: 0, y: 0 }, { x: 0, y: 12 }, { x: 20, y: 12 }, { x: 20, y: 0 }],
    members: [{ a: 0, b: 1, ...COL, profile: COL_PROFILE, side: 1, V: [2.4, 0.07], M: [5.2, 0.024] }, { a: 1, b: 2, ...BEAM, profile: W_PROFILE, side: -1, V: [4.3, 0.07], M: [8.3, 0.024] }, { a: 2, b: 3, ...COL, profile: COL_PROFILE, side: 1, V: [2.4, 0.07], M: [5.2, 0.024] }],
    supports: [{ node: 0, type: 'fixed' }, { node: 3, type: 'fixed' }], load: { member: 1, s: 0.35, P: 20 }, Pmax: 40, exaggeration: 60, seat: BASE,
    box: { x0: -9.2, x1: 29.2, y0: -BASE, y1: 18.6 }, note: 'W18×50 beam, W10×49 columns, fixed bases',
  },
};
/** The frame definition the solver gets for a structure and a load: used by the scene and by the tests. */
export function loadCase(st, load) {
  const m = st.members[load.member], a = st.nodes[m.a], b = st.nodes[m.b], L = Math.hypot(b.x - a.x, b.y - a.y), n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
  return { nodes: st.nodes, members: st.members.map(q => ({ a: q.a, b: q.b, E, I: q.I, A: q.A })), supports: st.supports, loads: [{ type: 'point', member: load.member, s: load.s, Fx: -n.x * load.P, Fy: -n.y * load.P }] };
}

export default {
  id: 'load', menu: 'Load & deflection', title: 'Load and deflection', hint: 'grab the orange ball and slide the load',
  about: 'Load and deflection: slide a point load along a beam or a frame and watch the deflection, shear, moment and reactions.',
  steps: ['Grab the orange ball and slide the load', 'Watch the shear and moment ribbons follow', 'Make the load larger or smaller', 'Switch to the portal frame and push a column', 'Choose Life-size and walk under the frame'],
  create(ctx) {
    const S = { kind: 'beam', exaggeration: 40, show: { deflected: true, shear: true, moment: true, reactions: true }, load: null, result: null, dirty: true };
    let st, views, sup, handle, maxM, maxD, tags = [];
    const api = { bounds: { w: 30, h: 21, d: 3 }, state: S };
    function build() {
      ctx.reset(); st = STRUCTURES[S.kind]; S.load = { ...st.load }; S.shown = S.exaggeration = st.exaggeration;
      const { x0, x1, y0, y1 } = st.box; ctx.root.position.set(-(x0 + x1) / 2, -y0, 0); ctx.root.position.z = -1.2; api.bounds = { w: x1 - x0, h: y1 - y0, d: 5.2 };
      views = st.members.map(m => new MemberView(ctx.root, { a: st.nodes[m.a], b: st.nodes[m.b], profile: m.profile, lanes: { V: { offset: m.V[0], scale: m.V[1], side: m.side }, M: { offset: m.M[0], scale: m.M[1], side: m.side } } }));
      const frame = S.kind === 'frame';
      sup = new Supports(ctx, st.supports.map((s, i) => ({ ...st.nodes[s.node], type: s.type, ...(frame ? { angle: Math.PI / 2, side: i ? 1 : -1, below: 0.6, labelAt: { x: (i ? -1 : 1) * 4.2 }, arcAt: { x: (i ? 1 : -1) * 0.2, y: 1.2 }, arcAngle: i ? -Math.PI * 0.75 : Math.PI * 0.6 } : {}) })), { size: 1.25, depth: 1, seat: st.seat });
      handle = new LoadHandle(ctx, {
        path: views.map((v, i) => ({ a: v.a, b: v.b, n: v.n, half: st.members[i].profile === W_PROFILE ? 0.75 : 0.43 })),
        onMove: (i, s) => { S.load.member = i; S.load.s = Math.round(s * 200) / 200; S.dirty = true; },
        onAmount: (steps, ratio) => { S.load.P = Math.min(st.Pmax, Math.max(1, Math.round((S.load.P * ratio + steps) * 2) / 2)); S.dirty = true; ctx.changed(); },
      });
      maxM = ctx.label({ accent: C.moment }); maxD = ctx.label({ accent: C.deflected });
      tags = views.flatMap((v, i) => (frame ? [] : [['V', 'Shear $V$'], ['M', 'Moment $M$']].map(([key, text]) => { const l = ctx.label({ plain: true, anchor: 'right', size: 0.85 }), p = v.ribbonPoint(key, 0, 0); l.set(text).at(ctx.root, p.x - 0.5, p.y, 0); return { l, key }; })));
      S.dirty = true;
    }
    function solve() {
      const r = S.result = solveFrame(loadCase(st, S.load)); if (!r) return;
      // A beam on the table: the drawn deflection stops short of the table top.
      const ex = S.extremes = r.extremes(), was = S.shown, shown = S.shown = S.kind === 'beam' ? clearEx(S.exaggeration, ex.D.dy, SEAT - 1.0) : S.exaggeration;
      if (Math.round(was) !== Math.round(shown)) ctx.changed();
      views.forEach((v, m) => v.draw((s, side) => r.at(m, s, side), r.breaks(m), { exaggeration: shown, show: S.show }));
      handle.set(S.load.member, S.load.s, S.load.P);
      sup.update(r.reactions, S.show.reactions, S.kind === 'frame' && ctx.state.size === 'life');
      const k = shown / 12;
      maxM.visible = S.show.moment; maxD.visible = S.show.deflected;
      const pm = views[ex.M.member].ribbonPoint('M', ex.M.s, ex.M.value), vm = views[ex.M.member];
      maxM.set(`$M_{max}$ = ${fmt(ex.M.value)} kip·ft`).at(ctx.root, pm.x, pm.y, 0, vm.n.x * Math.sign(ex.M.value || 1) * 0.3, (Math.abs(vm.n.y) > 0.5 ? Math.sign(ex.M.value || 1) * vm.n.y : 0) * 1.05);
      maxM.anchorSide = Math.abs(vm.n.x) > 0.5 ? (vm.n.x * Math.sign(ex.M.value || 1) > 0 ? 'left' : 'right') : 'center';
      const vd = views[ex.D.member], below = vd.n.y > 0.5;
      // Under a beam there is little room above the table: the value stands in front of the beam, at the point of largest deflection.
      if (below) maxD.set(`$δ_{max}$ = ${fmt(ex.D.value)} in`).at(ctx.root, ex.D.x, -SEAT + 0.05, 0.9, 0, 0.55);
      else maxD.set(`$δ_{max}$ = ${fmt(ex.D.value)} in`).at(ctx.root, ex.D.x + ex.D.dx * k - vd.n.x * 1.2, ex.D.y + ex.D.dy * k - vd.n.y * 1.2, 0, 0, 0);
      maxD.anchorSide = below ? 'center' : vd.n.x > 0 ? 'left' : 'right';
      for (const t of tags) t.l.visible = S.show[t.key === 'V' ? 'shear' : 'moment'];
    }
    build();
    Object.assign(api, {
      controls(panel) {
        panel.tabs(Object.entries(STRUCTURES).map(([value, s]) => ({ value, label: s.label })), () => S.kind, v => { if (v !== S.kind) { S.kind = v; build(); ctx.refit(); } }, { h: 54 }).tip(h => (h?.i ? 'A portal frame with fixed bases. The load can go on the beam or on either column.' : 'A simply supported beam, 24 ft long.'));
        panel.text(() => st.note, { size: 22, color: C.muted, h: 32 });
        panel.slider('Load $P$', () => S.load.P, v => { S.load.P = v; S.dirty = true; }, { min: 1, max: st.Pmax, step: 0.5, format: v => `${fmt(v)} kip` }).tip('How large the point load is. You can also hold the orange ball and push the thumbstick, or pull with your other hand.');
        panel.slider('Deflection shown', () => S.exaggeration, v => { S.exaggeration = v; S.dirty = true; }, { min: 1, max: 150, step: 1, format: v => (S.shown < v - 0.5 ? `×${S.shown.toFixed(0)} (to the table)` : `×${v.toFixed(0)}`) }).tip('Real deflections are too small to see. This multiplies them in the picture only; the numbers stay real. A beam is never drawn through the table.');
        const chip = (key, label, color) => ({ label, color: css(color), get: () => S.show[key], set: v => { S.show[key] = v; S.dirty = true; } });
        const what = ['Show or hide the deflected shape.', 'Show or hide the shear diagram (teal).', 'Show or hide the moment diagram (pink), drawn on the compression side.', 'Show or hide the reactions at the supports (purple).'];
        panel.toggles([chip('deflected', 'Deflection', C.deflected), chip('shear', 'Shear', C.shear)]).tip(h => what[h?.i ?? 0]);
        panel.toggles([chip('moment', 'Moment', C.moment), chip('reactions', 'Reactions', C.reaction)]).tip(h => what[2 + (h?.i ?? 0)]);
      },
      update() { if (S.dirty) { S.dirty = false; solve(); } },
      resized() { S.dirty = true; },
      demo() { S.load = { ...st.load }; S.exaggeration = st.exaggeration; S.show = { deflected: true, shear: true, moment: true, reactions: true }; S.dirty = true; },
      setLoad(member, s, P) { Object.assign(S.load, { member, s, P: P ?? S.load.P }); S.dirty = true; },
      setKind(kind) { S.kind = kind; build(); ctx.refit(); },
    });
    return api;
  },
};
