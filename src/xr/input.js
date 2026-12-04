// One input model for mouse, Touch controllers and tracked hands.
//
// Every device becomes a "pointer": a ray (far interaction) and, for hands and controllers, a near point (the pinch
// point or the controller itself). Things that can be used register a target:
//   { object,                       what the ray is tested against (children included)
//     grab?: () => Vector3,         world point for near grabbing, with nearRadius (m)
//     hover?(on, pointer), down?(pointer, hit), move?(pointer), up?(pointer),
//     axis?(x, y, dt, pointer),     thumbstick or mouse wheel while hovered or held
//     stretch?(ratio, pointer) }    second hand pinching while this one holds the target
import * as THREE from 'three';
import { C } from '../kit/theme.js';

const PINCH_ON = 0.018, PINCH_OFF = 0.032;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), m4 = new THREE.Matrix4();

export class Pointer {
  constructor(id, kind) { Object.assign(this, { id, kind, ray: new THREE.Ray(), near: null, nearPoint: new THREE.Vector3(), isDown: false, squeeze: false, target: null, hover: null, hit: null, mode: 'far', active: false, axes: [0, 0], anchor: new THREE.Vector3(), tip: null, quat: new THREE.Quaternion() }); }
  /** Closest point on a world-space segment list to this pointer: returns { index, s, point, distance }. */
  closestOnPath(points) {
    let best = { distance: Infinity };
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1];
      let s, d;
      if (this.mode === 'near') { v1.subVectors(b, a); s = THREE.MathUtils.clamp(v2.subVectors(this.nearPoint, a).dot(v1) / v1.lengthSq(), 0, 1); d = v2.copy(a).addScaledVector(v1, s).distanceTo(this.nearPoint); }
      else { const onRay = new THREE.Vector3(), onSeg = new THREE.Vector3(); d = Math.sqrt(Math.max(0, this.ray.distanceSqToSegment(a, b, onRay, onSeg))); s = onSeg.distanceTo(a) / (a.distanceTo(b) || 1); }
      if (d < best.distance) best = { index: i, s, distance: d, point: new THREE.Vector3().lerpVectors(a, b, s) };
    }
    return best;
  }
  /** Where this pointer meets a world-space plane (far), or the near point projected onto it. */
  onPlane(plane, out = new THREE.Vector3()) {
    if (this.mode === 'near') return plane.projectPoint(this.nearPoint, out);
    return this.ray.intersectPlane(plane, out) ?? null;
  }
  /** The point used to measure hand-to-hand distance. */
  get grip() { return this.near ? this.nearPoint : this.ray.origin; }
}

export class Input {
  constructor(renderer, camera, scene) {
    Object.assign(this, { renderer, camera, scene, targets: new Set(), pokes: new Set(), pointers: [], raycaster: new THREE.Raycaster(), onEmpty: null, onStickFree: null, onButton: null, last: performance.now() });
    this.mouse = new Pointer('mouse', 'mouse'); this.mouse.active = true; this.pointers.push(this.mouse);
    this.mouseNdc = new THREE.Vector2(9, 9); this.cursorStyle = '';
    const dom = renderer.domElement;
    dom.addEventListener('pointermove', e => { const r = dom.getBoundingClientRect(); this.mouseNdc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); });
    dom.addEventListener('pointerdown', e => { if (e.button !== 0) return; const r = dom.getBoundingClientRect(); this.mouseNdc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); this.raycaster.setFromCamera(this.mouseNdc, this.camera); this.mouse.ray.copy(this.raycaster.ray); this.mouse.isDown = true; this.mouse.wasDown = false; this.step(this.mouse, true); if (this.mouse.target) { e.stopImmediatePropagation(); dom.setPointerCapture?.(e.pointerId); } }, true);
    addEventListener('pointerup', () => { this.mouse.isDown = false; });
    dom.addEventListener('wheel', e => { const t = this.mouse.target ?? this.mouse.hover; if (t?.axis) { t.axis(0, -Math.sign(e.deltaY), 0.06, this.mouse); e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
    // XR: two input slots. three.js keeps the spaces up to date; the events carry the input source.
    this.xr = [0, 1].map(i => {
      const ctrl = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i), p = new Pointer('xr' + i, 'controller');
      const slot = { ctrl, grip, hand, p, source: null, pinching: false, buttons: [] };
      ctrl.addEventListener('connected', e => { slot.source = e.data; p.kind = e.data.hand ? 'hand' : 'controller'; });
      ctrl.addEventListener('disconnected', () => { slot.source = null; p.active = false; p.isDown = false; });
      ctrl.addEventListener('selectstart', () => { if (!slot.source?.hand) p.isDown = true; }); ctrl.addEventListener('selectend', () => { if (!slot.source?.hand) p.isDown = false; });
      ctrl.addEventListener('squeezestart', () => { p.squeeze = true; }); ctrl.addEventListener('squeezeend', () => { p.squeeze = false; });
      // What the pointer looks like: a thin ray, a dot where it lands, and a simple controller body for VR.
      const rayMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 1, 6).translate(0, 0.5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0x2563eb, toneMapped: false }));
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.09, 6, 12).rotateX(Math.PI / 2.6), new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.6 }));
      const joints = new THREE.InstancedMesh(new THREE.SphereGeometry(0.008, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe9edf3, roughness: 0.5 }), 25);
      joints.frustumCulled = false; joints.visible = false; dot.visible = false; rayMesh.visible = false; body.visible = false; rayMesh.renderOrder = 30; dot.renderOrder = 31;
      ctrl.add(rayMesh); grip.add(body); scene.add(ctrl, grip, hand, dot, joints);
      Object.assign(slot, { rayMesh, dot, body, joints });
      // A short buzz in the controller when something is touched or pressed (hands have nothing to buzz).
      p.pulse = (strength, ms) => { try { slot.source?.gamepad?.hapticActuators?.[0]?.pulse?.(strength, ms); } catch { /* no haptics */ } };
      this.pointers.push(p);
      return slot;
    });
    this.showBodies = false;     // set true in VR, where the real hands and controllers cannot be seen
  }
  add(t) { this.targets.add(t); return t; }
  remove(t) { this.targets.delete(t); for (const p of this.pointers) { if (p.target === t) p.target = null; if (p.hover === t) p.hover = null; } }
  clear(group) { for (const t of [...this.targets]) if (t.group === group) this.remove(t); }

  update() {
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    const presenting = this.renderer.xr.isPresenting;
    this.mouse.active = !presenting;
    if (!presenting) { this.raycaster.setFromCamera(this.mouseNdc, this.camera); this.mouse.ray.copy(this.raycaster.ray); }
    for (const s of this.xr) this.readSlot(s, presenting);
    for (const p of this.pointers) if (p.active) this.step(p, false, dt); else if (p.target) { p.target.up?.(p); p.target = null; }
    this.twoHands();
    for (const s of this.xr) this.drawSlot(s, presenting);
    if (!presenting) { const c = this.mouse.target ? 'grabbing' : this.mouse.hover ? (this.mouse.hover.cursor ?? 'pointer') : ''; if (c !== this.cursorStyle) this.renderer.domElement.style.cursor = this.cursorStyle = c; }
    this.poke();
  }
  readSlot(s, presenting) {
    const p = s.p, src = s.source;
    p.active = presenting && !!src && s.ctrl.visible;
    if (!p.active) { p.near = null; return; }
    s.ctrl.getWorldPosition(p.ray.origin); p.ray.direction.set(0, 0, -1).transformDirection(s.ctrl.matrixWorld);
    (src.hand && s.hand.joints?.wrist ? s.hand.joints.wrist : s.ctrl).getWorldQuaternion(p.quat);
    p.tip = null;
    if (src.hand && s.hand.joints?.['index-finger-tip']) {
      const it = s.hand.joints['index-finger-tip'], tt = s.hand.joints['thumb-tip'];
      it.getWorldPosition(v1); tt.getWorldPosition(v2);
      const d = v1.distanceTo(v2); s.pinching = s.pinching ? d < PINCH_OFF : d < PINCH_ON;
      p.near = p.nearPoint.addVectors(v1, v2).multiplyScalar(0.5); p.tip = (p.tipPoint ??= new THREE.Vector3()).copy(v1);
      p.isDown = s.pinching;   // hands: the measured pinch decides, the same on every browser
    } else { s.grip.getWorldPosition(p.nearPoint); p.near = p.nearPoint; }
    const gp = src.gamepad;
    p.axes[0] = gp?.axes?.[2] ?? 0; p.axes[1] = gp?.axes?.[3] ?? 0;
    if (gp) gp.buttons.forEach((b, i) => { if (b.pressed && !s.buttons[i]) this.onButton?.(i, p, src.handedness); s.buttons[i] = b.pressed; });
  }
  hitTest(p) {
    // Near first: a target whose grab point is within reach of the pinch point or controller.
    if (p.near) { let best = null, bd = Infinity; for (const t of this.targets) { if (!t.grab || t.enabled === false) continue; const d = t.grab().distanceTo(p.nearPoint); if (d < (t.nearRadius ?? 0.05) && d < bd) { bd = d; best = t; } } if (best) return { target: best, mode: 'near', point: best.grab().clone(), distance: bd }; }
    this.raycaster.ray.copy(p.ray); this.raycaster.near = 0; this.raycaster.far = 30;
    let best = null;
    for (const t of this.targets) {
      if (t.enabled === false || !t.object.visible || !t.object.parent) continue;
      const hits = this.raycaster.intersectObject(t.object, true);
      if (hits.length && (!best || hits[0].distance - (t.priority ?? 0) * 0.02 < best.distance - (best.target.priority ?? 0) * 0.02)) best = { target: t, mode: 'far', point: hits[0].point, distance: hits[0].distance, uv: hits[0].uv, hit: hits[0] };
    }
    return best;
  }
  step(p, pressOnly, dt = 0.016) {
    if (p.target) {
      if (!p.isDown && !p.squeezeHold) { p.target.up?.(p); p.target = null; }
      else p.target.move?.(p);
    }
    if (!p.target) {
      const h = this.hitTest(p), t = h?.target ?? null;
      if (t !== p.hover) { p.hover?.hover?.(false, p); p.hover = t; t?.hover?.(true, p); if (t) p.pulse?.(0.12, 12); }
      p.hit = h; if (h) p.mode = h.mode;
      t?.track?.(p, h);
      const press = p.isDown && !p.wasDown;
      if (press && t) { if (t.down?.(p, h) !== false) { p.target = t; p.pulse?.(0.5, 25); this.onUse?.(t, p); } }
      else if (press && !t) p.empty = true;
      if (!p.isDown) p.empty = false;
    }
    if (!pressOnly) {
      p.wasDown = p.isDown;
      const [ax, ay] = p.axes;
      if (Math.abs(ax) > 0.25 || Math.abs(ay) > 0.25) { const t = p.target ?? p.hover; if (t?.axis) t.axis(ax, -ay, dt, p); else this.onStickFree?.(ax, -ay, dt, p); }
    } else p.wasDown = true;
  }
  /**
   * Two hands (or two controllers) at once: stretch a held load, or turn and resize the model by holding empty space.
   * Hands that are putting on or adjusting the headset also look like a double pinch, and hands that have just come
   * into view can report the same point twice. So the free gesture only counts when both hands are apart, away
   * from the head, and have been held for a moment; and no single frame may turn or resize by much.
   */
  twoHands() {
    const [a, b] = this.xr.map(s => s.p), now = performance.now();
    if (!a.active || !b.active || now < (this.quietUntil ?? 0)) { this.pair = null; return; }
    const holder = a.target?.stretch ? a : b.target?.stretch ? b : null, other = holder === a ? b : a;
    const d = a.grip.distanceTo(b.grip), sound = Number.isFinite(d) && d > 0.06 && d < 1.8;
    if (!sound) { this.pair = null; return; }
    if (holder && other.isDown && !other.target) {
      if (!this.pair || this.pair.kind !== 'stretch') this.pair = { kind: 'stretch', d0: d, last: 1 };
      const r = d / this.pair.d0; holder.target.stretch(Math.min(1.15, Math.max(0.87, r / this.pair.last)), holder); this.pair.last = r;
    } else if (a.empty && b.empty && a.isDown && b.isDown) {
      const clear = !this.head || (a.grip.distanceTo(this.head) > 0.3 && b.grip.distanceTo(this.head) > 0.3);
      if (!clear) { this.pair = null; return; }
      const ang = Math.atan2(b.grip.z - a.grip.z, b.grip.x - a.grip.x);
      if (!this.pair || this.pair.kind !== 'free') { this.pair = { kind: 'free', d, ang, since: now }; return; }
      if (now - this.pair.since > 300) {
        let turn = ang - this.pair.ang; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        this.onEmpty?.(Math.min(1.08, Math.max(0.92, d / this.pair.d)), Math.min(0.12, Math.max(-0.12, turn)));
      }
      this.pair.d = d; this.pair.ang = ang;
    } else this.pair = null;
  }
  /** Let go of everything: used when the headset is taken off or the session is interrupted. */
  releaseAll() {
    for (const s of this.xr) { const p = s.p; if (p.target) { try { p.target.up?.(p); } catch { /* target gone */ } p.target = null; } p.hover?.hover?.(false, p); p.hover = null; p.isDown = false; p.empty = false; p.wasDown = false; s.pinching = false; }
    this.pair = null;
  }
  drawSlot(s, presenting) {
    const p = s.p, on = presenting && p.active;
    s.rayMesh.visible = on && p.mode !== 'near' || (on && !p.hit);
    const far = p.hit && p.hit.mode === 'far' ? p.hit.distance : p.kind === 'hand' ? 0.35 : 0.8;
    s.rayMesh.scale.set(1, 1, p.target && p.mode === 'far' ? p.ray.origin.distanceTo(p.dragPoint ?? p.hit?.point ?? p.ray.origin) || far : far);
    s.rayMesh.material.opacity = p.hit || p.target ? 0.7 : 0.25;
    const showDot = on && (p.hit || p.target) && p.mode === 'far';
    s.dot.visible = !!showDot;
    if (showDot) { const pt = p.dragPoint ?? p.hit.point; s.dot.position.copy(pt); s.dot.scale.setScalar(Math.max(0.004, p.ray.origin.distanceTo(pt) * 0.008) * (p.isDown ? 0.75 : 1)); }
    s.body.visible = on && this.showBodies && p.kind === 'controller';
    s.joints.visible = on && this.showBodies && p.kind === 'hand';
    if (s.joints.visible) { let i = 0; for (const name in s.hand.joints) { const j = s.hand.joints[name]; if (i >= 25) break; j.updateWorldMatrix(true, false); m4.copy(j.matrixWorld); s.joints.setMatrixAt(i++, m4); } s.joints.count = i; s.joints.instanceMatrix.needsUpdate = true; }
  }
  /** Press panels by touching them with an index finger. */
  poke() {
    for (const s of this.xr) {
      const p = s.p; if (!p.active || !p.tip) { s.poked = null; continue; }
      for (const panel of this.pokes) {
        if (!panel.mesh.visible || !panel.mesh.parent) continue;
        const l = panel.mesh.worldToLocal(v1.copy(p.tip)), inside = Math.abs(l.x) < 0.5 && Math.abs(l.y) < 0.5, depth = l.z * panel.mesh.getWorldScale(v2).z;
        const key = panel.mesh.uuid;
        if (inside && depth < 0.006 && depth > -0.03 && s.poked !== key && s.front === key) { s.poked = key; panel.press(l.x + 0.5, l.y + 0.5, true); }
        else if (s.poked === key && (depth > 0.02 || !inside)) { s.poked = null; panel.release(); }
        if (inside && depth > 0.006 && depth < 0.12) s.front = key; else if (s.front === key && s.poked !== key && !inside) s.front = null;
      }
    }
  }
}
