// Scene 2: influence lines. A unit load is dragged across a beam and the influence line of the chosen response draws
// itself as the load passes. The Mueller-Breslau shape (remove the restraint, impose a unit movement) can be shown
// below it; the two are computed separately and coincide.
import * as THREE from 'three';
import { C, fmt, css } from '../kit/theme.js';
import { influenceLine, influenceOrdinate, muellerBreslau } from '../solver/frame.js';
import { Strip, Band, flat, mat } from '../kit/parts.js';
import { MemberView, LoadHandle, Supports, seatHeight } from './common.js';

const E = 29000, I = 800, N = 120;
export const BEAMS = {
  one: { label: 'Single span', L: 24, supports: [{ x: 0, type: 'pin' }, { x: 24, type: 'roller' }], names: ['A', 'B'], c: 9 },
  two: { label: 'Two spans', L: 40, supports: [{ x: 0, type: 'pin' }, { x: 20, type: 'roller' }, { x: 40, type: 'roller' }], names: ['A', 'B', 'D'], c: 8 },
};
export const beamOf = b => ({ L: b.L, E, I, supports: b.supports });
/** The responses offered for a beam: [{ id, label, tex, response(c), unit, scale, color }]. */
export function responsesOf(key) {
  const b = BEAMS[key], list = [];
  b.supports.forEach((s, i) => { if (i < (key === 'two' ? 2 : 1)) list.push({ id: 'R' + i, label: `Reaction ${b.names[i]}`, tex: `R_${b.names[i]}`, response: () => ({ kind: 'reaction', support: i }), unit: 'kip', scale: 3.2, color: C.reaction }); });
  list.push({ id: 'V', label: 'Shear at C', tex: 'V_C', response: c => ({ kind: 'shear', x: c }), unit: 'kip', scale: 3.2, color: C.shear, atC: true });
  list.push({ id: 'M', label: 'Moment at C', tex: 'M_C', response: c => ({ kind: 'moment', x: c }), unit: 'kip·ft', scale: key === 'two' ? 0.62 : 0.55, color: C.moment, atC: true });
  return list;
}

export default {
  id: 'influence', menu: 'Influence lines', title: 'Influence lines', hint: 'slide the 1 kip load across the beam',
  about: 'Influence lines: move a unit load across a beam and see how a reaction, a shear or a moment changes with its position.',
  steps: ['Grab the orange ball and slide the 1 kip load', 'The line draws itself where the load has been', 'Press “Draw it” to trace the whole line', 'Pick another response: a reaction or a shear', 'Turn on the Müller-Breslau shape and compare'],
  create(ctx) {
    const S = { beam: 'one', resp: 'M', c: 9, x: 6, seen: [6, 6], mb: false, play: false, dirty: true, redo: true };
    let b, view, sup, handle, il, mbData, lane, mbLane, dot, valueLabel, cKnob, cLabel, tag, mbTag, hinge;
    const api = { bounds: { w: 30, h: 20, d: 3 }, state: S };
    const resp = () => responsesOf(S.beam).find(r => r.id === S.resp) ?? responsesOf(S.beam)[0];
    // The beam stands on the table; the influence line is drawn above it, and the Müller-Breslau shape above that.
    const SEAT = seatHeight(1.15), Y_IL = 9.6, Y_MB = 18.2;
    function build() {
      ctx.reset(); b = BEAMS[S.beam]; if (!responsesOf(S.beam).some(r => r.id === S.resp)) S.resp = 'M';
      ctx.root.position.set(-(b.L - 5.5) / 2, SEAT, -1.0); api.bounds = { w: b.L + 14.5, h: SEAT + (S.mb ? Y_MB + 4.6 : Y_IL + 4.8), d: 4.6 };
      view = new MemberView(ctx.root, { a: { x: 0, y: 0 }, b: { x: b.L, y: 0 } }); view.draw(() => ({ dx: 0, dy: 0 }), [0, 1], { show: { deflected: false } });
      sup = new Supports(ctx, b.supports.map(s => ({ x: s.x, y: 0, type: s.type })), { size: 1.15, seat: SEAT }); sup.update(null, false);
      b.supports.forEach((s, i) => { const l = ctx.label({ plain: true, size: 0.9, weight: 600 }); l.set(`$${b.names[i]}$`).at(ctx.root, s.x, -SEAT + 0.05, 1.9, 0, 0.55); });
      const r = resp(), color = r.color;
      lane = { base: new Strip(2, 0x39414d, 0.07), faint: new Strip(N + 4, color, 0.06, { transparent: true, opacity: 0.45 }), band: new Band(N + 4, color, 0.6), curve: new Strip(N + 4, color, 0.17), halo: new Strip(N + 4, 0xffffff, 0.36, { z: -0.03, transparent: true, opacity: 0.92, depthWrite: false }) }; lane.halo.renderOrder = 1;
      lane.base.update([{ x: 0, y: Y_IL }, { x: b.L, y: Y_IL }]); ctx.root.add(lane.halo, lane.base, lane.faint, lane.band, lane.curve);
      dot = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), flat(color)); ctx.root.add(dot);
      valueLabel = ctx.label({ accent: color }); tag = ctx.label({ plain: true, anchor: 'right', size: 0.85 }); tag.set(`Influence line\nfor $${r.tex}$`).at(ctx.root, -0.6, Y_IL, 0);
      mbLane = { base: new Strip(2, 0x39414d, 0.07), shape: new Strip(N + 6, C.deflected, 0.34), band: new Band(N + 6, C.deflected, 0.3) };
      mbLane.base.update([{ x: 0, y: Y_MB }, { x: b.L, y: Y_MB }]); ctx.root.add(mbLane.base, mbLane.band, mbLane.shape);
      mbTag = ctx.label({ plain: true, anchor: 'right', size: 0.85 }); hinge = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 14), mat(0xffffff, { roughness: 0.4 })); ctx.root.add(hinge);
      // The section C: a marker on the beam that can be slid.
      cKnob = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), mat(color, { roughness: 0.35, flatShading: true })); ctx.root.add(cKnob); cLabel = ctx.label({ plain: true, size: 0.95, weight: 600 }); cLabel.set('$C$');
      ctx.target({
        object: cKnob, priority: 4, nearRadius: 0.06, cursor: 'grab', grab: () => cKnob.getWorldPosition(new THREE.Vector3()),
        hover(on) { cKnob.scale.setScalar(on ? 1.25 : 1); },
        move(p) { const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(b.L, 0, 0)].map(q => ctx.root.localToWorld(q)), h = p.closestOnPath(pts); p.dragPoint = h.point; const c = Math.min(b.L - 1, Math.max(1, Math.round(h.s * b.L * 2) / 2)); if (c !== S.c) { S.c = c; S.redo = true; } },
        up(p) { p.dragPoint = null; },
      });
      handle = new LoadHandle(ctx, { path: [{ a: view.a, b: view.b, n: view.n }], length: 3, name: '', hint: 'grab and slide', onMove: (i, s) => { S.play = false; setX(s * b.L); } });
      S.redo = true;
    }
    function setX(x) { x = Math.min(b.L, Math.max(0, Math.round(x * 20) / 20)); S.x = x; S.seen = [Math.min(S.seen[0], x), Math.max(S.seen[1], x)]; S.dirty = true; }
    function redo() {
      const r = resp(), q = r.response(S.c);
      il = influenceLine(beamOf(b), q, N); mbData = muellerBreslau(beamOf(b), q, N); S.seen = [S.x, S.x]; S.redo = false; S.dirty = true;
      cKnob.visible = cLabel.visible = !!r.atC; cKnob.position.set(S.c, 0, 0.45); cLabel.at(ctx.root, S.c, 1.5, 0);
      lane.faint.update(il.xs.map((x, i) => ({ x, y: Y_IL + il.values[i] * r.scale })));
      const on = S.mb; mbLane.base.visible = mbLane.shape.visible = mbLane.band.visible = mbTag.visible = on; hinge.visible = on && !!r.atC;
      if (on && mbData) {
        const pts = mbData.xs.map((x, i) => ({ x, y: Y_MB + mbData.values[i] * r.scale }));
        mbLane.shape.update(pts); mbLane.band.update(mbData.xs.map(x => ({ x, y: Y_MB })), pts); hinge.position.set(S.c, Y_MB + (r.id === 'M' ? influenceOrdinate(beamOf(b), q, S.c) * r.scale : 0), 0.2);
        mbTag.set(r.id === 'M' ? 'Müller-Breslau\nhinge at $C$, unit kink' : r.id === 'V' ? 'Müller-Breslau\ncut at $C$, unit slip' : `Müller-Breslau\nlift $${r.tex.slice(-1)}$ by one unit`).at(ctx.root, -0.6, Y_MB, 0);
      }
    }
    function draw() {
      const r = resp(), q = r.response(S.c), val = influenceOrdinate(beamOf(b), q, S.x);
      S.value = val;
      // The part of the line already traced: the visited range, plus the exact end points.
      const xs = [S.seen[0]], ys = [influenceOrdinate(beamOf(b), q, S.seen[0])], pts = [], base = [];
      il.xs.forEach((x, i) => { if (x > S.seen[0] && x < S.seen[1]) { xs.push(x); ys.push(il.values[i]); } });
      if (S.seen[1] > S.seen[0]) { xs.push(S.seen[1]); ys.push(influenceOrdinate(beamOf(b), q, S.seen[1])); }
      xs.forEach((x, i) => {
        // A shear line jumps at C: put both sides of the jump in.
        if (r.id === 'V' && i > 0 && xs[i - 1] < S.c && x > S.c) { const l = influenceOrdinate(beamOf(b), q, S.c - 1e-7), rr = influenceOrdinate(beamOf(b), q, S.c + 1e-7); pts.push({ x: S.c, y: Y_IL + l * r.scale }, { x: S.c, y: Y_IL + rr * r.scale }); base.push({ x: S.c, y: Y_IL }, { x: S.c, y: Y_IL }); }
        pts.push({ x, y: Y_IL + ys[i] * r.scale }); base.push({ x, y: Y_IL });
      });
      const some = pts.length > 1; lane.curve.visible = lane.band.visible = lane.halo.visible = some; if (some) { lane.curve.update(pts); lane.band.update(base, pts); lane.halo.update(pts); }
      dot.position.set(S.x, Y_IL + val * r.scale, 0.05);
      handle.set(0, S.x / b.L, 1, '1 kip');
      valueLabel.set(`$${r.tex}$ = ${fmt(val)} ${r.unit}\nload at ${fmt(S.x)} ft`).at(ctx.root, S.x, Y_IL + val * r.scale, 0, 0, val >= 0 ? 1.05 : -1.05);
    }
    build();
    Object.assign(api, {
      controls(panel) {
        panel.tabs(Object.entries(BEAMS).map(([value, s]) => ({ value, label: s.label })), () => S.beam, v => { if (v !== S.beam) { S.beam = v; S.c = BEAMS[v].c; S.x = 6; build(); ctx.refit(); } }, { h: 54 }).tip(h => (h?.i ? 'A continuous beam over three supports (two spans of 20 ft). It is statically indeterminate, so the lines are curved.' : 'A simply supported beam, 24 ft long. Its influence lines are straight.'));
        panel.text(() => 'Influence line for', { size: 22, color: C.muted, h: 30 });
        const list = responsesOf(S.beam);
        panel.tabs(list.map(r => ({ value: r.id, label: `$${r.tex}$` })), () => S.resp, v => { if (v !== S.resp) { S.resp = v; build(); ctx.changed(); } }, { h: 58 }).tip(h => { const r = list[h?.i ?? 0]; return `${r.label}: how it changes as the 1 kip load moves.` + (r.atC ? ' C is the pink diamond on the beam; drag it to move the section.' : ''); });
        panel.text(() => { const r = resp(); return `$${r.tex}$ = ${fmt(S.value ?? 0)} ${r.unit}   (load at ${fmt(S.x)} ft)`; }, { size: 28, h: 46 });
        panel.buttons([{ label: () => S.play ? 'Pause' : 'Draw it', primary: true, onClick: () => { S.play = !S.play; if (S.play) { S.x = 0; S.seen = [0, 0]; } } }, { label: 'Clear', onClick: () => { S.play = false; S.seen = [S.x, S.x]; S.dirty = true; } }]).tip(h => (h?.i ? 'Erase the line drawn so far.' : 'Run the load across the whole beam and draw the complete influence line.'));
        panel.toggle('Müller-Breslau shape', () => S.mb, v => { S.mb = v; build(); ctx.refit(); }, { color: css(C.deflected) }).tip('Müller-Breslau: remove the restraint, give it a unit movement, and the bent beam has the shape of the influence line.');
      },
      update(dt) {
        if (S.redo) redo();
        if (S.play) { const nx = S.x + dt * b.L / 5; if (nx >= b.L) { setX(b.L); S.play = false; ctx.changed(); } else setX(nx); }
        if (S.dirty) { S.dirty = false; draw(); ctx.changed(); }
      },
      demo() { S.mb = true; S.x = BEAMS[S.beam].L; S.seen = [0, BEAMS[S.beam].L]; build(); ctx.refit(); S.seenDemo = true; },
      set(o) { Object.assign(S, o); build(); ctx.refit(); }, trace() { S.seen = [0, b.L]; S.dirty = true; }, setX,
    });
    // After a rebuild in demo mode the whole line stays drawn.
    const redo0 = redo; redo = function () { const keep = S.seenDemo ? [0, b.L] : null; redo0(); if (keep) { S.seen = keep; S.x = b.L * 0.62; S.seenDemo = false; } };
    return api;
  },
};
