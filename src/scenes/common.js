// Pieces shared by the beam and frame scenes: a member with its live deflected shape and diagram ribbons,
// a load you can grab and slide, support symbols and reaction arrows.
import * as THREE from 'three';
import { C, fmt } from '../kit/theme.js';
import { SweptSolid, Strip, Band, Arrow, supportSymbol, fixedAt, knob, iProfile, arcPoints, flat } from '../kit/parts.js';

export const W_PROFILE = iProfile(1.5, 0.62, 0.13, 0.085);      // drawn size of the beams, ft (a little heavier than life so it reads from a distance)
export const COL_PROFILE = iProfile(0.85, 0.83, 0.12, 0.085);
const N_SOLID = 49, N_MAX = 260;

/**
 * One straight member from a to b ({x, y}, ft): the solid that bends, the line of its original axis, and up to two
 * ribbons (shear and moment) drawn on base lines set off from the member so that nothing overlaps it.
 * lanes = { V: { offset, scale, side }, M: { offset, scale, side } }: the base line sits offset ft from the axis on
 * the side given by side (+1 = toward n, -1 = away from n) and values are drawn toward +n.
 */
export class MemberView {
  constructor(root, { a, b, profile = W_PROFILE, lanes = {}, color = C.member }) {
    const L = Math.hypot(b.x - a.x, b.y - a.y), t = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    Object.assign(this, { a, b, L, t, n: { x: -t.y, y: t.x }, lanes, group: new THREE.Group(), ribbons: {} });
    root.add(this.group);
    this.solid = new SweptSolid(profile, N_SOLID, color, { metalness: 0.35, roughness: 0.45 });
    this.axis = new Strip(2, C.ghost, 0.05, { transparent: true, opacity: 0.7 }); this.axis.update([a, b]);
    this.ghostLine = new Strip(N_SOLID, C.ghost, 0.07, { transparent: true, opacity: 0.75 }); this.ghostLine.visible = false;
    this.group.add(this.solid, this.axis, this.ghostLine);
    for (const key of Object.keys(lanes)) {
      const color = key === 'V' ? C.shear : C.moment, lane = lanes[key], o = lane.offset * lane.side;
      const base = [{ x: a.x + this.n.x * o, y: a.y + this.n.y * o }, { x: b.x + this.n.x * o, y: b.y + this.n.y * o }];
      // A diagram has to read against any background (a bright wall, a dark desk, the virtual lab): a strong fill, a thick line
      // in the same color with a white edge behind it, and a dark base line.
      const z = lane.z ?? 0, halo = new Strip(N_MAX, 0xffffff, 0.36, { z: z - 0.03, transparent: true, opacity: 0.92, depthWrite: false }); halo.renderOrder = 1;
      const r = { band: new Band(N_MAX, color, 0.6, z), curve: new Strip(N_MAX, color, 0.17, { z }), halo, base: new Strip(2, 0x39414d, 0.07, { z }), ghost: new Strip(N_MAX, C.ghost, 0.06, { transparent: true, opacity: 0.75, z: lane.z ?? 0 }), pts: base, lane };
      r.base.update(base); r.ghost.visible = false;
      this.ribbons[key] = r; this.group.add(r.halo, r.band, r.curve, r.base, r.ghost);
    }
    this.point = s => ({ x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s });
  }
  /** s values to sample: both sides of every break, n points in between. */
  static grid(breaks) {
    const out = [], per = Math.max(6, Math.floor((N_MAX - 2) / Math.max(1, breaks.length - 1)) - 1);
    for (let i = 0; i + 1 < breaks.length; i++) for (let k = 0; k <= per; k++) out.push({ s: breaks[i] + (breaks[i + 1] - breaks[i]) * k / per, side: k === per ? -1 : 1 });
    return out;
  }
  /** sample(s, side) -> { dx, dy (in), V, M }. exaggeration multiplies the displacement. */
  draw(sample, breaks, { exaggeration = 1, show = {} } = {}) {
    const k = exaggeration / 12, pts = [];
    for (let i = 0; i < N_SOLID; i++) { const s = i / (N_SOLID - 1), p = this.point(s), q = show.deflected === false ? { dx: 0, dy: 0 } : sample(s, 1); pts.push({ x: p.x + q.dx * k, y: p.y + q.dy * k }); }
    this.solid.update(pts); this.axis.visible = show.deflected !== false && exaggeration > 0;
    this.curve(sample, breaks, show, false);
    return pts;
  }
  curve(sample, breaks, show, ghost) {
    const grid = MemberView.grid(breaks), vals = grid.map(g => sample(g.s, g.side));
    for (const key of Object.keys(this.ribbons)) {
      const r = this.ribbons[key], on = show[key === 'V' ? 'shear' : 'moment'] !== false;
      if (ghost) { r.ghost.visible = on; if (!on) continue; } else { r.band.visible = r.curve.visible = r.halo.visible = r.base.visible = on; if (!on) continue; }
      const o = r.lane.offset * r.lane.side, base = [], top = [];
      grid.forEach((g, i) => { const p = this.point(g.s), bx = p.x + this.n.x * o, by = p.y + this.n.y * o, v = vals[i][key] * r.lane.scale; base.push({ x: bx, y: by }); top.push({ x: bx + this.n.x * v, y: by + this.n.y * v }); });
      if (ghost) r.ghost.update(top); else { r.band.update(base, top); r.curve.update(top); r.halo.update(top); }
    }
  }
  /** Draw another result faintly, for comparison. Pass null to hide it. */
  ghost(sample, breaks, { exaggeration = 1, show = {} } = {}) {
    const on = !!sample; this.ghostLine.visible = on && show.deflected !== false;
    for (const key of Object.keys(this.ribbons)) this.ribbons[key].ghost.visible = false;
    if (!on) return;
    const k = exaggeration / 12, pts = [];
    for (let i = 0; i < N_SOLID; i++) { const s = i / (N_SOLID - 1), p = this.point(s), q = sample(s, 1); pts.push({ x: p.x + q.dx * k, y: p.y + q.dy * k }); }
    this.ghostLine.update(pts); this.curve(sample, breaks, show, true);
  }
  /** Model-space point of a ribbon value at s. */
  ribbonPoint(key, s, value) { const r = this.ribbons[key], o = r.lane.offset * r.lane.side + value * r.lane.scale, p = this.point(s); return { x: p.x + this.n.x * o, y: p.y + this.n.y * o }; }
}

/**
 * A point load that can be grabbed and slid along a path of members.
 * path: [{ a, b, n }] in model coordinates (ft); the arrow pushes against n (down, for a beam).
 * onMove(index, s), onAmount(deltaSteps, ratio).
 */
export class LoadHandle {
  constructor(ctx, { path, onMove, onAmount, length = 3.4, color = C.load, label = true, unit = 'kip', name = 'P', hint = 'grab and slide' }) {
    Object.assign(this, { ctx, path, length, name, unit, hint, index: 0, s: 0.5, used: false });
    this.arrow = new Arrow(color, 0.13); this.knob = knob(0.42, color);
    this.group = new THREE.Group(); this.group.add(this.arrow, this.knob); ctx.root.add(this.group);
    this.label = label ? ctx.label({ accent: color }) : null;
    const world = () => this.path.flatMap((m, i) => (i === 0 ? [m.a, m.b] : [m.b])).map(p => ctx.root.localToWorld(new THREE.Vector3(p.x, p.y, 0)));
    const self = this;
    // Until it has been grabbed once, the ring around the handle pulses to show that it can be.
    ctx.onFrame(t => { self.knob.userData.ring.scale.setScalar(self.used || ctx.state.demo ? 1 : 1 + 0.16 * (0.5 + 0.5 * Math.sin(t * 4.5))); });
    this.target = ctx.target({
      object: this.knob, priority: 5, nearRadius: 0.07, name: 'handle', cursor: 'grab', grab: () => self.knob.getWorldPosition(new THREE.Vector3()),
      hover(on) { self.knob.scale.setScalar(on ? 1.18 : 1); },
      down() { self.held = true; self.used = true; self.knob.scale.setScalar(1.25); },
      move(p) {
        // The handle floats above the member; aim at the member itself by dropping the ray onto the member's path.
        const pts = world(), hit = p.closestOnPath(pts); p.dragPoint = hit.point;
        onMove(hit.index, hit.s);
      },
      up(p) { self.held = false; p.dragPoint = null; self.knob.scale.setScalar(1); },
      axis(x, y, dt) { self.acc = (self.acc ?? 0) + y * dt * 9; const steps = Math.trunc(self.acc); if (steps) { self.acc -= steps; onAmount?.(steps, 1); } },
      stretch(ratio) { onAmount?.(0, ratio); },
    });
  }
  set(index, s, amount, text) {
    this.index = index; this.s = s;
    const m = this.path[index], x = m.a.x + (m.b.x - m.a.x) * s, y = m.a.y + (m.b.y - m.a.y) * s, sign = amount < 0 ? -1 : 1;
    const half = (m.half ?? 0.75) + 0.05, tx = x + m.n.x * (half + this.length), ty = y + m.n.y * (half + this.length), hx = x + m.n.x * half, hy = y + m.n.y * half;
    if (sign > 0) this.arrow.set(tx, ty, hx, hy); else this.arrow.set(hx, hy, tx, ty);
    this.knob.position.set(tx + m.n.x * 0.3, ty + m.n.y * 0.3, 0);
    this.label?.set((text ?? `$${this.name}$ = ${fmt(Math.abs(amount))} ${this.unit}`) + (this.used || this.ctx.state.demo || !this.hint ? '' : '\n' + this.hint)).at(this.ctx.root, this.knob.position.x, this.knob.position.y, 0, m.n.x * 0.2 + (m.n.x > 0.5 ? 0.6 : m.n.x < -0.5 ? -0.6 : 0), 1.25 * (m.n.y >= -0.5 ? 1 : -1) * (Math.abs(m.n.x) > 0.5 ? 0 : 1));
    if (this.label && Math.abs(m.n.x) > 0.5) this.label.anchorSide = m.n.x > 0 ? 'left' : 'right'; else if (this.label) this.label.anchorSide = 'center';
  }
}

/** Support symbols for a list of { x, y, type, angle? } with reaction arrows and value cards. */
/** How far below a beam's axis the surface is that its pin and roller symbols stand on. */
export const seatHeight = (size = 1.25, drop = 0.75) => drop + size * 1.48;

export class Supports {
  /**
   * seat: the structure stands on a surface this far below its support nodes (the table, or the floor). The reactions
   * are then drawn in front of the supports, standing on that surface, with their values in front of them.
   */
  constructor(ctx, list, { size = 1.25, depth = 1.0, short = false, seat = null } = {}) {
    this.ctx = ctx; this.short = short; this.seat = seat; this.items = list.map(s => {
      const g = supportSymbol(s.type, size, depth); if (s.type === 'fixed') fixedAt(g, s.angle ?? 0);
      // A wall at the end of a beam goes down to the surface the beam's other supports stand on.
      if (s.type === 'fixed' && seat != null && Math.abs(Math.sin(s.angle ?? 0)) < 0.5) { const wall = g.children[0], top = size * 1.1, flip = Math.cos(s.angle ?? 0) < 0 ? -1 : 1; wall.geometry = new THREE.BoxGeometry(size * 0.5, top + seat, depth * 1.5); wall.position.y = flip * (top - seat) / 2; }
      g.position.set(s.x, s.y - (s.type === 'fixed' ? 0 : (s.drop ?? 0.75)), 0); ctx.root.add(g);
      const it = { ...s, g, size, ry: new Arrow(C.reaction, 0.11), rx: new Arrow(C.reaction, 0.11), arc: new Strip(26, C.reaction, 0.13), arcHead: new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.62, 14), flat(C.reaction)), label: ctx.label({ accent: C.reaction }) };
      ctx.root.add(it.ry, it.rx, it.arc, it.arcHead);
      return it;
    });
  }
  /** reactions: [{ Rx, Ry, M }] in the same order. */
  /** lifted: write the values beside the base, above the ground (for life-size, where the floor hides what is below). */
  update(reactions, show = true, lifted = false) {
    for (const it of this.items) for (const q of [it.ry, it.rx]) q.position.z = 0;
    if (this.seat != null && !lifted) return this.front(reactions, show);
    this.items.forEach((it, i) => {
      const r = reactions?.[i], on = show && !!r; it.ry.visible = it.rx.visible = it.arc.visible = it.arcHead.visible = false; it.label.visible = on;
      if (!on) return;
      const below = it.below ?? (it.type === 'fixed' ? 1.5 : it.size + (it.drop ?? 0.75) + (it.type === 'roller' ? 0.75 : 0.35)), len = 2.3, y0 = it.y - below, lines = [];
      if (Math.abs(r.Ry) > 5e-4) { if (r.Ry > 0) it.ry.set(it.x, y0 - len, it.x, y0); else it.ry.set(it.x, y0, it.x, y0 - len); lines.push(this.short ? `${fmt(r.Ry)} kip` : `$R_y$ = ${fmt(r.Ry)} kip`); }
      if (Math.abs(r.Rx) > 5e-4) { const ya = it.y - (it.type === 'fixed' ? 0.75 : below - 0.1), side = it.side ?? -1, x0 = it.x + side * 1.3; if (r.Rx * side < 0) it.rx.set(x0 + side * len, ya, x0, ya); else it.rx.set(x0, ya, x0 + side * len, ya); lines.push(`$R_x$ = ${fmt(r.Rx)} kip`); }
      if (it.type === 'fixed' && Math.abs(r.M) > 5e-4) {
        const ccw = r.M > 0, cx = it.x + (it.arcAt?.x ?? 0), cy = it.y + (it.arcAt?.y ?? 0), R = 1.5, a0 = (it.arcAngle ?? Math.PI * 0.6), a1 = a0 + Math.PI * 1.15, pts = arcPoints(cx, cy, R, a0, a1, 25);
        it.arc.update(pts); it.arc.visible = it.arcHead.visible = true;
        const e = ccw ? pts[pts.length - 1] : pts[0], ang = ccw ? a1 : a0; it.arcHead.position.set(e.x, e.y, 0); it.arcHead.rotation.z = ang + (ccw ? 0 : Math.PI);
        lines.push(`$M$ = ${fmt(r.M)} kip·ft`);
      }
      if (lifted) { it.ry.visible = it.rx.visible = false; it.label.anchorSide = (it.side ?? -1) < 0 ? 'right' : 'left'; it.label.set(lines.join('\n') || '$R$ = 0').at(this.ctx.root, it.x + (it.side ?? -1) * 2.6, it.y + 2.0, 0); return; }
      it.label.anchorSide = 'center';
      it.label.set(lines.join('\n') || '$R$ = 0').at(this.ctx.root, it.x + (it.labelAt?.x ?? 0), y0 - len + (it.labelAt?.y ?? 0), 0, 0, -(0.75 + 0.42 * (lines.length - 1)));
    });
  }
  /** Reactions for a structure that stands on a surface: arrows in front of each support, values in front of the arrows. */
  front(reactions, show) {
    const zf = 1.3, len = 2.1;
    this.items.forEach((it, i) => {
      const r = reactions?.[i], on = show && !!r; it.ry.visible = it.rx.visible = it.arc.visible = it.arcHead.visible = false; it.label.visible = on;
      if (!on) return;
      const yg = it.y - this.seat, lines = [];
      if (Math.abs(r.Ry) > 5e-4) { it.ry.position.z = zf; if (r.Ry > 0) it.ry.set(it.x, yg + 0.05, it.x, yg + len); else it.ry.set(it.x, yg + len, it.x, yg + 0.05); lines.push(this.short ? `${fmt(r.Ry)} kip` : `$R_y$ = ${fmt(r.Ry)} kip`); }
      if (Math.abs(r.Rx) > 5e-4) { const side = it.side ?? -1, x0 = it.x + side * 0.9, ya = yg + 0.35; it.rx.position.z = zf; if (r.Rx * side < 0) it.rx.set(x0 + side * len, ya, x0, ya); else it.rx.set(x0, ya, x0 + side * len, ya); lines.push(`$R_x$ = ${fmt(r.Rx)} kip`); }
      if (it.type === 'fixed' && Math.abs(r.M) > 5e-4) {
        const ccw = r.M > 0, cx = it.x + (it.arcAt?.x ?? 0), cy = it.y + (it.arcAt?.y ?? 0), R = 1.5, a0 = (it.arcAngle ?? Math.PI * 0.6), a1 = a0 + Math.PI * 1.15, pts = arcPoints(cx, cy, R, a0, a1, 25);
        it.arc.update(pts); it.arc.visible = it.arcHead.visible = true;
        const e = ccw ? pts[pts.length - 1] : pts[0], ang = ccw ? a1 : a0; it.arcHead.position.set(e.x, e.y, 0); it.arcHead.rotation.z = ang + (ccw ? 0 : Math.PI);
        lines.push(`$M$ = ${fmt(r.M)} kip·ft`);
      }
      it.label.anchorSide = 'center';
      // The card stands on the surface in front of the arrow (its lower edge at the surface, so the table never hides part of it).
      it.label.set(lines.join('\n') || '$R$ = 0').at(this.ctx.root, it.x + (it.labelAt?.x ?? 0), yg + 0.05, zf + 1.3, 0, 0.55);
    });
  }
  dispose() { for (const it of this.items) { it.g.removeFromParent(); it.ry.removeFromParent(); it.rx.removeFromParent(); it.arc.removeFromParent(); it.arcHead.removeFromParent(); it.label.dispose(); } }
}

/** The largest multiplier at which a beam's drawn deflection still clears the surface it stands on (room, in ft, for dy in inches). */
export const clearEx = (wanted, dyInches, room) => (Math.abs(dyInches) > 1e-9 ? Math.min(wanted, 12 * room / Math.abs(dyInches)) : wanted);

/** A uniform load drawn as a row of small arrows under a line. set(w) scales its height. */
export class UdlArrows extends THREE.Group {
  constructor(x0, x1, y, color = C.load, n = 17) {
    super();
    const m = new THREE.MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.85 });
    this.shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6).translate(0, 0.5, 0), m, n);
    this.heads = new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.34, 10).translate(0, 0.17, 0).rotateX(Math.PI), m, n);
    this.top = new Strip(2, color, 0.07, { transparent: true, opacity: 0.85 });
    Object.assign(this, { x0, x1, y0: y, n }); this.add(this.shafts, this.heads, this.top); this.shafts.frustumCulled = this.heads.frustumCulled = false;
  }
  set(height) {
    this.visible = height > 0.02; if (!this.visible) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < this.n; i++) {
      const x = this.x0 + (this.x1 - this.x0) * i / (this.n - 1);
      o.position.set(x, this.y0 + 0.3, 0); o.scale.set(1, Math.max(0.01, height - 0.3), 1); o.updateMatrix(); this.shafts.setMatrixAt(i, o.matrix);
      o.position.set(x, this.y0 + 0.34, 0); o.scale.set(1, 1, 1); o.updateMatrix(); this.heads.setMatrixAt(i, o.matrix);
    }
    this.shafts.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    this.top.update([{ x: this.x0, y: this.y0 + height }, { x: this.x1, y: this.y0 + height }]); this.height = height;
  }
}
