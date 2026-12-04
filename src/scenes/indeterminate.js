// Scene 3: an indeterminate beam. Supports can be added, removed or changed by tapping them. The degree of
// indeterminacy, the deflected shape and the moments follow, and the previous arrangement stays as a faint ghost.
import * as THREE from 'three';
import { C, fmt, css } from '../kit/theme.js';
import { solveBeam, beamIndeterminacy, reactionCount } from '../solver/frame.js';
import { flat } from '../kit/parts.js';
import { MemberView, LoadHandle, Supports, UdlArrows, seatHeight, clearEx } from './common.js';

const E = 29000, I = 800, L = 30;
export const SLOTS = [0, 7.5, 15, 22.5, 30];
const ORDER = end => (end ? [null, 'roller', 'pin', 'fixed'] : [null, 'roller', 'pin']);
export const beamFor = types => ({ L, E, I, supports: SLOTS.map((x, i) => ({ x, type: types[i] })).filter(s => s.type) });
/** What to say about an arrangement of supports: { stable, degree, reactions, text }. */
export function describe(types) {
  const beam = beamFor(types), r = beam.supports.reduce((n, s) => n + reactionCount(s.type), 0);
  const horizontal = beam.supports.some(s => s.type !== 'roller'), enough = beam.supports.length >= 2 || beam.supports.some(s => s.type === 'fixed');
  if (!beam.supports.length) return { stable: false, reactions: 0, text: 'No supports' };
  if (!horizontal) return { stable: false, reactions: r, text: 'Unstable: nothing holds it sideways' };
  if (!enough) return { stable: false, reactions: r, text: 'Unstable: it can turn about the pin' };
  const d = r - 3;
  return { stable: true, degree: d, reactions: r, text: d === 0 ? 'Statically determinate' : `Indeterminate to degree ${d}` };
}

export default {
  id: 'indeterminate', menu: 'Indeterminate beam', title: 'Indeterminate beam', hint: 'tap under the beam to add or change supports',
  about: 'Indeterminate beam: add, remove or change supports and see the degree of indeterminacy and how deflection and moments redistribute.',
  steps: ['Tap a green ring to add a roller there', 'Tap a support again: roller, pin, fixed, none', 'Read the degree of indeterminacy at the top', 'The gray lines are the previous arrangement', 'Slide the point load and change the loads'],
  create(ctx) {
    const S = { types: ['pin', null, null, null, 'roller'], prev: null, w: 2, P: 10, px: 11, exaggeration: 20, show: { deflected: true, shear: false, moment: true, reactions: true, ghost: true }, dirty: true };
    const api = { bounds: { w: L + 9, h: 26, d: 3 }, state: S };
    // The beam stands on the table on its supports; the loads, then the shear and the moment diagrams, are above it.
    const SEAT = seatHeight(1.15), TOP = 27.4; ctx.root.position.set(-(L - 3) / 2, SEAT, -1.0); api.bounds = { w: L + 14, h: TOP + SEAT, d: 4.8 };
    const view = new MemberView(ctx.root, { a: { x: 0, y: 0 }, b: { x: L, y: 0 }, lanes: { V: { offset: 10.4, scale: 0.06, side: 1 }, M: { offset: 18.2, scale: 0.019, side: 1 } } });
    const udl = new UdlArrows(0, L, 0.8); ctx.root.add(udl);
    const handle = new LoadHandle(ctx, { path: [{ a: view.a, b: view.b, n: view.n, half: 0.75 }], length: 4.6, hint: '', onMove: (i, s) => { S.px = Math.round(s * L * 4) / 4; S.dirty = true; }, onAmount: (steps, ratio) => { S.P = Math.min(30, Math.max(0, Math.round((S.P * ratio + steps) * 2) / 2)); S.dirty = true; ctx.changed(); } });
    const head = ctx.label({ size: 1.2, accent: C.accent, anchor: 'left' }), maxM = ctx.label({ accent: C.moment }), maxD = ctx.label({ accent: C.deflected }), wLabel = ctx.label({ plain: true, size: 0.85, anchor: 'left' });
    const ghostTag = ctx.label({ plain: true, size: 0.8, anchor: 'left' }); ghostTag.set('previous').visible = false;
    const tags = [['V', 'Shear $V$'], ['M', 'Moment $M$']].map(([key, text]) => { const l = ctx.label({ plain: true, anchor: 'right', size: 0.85 }), p = view.ribbonPoint(key, 0, 0); l.set(text).at(ctx.root, p.x - 0.5, p.y, 0); return { l, key }; });
    let sup = null;
    // One place to tap for each possible support: a pad under the beam, with a ring that shows where a support can go.
    const pads = SLOTS.map((x, i) => {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 1.6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); pad.position.set(x, -2.0, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 8, 36), flat(C.support, { transparent: true, opacity: 0.55 })); ring.position.set(x, -1.75, 0);
      const plus = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.1), flat(C.support, { transparent: true, opacity: 0.7 })), plus2 = plus.clone(); plus2.rotation.z = Math.PI / 2; ring.add(plus, plus2);
      ctx.root.add(pad, ring);
      ctx.target({ object: pad, priority: 1, nearRadius: 0.05, name: 'support', grab: () => ring.getWorldPosition(new THREE.Vector3()), hover(on) { ring.scale.setScalar(on ? 1.25 : 1); pad.userData.hot = on; }, down() { cycle(i); return true; } });
      return { pad, ring };
    });
    const tapHint = ctx.label({ plain: true, size: 0.85, anchor: 'right' }); tapHint.set('tap a ring\nto add a support').at(ctx.root, -1.4, 0.2, 0); tapHint.visible = !ctx.state.demo;
    let tapped = false; ctx.onFrame(t => { if (tapped) return; const k = ctx.state.demo ? 1 : 1 + 0.14 * (0.5 + 0.5 * Math.sin(t * 4.5)); for (const q of pads) if (!q.pad.userData.hot) q.ring.scale.setScalar(k); });
    function cycle(i) {
      tapHint.visible = false; if (!tapped) { tapped = true; pads.forEach(q => q.ring.scale.setScalar(1)); }
      const order = ORDER(i === 0 || i === SLOTS.length - 1), next = order[(order.indexOf(S.types[i]) + 1) % order.length];
      S.prev = [...S.types]; S.types = S.types.map((t, k) => (k === i ? next : t)); rebuildSupports(); S.dirty = true; ctx.changed();
    }
    function rebuildSupports() {
      sup?.dispose();
      const list = SLOTS.map((x, i) => ({ x, y: 0, type: S.types[i], ...(S.types[i] === 'fixed' ? { angle: i === 0 ? 0 : Math.PI, arcAt: { x: i === 0 ? -1.2 : 1.2, y: 0 }, arcAngle: i === 0 ? Math.PI * 0.45 : -Math.PI * 0.55, below: 3.1 } : {}) })).filter(s => s.type);
      sup = new Supports(ctx, list, { size: 1.15, short: true, seat: SEAT });
      pads.forEach((p, i) => { p.ring.visible = !S.types[i]; });
    }
    const loads = () => [...(S.w > 0 ? [{ type: 'udl', w: S.w }] : []), ...(S.P > 0 ? [{ type: 'point', x: S.px, P: S.P }] : [])];
    function solve() {
      const info = S.info = describe(S.types), r = S.result = info.stable ? solveBeam(beamFor(S.types), loads()) : null;
      udl.set(S.w * 0.8); wLabel.visible = S.w > 0; wLabel.set(`$w$ = ${fmt(S.w)} kip/ft`).at(ctx.root, L + 0.6, 0.8 + S.w * 0.8, 0);
      handle.group.visible = S.P > 0; if (handle.label) handle.label.visible = S.P > 0; handle.set(0, S.px / L, S.P);
      head.set(r ? `${info.text}\n$r$ − 3 = ${info.reactions} − 3 = ${info.degree}` : `${info.text}\nadd or change a support`, r ? C.accent : 0xdc2626).at(ctx.root, -7.6, TOP - 1.6, 0);
      const sample = res => (s, side) => res.at(s * L, side), breaks = res => res.breaksX().map(x => x / L);
      if (!r) {
        view.draw(() => ({ dx: 0, dy: 0, V: 0, M: 0 }), [0, 1], { show: { deflected: false, shear: false, moment: false } }); view.ghost(null); sup.update(null, false);
        maxM.visible = maxD.visible = ghostTag.visible = false; for (const t of tags) t.l.visible = false; return;
      }
      const ex = S.extremes = r.extremes(), was = S.shown, shown = S.shown = clearEx(S.exaggeration, ex.D.dy, SEAT - 1.0);
      if (Math.round(was ?? -1) !== Math.round(shown)) ctx.changed();
      view.draw(sample(r), breaks(r), { exaggeration: shown, show: S.show });
      sup.update(r.reactions, S.show.reactions);
      const g = S.show.ghost && S.prev && describe(S.prev).stable && S.prev.join() !== S.types.join() ? solveBeam(beamFor(S.prev), loads()) : null;
      view.ghost(g ? sample(g) : null, g ? breaks(g) : [0, 1], { exaggeration: g ? clearEx(shown, g.extremes().D.dy, SEAT - 1.0) : shown, show: S.show });
      ghostTag.visible = !!g && S.show.moment; if (g) { const e = g.extremes().M, p = view.ribbonPoint('M', e.x / L, e.value); ghostTag.at(ctx.root, p.x + 0.4, p.y, 0); S.ghostM = e.value; }
      maxM.visible = S.show.moment; maxD.visible = S.show.deflected;
      const pm = view.ribbonPoint('M', ex.M.x / L, ex.M.value);
      maxM.set(`$M_{max}$ = ${fmt(ex.M.value)} kip·ft`).at(ctx.root, pm.x, pm.y, 0, 0, Math.sign(ex.M.value || 1) * 1.05);
      maxD.set(`$δ_{max}$ = ${fmt(ex.D.value)} in`).at(ctx.root, ex.D.x, -SEAT + 0.05, 1.7, 0, 0.55);
      for (const t of tags) t.l.visible = S.show[t.key === 'V' ? 'shear' : 'moment'];
    }
    rebuildSupports();
    Object.assign(api, {
      controls(panel) {
        panel.text(() => S.info?.text ?? '', { size: 28, h: 40 });
        panel.text(() => (S.info?.stable ? `Reactions $r$ = ${S.info.reactions}, equations = 3` : 'Tap a ring under the beam to add a support'), { size: 22, color: C.muted, h: 32 });
        panel.slider('Uniform load $w$', () => S.w, v => { S.w = v; S.dirty = true; }, { min: 0, max: 4, step: 0.25, format: v => `${fmt(v)} kip/ft` }).tip('The load spread along the whole beam.');
        panel.slider('Point load $P$', () => S.P, v => { S.P = v; S.dirty = true; }, { min: 0, max: 30, step: 0.5, format: v => `${fmt(v)} kip` }).tip('The single load. Grab its orange ball to slide it along the beam.');
        panel.slider('Deflection shown', () => S.exaggeration, v => { S.exaggeration = v; S.dirty = true; }, { min: 1, max: 150, step: 1, format: v => (S.shown < v - 0.5 ? `×${S.shown.toFixed(0)} (to the table)` : `×${v.toFixed(0)}`) }).tip('Multiplies the deflection in the picture only; the numbers stay real. The beam is never drawn through the table.');
        const chip = (key, label, color) => ({ label, color: css(color), get: () => S.show[key], set: v => { S.show[key] = v; S.dirty = true; } });
        const what = ['Show or hide the shear diagram (teal).', 'Show or hide the moment diagram (pink).', 'Show or hide the reactions (purple).', 'Show or hide the previous arrangement as gray lines, for comparison.'];
        panel.toggles([chip('shear', 'Shear', C.shear), chip('moment', 'Moment', C.moment)]).tip(h => what[h?.i ?? 0]);
        panel.toggles([chip('reactions', 'Reactions', C.reaction), chip('ghost', 'Previous', C.ghost)]).tip(h => what[2 + (h?.i ?? 0)]);
        panel.button('Reset supports', () => { S.prev = [...S.types]; S.types = ['pin', null, null, null, 'roller']; rebuildSupports(); S.dirty = true; }).tip('Back to a pin at the left end and a roller at the right end.');
      },
      update() { if (S.dirty) { S.dirty = false; solve(); ctx.changed(); } },
      demo() { S.prev = ['pin', null, null, null, 'roller']; S.types = ['fixed', null, 'roller', null, 'roller']; S.w = 2; S.P = 10; S.px = 22.5; S.exaggeration = 20; S.show = { deflected: true, shear: false, moment: true, reactions: true, ghost: true }; rebuildSupports(); S.dirty = true; },
      cycle, set(o) { Object.assign(S, o); rebuildSupports(); S.dirty = true; },
    });
    return api;
  },
};
