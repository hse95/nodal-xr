// Scene 4: steel shapes. A shelf of common shapes; pick one to inspect it, turn it, scale it and slice it. The
// centroid, the axes and the shear center are marked on the cut, the section properties are computed from the
// dimensions, and a short beam of the same shape can be bent about either axis to compare stiffness.
import * as THREE from 'three';
import { C, fmt, css } from '../kit/theme.js';
import { SHAPES, outline, properties, E_STEEL } from '../solver/sections.js';
import { solveBeam } from '../solver/frame.js';
import { SweptSolid, Strip, mat, flat, knob, supportSymbol } from '../kit/parts.js';

const IN = 1 / 12;                  // the scene is in feet at true size
const SPAN = 12;                    // ft, the bending beam
const sig = (x, n = 3) => { if (!Number.isFinite(x)) return '–'; const a = Math.abs(x); return a >= 1000 ? Math.round(x).toLocaleString('en-US') : a >= 100 ? x.toFixed(0) : a >= 10 ? x.toFixed(1) : a >= 1 ? x.toFixed(2) : x.toFixed(3); };

function shapeGeometry(s, length) {
  const o = outline(s), p = properties(s), path = pts => pts.map(([x, y]) => new THREE.Vector2((x - p.cx) * IN, (y - p.cy) * IN));
  const sh = new THREE.Shape(path(o.outer)); if (o.inner) sh.holes.push(new THREE.Path(path(o.inner)));
  return new THREE.ExtrudeGeometry(sh, { depth: length, bevelEnabled: false, curveSegments: 4 });
}
/** Stiffness of the bending beam at midspan, kip/in, from the solver (a unit load and its deflection). */
export function midspanStiffness(I) {
  const r = solveBeam({ L: SPAN, E: E_STEEL, I, supports: [{ x: 0, type: 'pin' }, { x: SPAN, type: 'roller' }] }, [{ type: 'point', x: SPAN / 2, P: 1 }]);
  return 1 / -r.at(SPAN / 2).dy;
}

export default {
  id: 'shapes', menu: 'Steel shapes', title: 'Steel shapes', hint: 'tap a shape on the shelf, then grab the large piece',
  about: 'Steel shapes: pick a W, WT, C, L or HSS shape, turn it, slice it, read its section properties, and bend a beam about each axis.',
  steps: ['Tap a shape on the shelf', 'Grab the large piece and turn it', 'Move the Slice slider to cut it', 'Pull the orange ball down to bend the beam', 'Switch to the weak axis and pull again'],
  create(ctx) {
    const S = { pick: 3, cut: 0.4, marks: true, axis: 'strong', pull: 0.45, dirty: true };
    const api = { bounds: { w: 16.4, h: 10.6, d: 3.2, life: 1 }, state: S };
    ctx.root.position.set(-8.2, 0, 0);
    const steel = mat(0xb4bcc8, { metalness: 0.3, roughness: 0.42 }); steel.userData.structure = true;
    const steelHot = mat(0x5b8def, { metalness: 0.25, roughness: 0.4 }), cutMat = flat(C.cut), ghostMat = mat(0xb4bcc8, { transparent: true, opacity: 0.2, depthWrite: false, metalness: 0.2 });

    // ---- the shelf: two boards with six pieces each ----
    const shelf = new THREE.Group(); shelf.position.set(0.3, 5.0, -0.2); ctx.root.add(shelf);
    const board = mat(0xf2efe8, { roughness: 0.85 }), pieces = [];
    const PER = 6, widths = SHAPES.map(s => properties(s).width * IN), rowW = r => widths.slice(r * PER, r * PER + PER).reduce((a, b) => a + b, 0) + 0.34 * (PER - 1), W = Math.max(rowW(0), rowW(1)) + 0.5;
    [0, 2.55].forEach(y => { const b = new THREE.Mesh(new THREE.BoxGeometry(W, 0.07, 1.25), board); b.position.set(W / 2, y - 0.035, 0.45); shelf.add(b); });
    const back = new THREE.Mesh(new THREE.BoxGeometry(W, 5.0, 0.05), mat(0xfaf8f3, { roughness: 0.9 })); back.position.set(W / 2, 2.43, -0.2); shelf.add(back);
    const shelfTag = ctx.label({ plain: true, size: 0.85, weight: 600 });
    SHAPES.forEach((s, i) => {
      const row = Math.floor(i / PER), p = properties(s), m = new THREE.Mesh(shapeGeometry(s, 0.85), steel);
      let x = 0.25 + (W - 0.5 - rowW(row)) / 2; for (let k = row * PER; k < i; k++) x += widths[k] + 0.34;
      m.position.set(x + p.cx * IN, (row ? 0 : 2.55) + p.cy * IN, 0.02); shelf.add(m); pieces.push(m);
      ctx.target({
        object: m, priority: 1, nearRadius: 0.05, grab: () => m.getWorldPosition(new THREE.Vector3()),
        hover(on) { m.material = on || S.pick === i ? steelHot : steel; if (on) shelfTag.set(s.name).at(shelf, m.position.x, m.position.y + (p.height - p.cy) * IN + 0.22, 0.45); shelfTag.visible = on; },
        down() { select(i); return true; },
      });
    });
    shelfTag.visible = false;

    // ---- the piece being inspected ----
    const bench = new THREE.Group(); bench.position.set(W + 2.6, 7.3, 0.4); ctx.root.add(bench);
    const piece = new THREE.Group(); bench.add(piece);
    const HOME = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.16, 0.6, 0, 'YXZ'));
    let solid, rest, cap, marks, blade, props, shape, len = 2.6, k0 = 1;
    const card = ctx.label({ table: true, size: 1.0, anchor: 'left', accent: C.accent }), nameTag = ctx.label({ size: 1.1, weight: 600 });
    const markLabels = { c: ctx.label({ plain: true, size: 0.8, anchor: 'left' }), s: ctx.label({ plain: true, size: 0.8, anchor: 'right' }), x: ctx.label({ plain: true, size: 0.8 }), y: ctx.label({ plain: true, size: 0.8 }), p: ctx.label({ plain: true, size: 0.8 }) };
    function select(i) { pieces[S.pick].material = steel; S.pick = i; pieces[i].material = steelHot; buildPiece(); S.dirty = true; ctx.changed(); }
    function buildPiece() {
      piece.clear(); shape = SHAPES[S.pick]; props = properties(shape);
      k0 = 3.0 / Math.max(props.height, props.width, 7) / IN; len = 2.8 / k0;       // drawn so that the section is easy to read
      piece.scale.setScalar(k0 * (S.scale ?? 1)); piece.quaternion.copy(S.quat ?? HOME); piece.position.set(0, 0, 0);
      solid = new THREE.Mesh(shapeGeometry(shape, 1), steel); rest = new THREE.Mesh(solid.geometry, ghostMat); cap = new THREE.Mesh(shapeGeometry(shape, 0.004), cutMat);
      marks = new THREE.Group(); blade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flat(C.cut, { transparent: true, opacity: 0.08, depthWrite: false }));
      const half = Math.max(props.height, props.width) * IN * 0.5, ext = half * 1.5, cxy = (x, y) => ({ x: (x - props.cx) * IN, y: (y - props.cy) * IN });
      const line = (a, b, color, w = 0.012) => { const st = new Strip(2, color, w * half / 0.5, { z: 0 }); st.update([a, b]); marks.add(st); return st; };
      line({ x: -ext, y: 0 }, { x: ext, y: 0 }, 0x161a21); line({ x: 0, y: -ext }, { x: 0, y: ext }, 0x161a21);
      if (props.principalDiffers) { const c = Math.cos(props.theta), s = Math.sin(props.theta); line({ x: -ext * c, y: -ext * s }, { x: ext * c, y: ext * s }, C.moment); line({ x: ext * s, y: -ext * c }, { x: -ext * s, y: ext * c }, C.moment); }
      const dotAt = (p, color) => { const d = new THREE.Mesh(new THREE.CircleGeometry(half * 0.07, 24), flat(color)); d.position.set(p.x, p.y, 0.002); marks.add(d); const ring = new THREE.Mesh(new THREE.RingGeometry(half * 0.07, half * 0.1, 24), flat(0xffffff)); ring.position.copy(d.position); marks.add(ring); return d; };
      dotAt({ x: 0, y: 0 }, 0x161a21); const sc = cxy(props.shearCenter.x, props.shearCenter.y); if (props.shearCenterDiffers) dotAt(sc, C.accent);
      piece.add(solid, rest, cap, marks, blade);
      blade.scale.set(half * 2.9, half * 2.9, 1);
      markLabels.c.set('centroid').at(marks, half * 0.14, -half * 0.16, 0); markLabels.x.set('$x$').at(marks, ext * 1.08, 0, 0); markLabels.y.set('$y$').at(marks, 0, ext * 1.08, 0);
      markLabels.s.set('shear center').at(marks, sc.x - half * 0.14, sc.y + half * 0.16, 0); markLabels.p.set('principal axis').at(marks, ext * 0.92 * Math.cos(props.theta), ext * 0.92 * Math.sin(props.theta) + half * 0.16, 0);
      setCut(); buildBeam();
    }
    function setCut() {
      const z = len / 2 - len * S.cut;                // the cut, measured from the end that faces the viewer; the part in front of it is a ghost
      solid.scale.set(1, 1, Math.max(1e-4, z + len / 2)); solid.position.z = -len / 2; rest.scale.set(1, 1, Math.max(1e-4, len / 2 - z)); rest.position.z = z; cap.position.z = z + 0.001; marks.position.z = z + 0.012;
      blade.position.z = z + 0.008; rest.visible = S.cut > 0.02; blade.visible = S.cut > 0.02 && S.cut < 0.98;
      marks.visible = S.marks; for (const k in markLabels) markLabels[k].visible = S.marks && (k !== 's' || props.shearCenterDiffers) && (k !== 'p' || props.principalDiffers);
    }
    // Grab the piece to turn it; the thumbstick, a second hand or the mouse wheel changes its size.
    const q0 = new THREE.Quaternion(), p0 = new THREE.Quaternion(), start = new THREE.Vector3(), startPos = new THREE.Vector3(), last = new THREE.Vector2();
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); bench.add(hit);
    ctx.target({
      object: hit, priority: 2, nearRadius: 0.12, cursor: 'grab', name: 'piece', grab: () => bench.getWorldPosition(new THREE.Vector3()),
      down(p) { q0.copy(piece.quaternion); p0.copy(p.quat).invert(); start.copy(p.mode === 'near' ? p.nearPoint : p.ray.origin); startPos.copy(piece.position); last.set(ctx.input.mouseNdc.x, ctx.input.mouseNdc.y); return true; },
      move(p) {
        if (p.kind === 'mouse') { const n = ctx.input.mouseNdc, dx = n.x - last.x, dy = n.y - last.y; last.copy(n); const cam = ctx.app.camera, qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), dx * 3.2), qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), -dy * 3.2), inv = bench.getWorldQuaternion(new THREE.Quaternion()).invert(), wq = bench.getWorldQuaternion(new THREE.Quaternion()); piece.quaternion.premultiply(inv.clone().multiply(qy).multiply(qx).multiply(wq)); }
        else {
          // Turn with the hand: the change in the hand's orientation since the grab, expressed in the bench's frame.
          const wq = bench.getWorldQuaternion(new THREE.Quaternion()), d = p.quat.clone().multiply(p0); piece.quaternion.copy(wq.clone().invert().multiply(d).multiply(wq).multiply(q0));
          if (p.mode === 'near') { const move = p.nearPoint.clone().sub(start); bench.worldToLocal(move.add(bench.getWorldPosition(new THREE.Vector3()))); piece.position.copy(startPos).add(move); }
        }
        S.quat = piece.quaternion.clone();
      },
      axis(x, y, dt) { S.scale = THREE.MathUtils.clamp((S.scale ?? 1) * (1 + y * dt * 1.2), 0.4, 2.6); piece.scale.setScalar(k0 * S.scale); },
      stretch(r) { S.scale = THREE.MathUtils.clamp((S.scale ?? 1) * r, 0.4, 2.6); piece.scale.setScalar(k0 * S.scale); },
    });

    // ---- the bending beam ----
    const beamG = new THREE.Group(); beamG.position.set((16.4 - SPAN) / 2, 1.9, 0.5); ctx.root.add(beamG);
    let beamSolid = null, beamHole = null, kStrong = 1, kWeak = 1, half = 0.5;
    const handle = knob(0.3, C.load); beamG.add(handle);
    const pullLabel = ctx.label({ accent: C.load, anchor: 'left' });
    let pulled = false; ctx.onFrame(t => { handle.userData.ring.scale.setScalar(pulled || ctx.state.demo ? 1 : 1 + 0.16 * (0.5 + 0.5 * Math.sin(t * 4.5))); });
    [0, SPAN].forEach((x, i) => { const g = supportSymbol(i ? 'roller' : 'pin', 0.7, 1.1); g.userData.x = x; beamG.add(g); g.name = 'sup' + i; });
    function profileOf(pts, weak) { return pts.map(([x, y]) => (weak ? [(y - props.cy) * IN, -(x - props.cx) * IN] : [(x - props.cx) * IN, (y - props.cy) * IN])); }
    function buildBeam() {
      beamSolid?.removeFromParent(); beamHole?.removeFromParent(); beamSolid?.geometry.dispose(); beamHole?.geometry.dispose();
      const o = outline(shape), weak = S.axis === 'weak', thin = pts => (pts.length > 40 ? pts.filter((_, i) => i % 3 === 0) : pts);
      beamSolid = new SweptSolid(profileOf(thin(o.outer), weak), 33, C.steel, { metalness: 0.55, roughness: 0.38 }); beamG.add(beamSolid);
      beamHole = o.inner ? new SweptSolid(profileOf(thin(o.inner), weak), 33, 0x2b303a, { metalness: 0.1, roughness: 0.9 }) : null; if (beamHole) beamG.add(beamHole);
      half = (weak ? Math.max(props.cx, props.width - props.cx) : Math.max(props.cy, props.height - props.cy)) * IN;
      const below = (weak ? props.cx : props.cy) * IN;
      beamG.children.forEach(g => { if (g.name?.startsWith('sup')) g.position.set(g.userData.x, -below, 0); });
      kStrong = midspanStiffness(props.Ix); kWeak = midspanStiffness(props.Iy); S.dirty = true;
    }
    const VIS = 5;        // one inch of real deflection is drawn as 5 inches
    function drawBeam() {
      const I = S.axis === 'weak' ? props.Iy : props.Ix, k = S.axis === 'weak' ? kWeak : kStrong, P = k * S.pull;
      const r = solveBeam({ L: SPAN, E: E_STEEL, I, supports: [{ x: 0, type: 'pin' }, { x: SPAN, type: 'roller' }] }, [{ type: 'point', x: SPAN / 2, P }]);
      const pts = []; for (let i = 0; i < 33; i++) { const x = SPAN * i / 32; pts.push({ x, y: r.at(x).dy * IN * VIS }); }
      beamSolid.update(pts); if (beamHole) { const ext = pts.map((p, i) => ({ x: i === 0 ? -0.01 : i === 32 ? SPAN + 0.01 : p.x, y: p.y })); beamHole.update(ext); }
      const mid = pts[16].y; handle.position.set(SPAN / 2, mid + half + 0.5, 0);
      S.P = P; S.k = k;
      pullLabel.set(`$P$ = ${sig(P)} kip  for  $δ$ = ${fmt(S.pull)} in\n${S.axis === 'weak' ? 'weak' : 'strong'} axis, $k$ = ${sig(k)} kip/in · ${props.Ix / props.Iy > 1.005 ? `strong axis is ${sig(props.Ix / props.Iy)}× stiffer` : 'the same about both axes'}`).at(beamG, SPAN / 2 + 0.6, mid + half + 0.55, 0);
    }
    const dragPlane = new THREE.Plane();
    ctx.target({
      object: handle, priority: 5, nearRadius: 0.07, cursor: 'grab', grab: () => handle.getWorldPosition(new THREE.Vector3()),
      hover(on) { handle.scale.setScalar(on ? 1.2 : 1); },
      down(p) { pulled = true; const n = new THREE.Vector3(0, 0, 1).transformDirection(beamG.matrixWorld); dragPlane.setFromNormalAndCoplanarPoint(n, handle.getWorldPosition(new THREE.Vector3())); S.grabY = null; return true; },
      move(p) { const at = p.onPlane(dragPlane); if (!at) return; const y = beamG.worldToLocal(at.clone()).y; S.grabY ??= y + S.pull * IN * VIS; S.pull = THREE.MathUtils.clamp(Math.round((S.grabY - y) / (IN * VIS) * 40) / 40, 0, 1.5); p.dragPoint = at; S.dirty = true; },
      up(p) { p.dragPoint = null; },
    });

    function drawCard() {
      const p = props, u = (v, e) => `${sig(v)} in${e}`;
      card.set([shape.name, `$A$ = ${u(p.A, '²')}\t$J$ = ${u(p.J, '⁴')}`, `$I_x$ = ${u(p.Ix, '⁴')}\t$I_y$ = ${u(p.Iy, '⁴')}`, `$S_x$ = ${u(p.Sx, '³')}\t$S_y$ = ${u(p.Sy, '³')}`, `$Z_x$ = ${u(p.Zx, '³')}\t$Z_y$ = ${u(p.Zy, '³')}`, `$r_x$ = ${u(p.rx, '')}\t$r_y$ = ${u(p.ry, '')}`].join('\n')).at(bench, 2.5, 0.1, 0);
      nameTag.visible = false;
    }
    pieces[S.pick].material = steelHot; buildPiece();
    Object.assign(api, {
      controls(panel) {
        panel.text(() => `${shape.name}   $I_x$ = ${sig(props.Ix)} in⁴   $I_y$ = ${sig(props.Iy)} in⁴`, { size: 24, h: 36 });
        panel.slider('Slice', () => S.cut, v => { S.cut = v; setCut(); }, { min: 0, max: 1, step: 0.01, format: v => `${Math.round(v * 100)} %` }).tip('Cuts the large piece. The orange face is the cross-section; the part in front of the cut turns clear.');
        panel.toggle('Centroid, axes, shear center', () => S.marks, v => { S.marks = v; setCut(); }).tip('Marks on the cut: the centroid, the x and y axes, the principal axes (angles) and the shear center (channels, angles, tees).');
        panel.buttons([{ label: 'Turn the piece back', onClick: () => { S.quat = null; S.scale = 1; buildPiece(); } }]).tip('Puts the large piece back to its starting position and size.');
        panel.text(() => 'Bend the 12 ft beam about its', { size: 22, color: C.muted, h: 30 });
        panel.tabs([{ value: 'strong', label: 'Strong axis' }, { value: 'weak', label: 'Weak axis' }], () => S.axis, v => { S.axis = v; buildBeam(); }, { h: 54 }).tip(h => (h?.i ? 'Weak axis: the beam lies on its side. The same pull needs far less force.' : 'Strong axis: the beam stands upright, as it is normally used.'));
        panel.text(() => `$P$ = ${sig(S.P ?? 0)} kip for $δ$ = ${fmt(S.pull)} in`, { size: 24, h: 36 });
      },
      update() { if (S.dirty) { S.dirty = false; drawBeam(); drawCard(); ctx.changed(); } },
      demo() { S.quat = null; S.scale = 1; S.cut = 0.4; S.marks = true; S.pull = 0.6; S.axis = 'strong'; select(SHAPES.findIndex(s => s.name === 'W18×50')); },
      select, set(o) { Object.assign(S, o); buildPiece(); S.dirty = true; },
    });
    return api;
  },
};
