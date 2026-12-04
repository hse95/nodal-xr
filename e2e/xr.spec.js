// The app inside an emulated Meta Quest 3 (Meta's IWER runtime): passthrough with a scanned room, Touch controllers,
// tracked hands and the virtual lab. These run in a desktop browser; they do not replace a check on a real headset.
import { test, expect } from '@playwright/test';
import { installHeadset, enterXR, frames } from './xr.js';

const state = page => page.evaluate(() => { const a = window.nodalxr; return { mode: a.state.mode, placing: !!a.state.placing, placedOn: a.placedOn, stage: a.stage.position.toArray(), anchor: a.placement.status, planes: a.placement.planes.map(p => p.label), ft: a.ft, zoom: a.state.zoom }; });
/** Stand back from the table and look down at it, as a student would. */
const stand = page => page.evaluate(() => { const d = window.xrDevice, h = -0.45 / 2; d.position.set(0.1, 1.45, 0.8); d.quaternion.set(Math.sin(h), 0, 0, Math.cos(h)); });
async function start(page, { room = 'office_small', kind = 'ar', query = '' } = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await installHeadset(page, { room }); await page.goto('/' + query); await page.waitForFunction(() => window.nodalxr?.ready);
  await stand(page);
  // Note what the app asks the headset for when it sets up its picture (the emulator itself draws at the size of the window).
  await page.evaluate(() => { window.layerAsked = null; window.XRWebGLLayer = new Proxy(window.XRWebGLLayer, { construct(T, args) { window.layerAsked = { ...(args[2] ?? {}) }; return new T(...args); } }); });
  await page.evaluate(() => { window.hiddenChecks = 0; window.hiddenSeen = 0; setInterval(() => { const a = window.nodalxr; if (a.state.mode === 'desktop') return; window.hiddenChecks++; if (!a.stage.visible || !a.panel.mesh.visible) window.hiddenSeen++; }, 4); });
  await enterXR(page, kind);
  // Helpers that live in the page: point a controller's ray at a world point, and bring a hand's pinch point to one.
  await page.evaluate(() => {
    const a = window.nodalxr, T = a.THREE, next = n => new Promise(res => { let i = 0; const s = a.renderer.xr.getSession(), f = () => (++i >= n ? res() : s.requestAnimationFrame(f)); s.requestAnimationFrame(f); });
    window.next = next;
    window.slotOf = (hand, isHand) => a.input.xr.find(s => s.source?.handedness === hand && !!s.source.hand === isHand && s.p.active);
    window.aim = async (hand, target) => {
      const c = window.xrDevice.controllers[hand], t = new T.Vector3(...target);
      for (let k = 0; k < 8; k++) { await next(2); const s = window.slotOf(hand, false), want = t.clone().sub(s.p.ray.origin).normalize(), dq = new T.Quaternion().setFromUnitVectors(s.p.ray.direction, want), q = new T.Quaternion(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w).premultiply(dq); c.quaternion.set(q.x, q.y, q.z, q.w); }
      await next(2);
    };
    window.reach = async (hand, target) => {
      const h = window.xrDevice.hands[hand], t = new T.Vector3(...target);
      for (let k = 0; k < 6; k++) { await next(2); const s = window.slotOf(hand, true), d = t.clone().sub(s.p.nearPoint); h.position.set(h.position.x + d.x, h.position.y + d.y, h.position.z + d.z); }
      await next(2);
    };
    window.knobWorld = () => { let k = null; a.model.traverse(o => { if (!k && o.userData.ring) k = o; }); return k.getWorldPosition(new T.Vector3()).toArray(); };
    window.beamWorld = x => a.model.children[0].localToWorld(new T.Vector3(x, 0, 0)).toArray();
  });
  return errors;
}

test('passthrough: the model is put on the scanned table and anchored there', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing, null, { timeout: 15000 }); await frames(page, 20);
  const s = await state(page);
  expect(s.mode).toBe('ar'); expect(s.planes).toContain('table'); expect(s.placedOn).toBe('table'); expect(s.anchor).toBe('anchored');
  expect(s.stage[1]).toBeGreaterThan(0.6); expect(s.stage[1]).toBeLessThan(0.9);          // the table top of this room is at 0.75 m
  // The lab is hidden and the background is clear, so the room shows through.
  expect(await page.evaluate(() => window.nodalxr.scene.background)).toBeNull();
  expect(errors).toEqual([]);
});

test('Touch controller: the ray and trigger drag the load; the thumbstick changes it and scales the model', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing); await frames(page, 10);
  await page.evaluate(async () => { const c = window.xrDevice.controllers.right; c.position.set(0.3, 1.2, 0.55); await window.aim('right', window.knobWorld()); });
  expect(await page.evaluate(() => window.slotOf('right', false).p.hover != null)).toBe(true);
  await page.evaluate(async () => { const c = window.xrDevice.controllers.right; c.updateButtonValue('trigger', 1); await window.next(4); await window.aim('right', window.beamWorld(18)); await window.next(3); });
  const mid = await page.evaluate(() => ({ held: !!window.slotOf('right', false).p.target, x: window.nodalxr.current.state.load.s * 24 }));
  expect(mid.held).toBe(true); expect(Math.abs(mid.x - 18)).toBeLessThan(0.5);
  // Thumbstick up while holding the load raises it.
  const P0 = await page.evaluate(() => window.nodalxr.current.state.load.P);
  await page.evaluate(async () => { const c = window.xrDevice.controllers.right; c.updateAxes('thumbstick', 0, -1); await window.next(40); c.updateAxes('thumbstick', 0, 0); await window.next(2); });
  expect(await page.evaluate(() => window.nodalxr.current.state.load.P)).toBeGreaterThan(P0);
  await page.evaluate(async () => { window.xrDevice.controllers.right.updateButtonValue('trigger', 0); await window.next(4); });
  expect(await page.evaluate(() => !!window.slotOf('right', false).p.target)).toBe(false);
  // The numbers on the labels are the hand calculation for where the load ended up.
  const r = await page.evaluate(() => { const st = window.nodalxr.current.state; return { x: st.load.s * 24, P: st.load.P, Ry: st.result.reactions[0].Ry, labels: window.nodalxr.labels().join(' | ') }; });
  expect(r.Ry).toBeCloseTo(r.P * (24 - r.x) / 24, 8);
  // Thumbstick with nothing held: the model grows.
  const z0 = (await state(page)).zoom;
  await page.evaluate(async () => { const c = window.xrDevice.controllers.right; await window.aim('right', [3, 3, -3]); c.updateAxes('thumbstick', 0, -1); await window.next(30); c.updateAxes('thumbstick', 0, 0); await window.next(2); });
  expect((await state(page)).zoom).toBeGreaterThan(z0);
  expect(errors).toEqual([]);
});

test('hands: pinching the handle and moving the hand slides the load', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing);
  await page.evaluate(async () => { window.xrDevice.primaryInputMode = 'hand'; await window.next(6); });
  expect(await page.evaluate(() => !!window.slotOf('right', true))).toBe(true);
  const before = await page.evaluate(() => window.nodalxr.current.state.load.s * 24);
  await page.evaluate(async () => {
    // Closing the fingers moves the pinch point a little: measure by how much, away from everything, then pinch on the handle.
    const h = window.xrDevice.hands.right, p = window.slotOf('right', true).p, T = window.nodalxr.THREE;
    await window.reach('right', [0.6, 1.5, -0.2]); const open = p.nearPoint.clone(); h.updatePinchValue(1); await window.next(8); const shift = p.nearPoint.clone().sub(open); h.updatePinchValue(0); await window.next(8);
    const k = new T.Vector3(...window.knobWorld()).sub(shift); await window.reach('right', k.toArray()); h.updatePinchValue(1); await window.next(8);
  });
  expect(await page.evaluate(() => { const p = window.slotOf('right', true).p; return { down: p.isDown, mode: p.mode, held: !!p.target }; })).toEqual({ down: true, mode: 'near', held: true });
  await page.evaluate(async () => { const k = window.knobWorld(), b = window.beamWorld(16), a = window.beamWorld(window.nodalxr.current.state.load.s * 24); const p = window.slotOf('right', true).p, h = window.xrDevice.hands.right; for (let i = 0; i < 6; i++) { const d = k[0] + b[0] - a[0] - p.nearPoint.x; h.position.set(h.position.x + d, h.position.y, h.position.z); await window.next(2); } await window.next(4); window.xrDevice.hands.right.updatePinchValue(0); await window.next(6); });
  const after = await page.evaluate(() => window.nodalxr.current.state.load.s * 24);
  expect(Math.abs(after - before)).toBeGreaterThan(3); expect(Math.abs(after - 16)).toBeLessThan(1.2);
  expect(await page.evaluate(() => !!window.slotOf('right', true).p.target)).toBe(false);
  expect(errors).toEqual([]);
});

/** Where the head is, where it looks (flat), and where the model and the two cards are. */
const layout = page => page.evaluate(() => {
  const a = window.nodalxr, T = a.THREE, cam = a.renderer.xr.getCamera(), head = cam.getWorldPosition(new T.Vector3()), gaze = cam.getWorldDirection(new T.Vector3()).setY(0).normalize();
  const rel = p => { const d = p.clone().sub(head); return { dist: Math.hypot(d.x, d.z), ahead: d.clone().setY(0).normalize().dot(gaze), left: d.x * gaze.z - d.z * gaze.x, y: p.y, drop: head.y - p.y }; };
  return { stage: rel(a.stage.position), panel: rel(a.panel.mesh.position), tips: rel(a.tips.mesh.position), visible: [a.stage.visible, a.panel.mesh.visible, a.tips.mesh.visible], headY: head.y };
});

test('no room scan: the model is shown at once in front of the viewer, with the options and the guide within reach', async ({ page }) => {
  const errors = await start(page, { room: null });
  // From the first frame: never hidden, never waiting for a pinch or a trigger.
  await frames(page, 6);
  expect((await layout(page)).visible).toEqual([true, true, true]);
  await page.waitForFunction(() => !window.nodalxr.state.placing, null, { timeout: 8000 }); await frames(page, 30);
  const s = await state(page); expect(s.placedOn).toBe('air');
  let l = await layout(page);
  expect(l.stage.dist).toBeGreaterThan(0.6); expect(l.stage.dist).toBeLessThan(0.9); expect(l.stage.ahead).toBeGreaterThan(0.95);     // 0.75 m straight ahead
  expect(l.stage.drop).toBeGreaterThan(0.4); expect(l.stage.drop).toBeLessThan(0.7);                                                   // at about table height for this viewer
  for (const card of [l.panel, l.tips]) { expect(card.dist).toBeLessThan(0.85); expect(card.ahead).toBeGreaterThan(0.5); expect(card.drop).toBeLessThan(0.45); }
  expect(l.panel.left).toBeGreaterThan(0.3); expect(l.tips.left).toBeLessThan(-0.3);                                                   // options on the left, guide on the right
  expect(await page.evaluate(() => window.nodalxr.labels().some(t => /in front of you/i.test(t) && /options are on your left/i.test(t)))).toBe(true);
  expect(await page.evaluate(() => [window.hiddenChecks > 5, window.hiddenSeen])).toEqual([true, 0]);

  // Turn around and walk off: the cards come along, and "Bring model here" brings the model.
  await page.evaluate(async () => { const d = window.xrDevice; d.position.set(1.6, 1.5, 1.2); d.quaternion.set(0, Math.sin(Math.PI / 2), 0, Math.cos(Math.PI / 2)); await window.next(60); });
  await page.waitForTimeout(1500); await frames(page, 60);
  l = await layout(page);
  expect(l.panel.dist).toBeLessThan(0.9); expect(l.panel.ahead).toBeGreaterThan(0.4); expect(l.stage.dist).toBeGreaterThan(1.5);
  await page.evaluate(async () => { window.nodalxr.panel.items.find(i => i.kind === 'buttons' && i.list.some(b => b.label === 'Bring model here')).list[0].onClick(); await window.next(40); });
  l = await layout(page);
  expect(l.stage.dist).toBeLessThan(0.9); expect(l.stage.ahead).toBeGreaterThan(0.95); expect(l.visible).toEqual([true, true, true]);
  expect(errors).toEqual([]);
});

test('the tabletop model cannot get lost: a message says where it is, and it comes back to the viewer', async ({ page }) => {
  const errors = await start(page, { room: null });
  await page.waitForFunction(() => !window.nodalxr.state.placing, null, { timeout: 8000 }); await frames(page, 20);
  const finder = () => page.evaluate(() => { const f = window.nodalxr.finder; return { visible: f.visible, text: f.textValue ?? '' }; });
  const face = (x, y, z, yaw) => page.evaluate(async ([x, y, z, yaw]) => { const d = window.xrDevice; d.position.set(x, y, z); d.quaternion.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)); await window.next(20); }, [x, y, z, yaw]);
  expect((await finder()).visible).toBe(false);
  // It does not trail the head: turning away leaves it where it is, and after a few seconds a message says where that is.
  const before = (await state(page)).stage;
  await face(0.1, 1.45, 0.8, Math.PI); await page.waitForTimeout(3500); await frames(page, 30);
  expect((await state(page)).stage).toEqual(before);
  let f = await finder(); expect(f.visible).toBe(true); expect(f.text).toMatch(/behind you/); expect(f.text).toMatch(/press A or X/);
  // Looking at it again clears the message.
  await face(0.1, 1.45, 0.8, 0); await frames(page, 30);
  expect((await finder()).visible).toBe(false);
  // The A button brings it in front of the viewer, wherever they now stand.
  await face(2.0, 1.5, 2.5, Math.PI / 2);
  await page.evaluate(async () => { const c = window.xrDevice.controllers.right; c.updateButtonValue('a-button', 1); await window.next(4); c.updateButtonValue('a-button', 0); await window.next(40); });
  let l = await layout(page); expect(l.stage.dist).toBeLessThan(0.9); expect(l.stage.ahead).toBeGreaterThan(0.95);
  // Life-size and back to Tabletop after walking away: the tabletop model comes to the viewer instead of going back to a spot they have left.
  await page.evaluate(async () => { window.nodalxr.setSize('life'); await window.next(20); });
  await face(-1.5, 1.5, -2.0, -Math.PI / 2);
  await page.evaluate(async () => { window.nodalxr.setSize('table'); await window.next(40); });
  l = await layout(page); expect(l.stage.dist).toBeLessThan(0.9); expect(l.stage.ahead).toBeGreaterThan(0.95); expect(l.stage.drop).toBeGreaterThan(0.4);
  // Pressing it twice in a row, or moving on before the headset has made its anchor, never pulls the model back to an old spot.
  await face(1.0, 1.5, 1.0, 0);
  await page.evaluate(async () => { const a = window.nodalxr; a.bringHere(); await window.next(1); a.bringHere(); await window.next(60); });
  l = await layout(page); expect(l.stage.dist).toBeLessThan(0.9); expect(l.stage.ahead).toBeGreaterThan(0.95);
  expect(errors).toEqual([]);
});

test('the cards can be moved by their dark bars and stay where they are put', async ({ page }) => {
  const errors = await start(page, { room: null, kind: 'vr' });
  await page.waitForFunction(() => !window.nodalxr.seat); await frames(page, 40);
  const cards = () => page.evaluate(() => { const a = window.nodalxr; return { panel: a.panel.mesh.position.toArray(), tips: a.tips.mesh.position.toArray(), placed: [!!a.panel.placed, !!a.tips.placed], head: a.renderer.xr.getCamera().getWorldPosition(new a.THREE.Vector3()).toArray() }; });
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const before = await cards(); expect(before.placed).toEqual([false, false]);
  // Point the right controller at the bar under the options panel, hold the trigger, swing the ray to a new place, let go.
  const goal = [0.9, 1.5, -0.9];
  await page.evaluate(async goal => {
    const a = window.nodalxr, T = a.THREE, c = window.xrDevice.controllers.right, bar = a.grips[0].bar; c.position.set(0.2, 1.2, 0.5);
    await window.aim('right', bar.getWorldPosition(new T.Vector3()).toArray()); await window.next(4);
    c.updateButtonValue('trigger', 1); await window.next(4);
    await window.aim('right', goal); await window.next(6);
    c.updateButtonValue('trigger', 0); await window.next(6);
  }, goal);
  let now = await cards();
  expect(now.placed).toEqual([true, false]); expect(dist(now.panel, before.panel)).toBeGreaterThan(0.5); expect(dist(now.tips, before.tips)).toBeLessThan(0.02);
  // The card went along the ray: seen from the controller it is in the direction that was aimed at (a little above, since it was held by the bar under it).
  const dir = await page.evaluate(goal => { const a = window.nodalxr, T = a.THREE, s = a.input.xr.find(q => q.source?.handedness === 'right'), o = s.p.ray.origin, bar = a.grips[0].bar.getWorldPosition(new T.Vector3()); return bar.sub(o).normalize().dot(new T.Vector3(...goal).sub(o).normalize()); }, goal);
  expect(dir).toBeGreaterThan(0.995);
  // Changing scene, walking away and waiting: the placed card stays; the other one still follows the viewer.
  const placedAt = now.panel;
  await page.evaluate(async () => { window.nodalxr.setScene('influence'); const d = window.xrDevice; d.position.set(-1.6, 1.5, 1.4); await window.next(30); });
  await page.waitForTimeout(1600); await frames(page, 60);
  now = await cards();
  expect(dist(now.panel, placedAt)).toBeLessThan(0.01); expect(dist(now.tips, now.head)).toBeLessThan(0.95); expect(dist(now.tips, before.tips)).toBeGreaterThan(0.5);
  // "Bring panels here" (in the hand menu) lays both out beside the viewer again.
  await page.evaluate(async () => { const a = window.nodalxr; a.wrist.items.find(i => i.kind === 'buttons' && i.list.some(b => b.label === 'Bring panels here')).list[1].onClick(); await window.next(60); });
  now = await cards();
  expect(now.placed).toEqual([false, false]); expect(dist(now.panel, now.head)).toBeLessThan(0.95); expect(dist(now.tips, now.head)).toBeLessThan(0.95);
  expect(errors).toEqual([]);
});

test('“Find my table” puts the model on the scanned table, and says what to do when there is no room scan', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing); await frames(page, 20);
  const table = (await state(page)).stage;
  // Lift the model off the table, then ask for the table again.
  await page.evaluate(async () => { const a = window.nodalxr; a.stage.position.y += 0.35; a.stage.position.x += 0.2; a.placedOn = 'air'; await window.next(3); a.findTable(); await window.next(20); });
  const s = await state(page); expect(s.placedOn).toBe('table'); expect(s.stage[1]).toBeCloseTo(table[1], 3);
  expect(errors).toEqual([]);
  // No room scan (and an emulated headset that cannot start one): the message says so and points at the dark bar.
  const page2 = await page.context().newPage(); const errors2 = await start(page2, { room: null });
  await page2.waitForFunction(() => !window.nodalxr.state.placing); await frames(page2, 20);
  await page2.evaluate(async () => { window.nodalxr.findTable(); await window.next(10); });
  expect(await page2.evaluate(() => window.nodalxr.labels().some(t => /no room scan yet/.test(t) && /dark bar/.test(t)))).toBe(true);
  expect(errors2).toEqual([]);
});

test('taking the headset off and putting it back on never loses the model', async ({ page }) => {
  const errors = await start(page, { room: null });
  await page.waitForFunction(() => !window.nodalxr.state.placing, null, { timeout: 8000 }); await frames(page, 20);
  const model = () => page.evaluate(() => { const a = window.nodalxr, p = a.stage.position, q = a.stage.quaternion, s = a.model.scale; return { zoom: a.state.zoom, finite: [p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x, a.ft].every(Number.isFinite), visible: a.stage.visible, scale: s.x, yaw: 2 * Math.atan2(q.y, q.w), fixed: a.fixed ?? 0 }; });
  const start0 = await model();
  // Both hands at the headset, fingers closed, as when it is lifted off or settled on the head: not a gesture.
  await page.evaluate(async () => {
    const d = window.xrDevice; d.primaryInputMode = 'hand'; await window.next(20);
    await window.reach('left', [0.0, 1.45, 0.72]); await window.reach('right', [0.2, 1.45, 0.72]);
    d.hands.left.updatePinchValue(1); d.hands.right.updatePinchValue(1); await window.next(30);
    await window.reach('right', [0.25, 1.5, 0.7]); await window.next(30);
    d.hands.left.updatePinchValue(0); d.hands.right.updatePinchValue(0); await window.next(10);
  });
  let m = await model(); expect(m.zoom).toBeCloseTo(start0.zoom, 6); expect(m.yaw).toBeCloseTo(start0.yaw, 6);
  // Bad numbers from the tracking (two hands reported at one point, an empty pose) cannot reach the model...
  await page.evaluate(async () => { const a = window.nodalxr; a.input.onEmpty(NaN, NaN); a.input.onEmpty(Infinity, 0); a.input.onEmpty(0, 0); a.input.onStickFree(NaN, NaN, NaN); await window.next(4); });
  m = await model(); expect(m.finite).toBe(true); expect(m.zoom).toBeGreaterThan(0.4); expect(m.zoom).toBeLessThan(2.7);
  // ...and if a bad number gets in anyway, the next frame puts everything back and brings the model to the viewer.
  await page.evaluate(async () => { const a = window.nodalxr; a.state.zoom = NaN; a.stage.position.set(NaN, NaN, NaN); a.stage.quaternion.set(NaN, NaN, NaN, NaN); a.panel.mesh.position.set(NaN, 0, 0); await window.next(30); });
  m = await model(); expect(m.finite).toBe(true); expect(m.zoom).toBe(1); expect(m.fixed).toBeGreaterThan(0);
  let l = await layout(page); expect(l.stage.dist).toBeLessThan(0.9); expect(l.stage.ahead).toBeGreaterThan(0.95); expect(l.panel.dist).toBeLessThan(0.95); expect(l.visible).toEqual([true, true, true]);
  // The headset comes off while something is held, is carried across the room, and goes back on: nothing stays held, and the model comes to the viewer.
  await page.evaluate(async () => {
    const a = window.nodalxr, d = window.xrDevice; d.primaryInputMode = 'controller'; await window.next(20);
    const c = d.controllers.right; c.position.set(0.3, 1.2, 0.55); await window.aim('right', window.knobWorld()); c.updateButtonValue('trigger', 1); await window.next(6);
    a.awayAndBack(false); await window.next(4);
  });
  expect(await page.evaluate(() => window.nodalxr.input.xr.every(s => !s.p.target))).toBe(true);
  await page.evaluate(async () => { const a = window.nodalxr, d = window.xrDevice; d.controllers.right.updateButtonValue('trigger', 0); d.position.set(3.5, 1.5, 3.0); d.quaternion.set(0, Math.sin(-0.6), 0, Math.cos(-0.6)); await window.next(10); a.awayAndBack(true); await window.next(60); });
  await page.waitForTimeout(700); await frames(page, 40);
  l = await layout(page); expect(l.stage.dist).toBeLessThan(0.9); expect(l.stage.ahead).toBeGreaterThan(0.95); expect(l.panel.dist).toBeLessThan(0.95);
  // "Bring model here" also puts the model back to its normal size.
  await page.evaluate(async () => { const a = window.nodalxr; a.state.zoom = 0.45; a.bringHere(); await window.next(30); });
  m = await model(); expect(m.zoom).toBe(1);
  expect(errors).toEqual([]);
});

test('see-through structure, Reset scene, and the four parts of the menu', async ({ page }) => {
  const errors = await start(page, { room: null, kind: 'vr' });
  await page.waitForFunction(() => !window.nodalxr.seat); await frames(page, 20);
  const heads = await page.evaluate(() => window.nodalxr.panel.items.filter(i => i.kind === 'heading').map(i => i.text));
  expect(heads).toEqual(['1 · Scene', '2 · Load and deflection', '3 · Model', '4 · Panels and help']);
  const solid = () => page.evaluate(() => { const out = []; window.nodalxr.model.traverse(o => { if (o.isMesh && o.material?.userData?.structure) out.push([o.material.opacity, o.material.transparent, o.material.depthWrite]); }); return out; });
  let s = await solid(); expect(s.length).toBeGreaterThan(0); for (const q of s) expect(q).toEqual([1, false, true]);
  await page.evaluate(async () => { const a = window.nodalxr; a.panel.items.find(i => i.kind === 'chips' && i.list.some(c => c.label === 'See-through')).list[0].set(true); await window.next(4); });
  s = await solid(); for (const q of s) { expect(q[0]).toBeLessThan(0.35); expect(q[1]).toBe(true); }
  // It stays on in another scene (new members, and the steel shapes), and can be switched off again.
  await page.evaluate(async () => { const a = window.nodalxr; a.setScene('shapes'); await window.next(40); });
  s = await solid(); expect(s.length).toBeGreaterThan(0); for (const q of s) expect(q[0]).toBeLessThan(0.35);
  await page.evaluate(async () => { const a = window.nodalxr; a.setGlass(false); a.setScene('load'); await window.next(6); });
  s = await solid(); for (const q of s) expect(q).toEqual([1, false, true]);
  // Reset scene: the load and the options of the scene go back to where they started.
  const load0 = await page.evaluate(() => ({ ...window.nodalxr.current.state.load }));
  await page.evaluate(async () => { const a = window.nodalxr; a.current.setLoad(0, 0.8, 35); a.state.zoom = 1.7; await window.next(4); a.panel.items.find(i => i.kind === 'buttons' && i.list.some(b => b.label === 'Reset scene')).list[1].onClick(); await window.next(10); });
  expect(await page.evaluate(() => ({ ...window.nodalxr.current.state.load }))).toEqual(load0); expect(await page.evaluate(() => window.nodalxr.state.zoom)).toBe(1);
  expect(errors).toEqual([]);
});

test('first-time help: every control says what it does, and the guide matches what is in the hands', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing); await frames(page, 30);
  // Every control on the options panel has a sentence of explanation, in every scene.
  const missing = await page.evaluate(async () => {
    const a = window.nodalxr, out = [];
    for (const id of ['load', 'influence', 'indeterminate', 'shapes']) { a.setScene(id); await window.next(3); for (const it of a.panel.items) if (['tabs', 'slider', 'toggle', 'chips', 'button', 'buttons'].includes(it.kind) && !it.tip) out.push(id + ': ' + (it.label ?? it.kind)); }
    a.setScene('load'); await window.next(3); return out;
  });
  expect(missing).toEqual([]);
  // Pointing a controller at a control puts its explanation in the bar at the bottom of the panel.
  const hot = await page.evaluate(async () => {
    const a = window.nodalxr, spot = a.panelSpot(a.panel, i => i.kind === 'slider' && /Load/.test(i.label), 0.3);
    await window.aim('right', spot.toArray()); await window.next(4);
    const h = a.panel.hot; return h ? { kind: h.it.kind, tip: typeof h.it.tip === 'function' ? h.it.tip(h) : h.it.tip, bar: !!a.panel.hintRect } : null;
  });
  expect(hot.kind).toBe('slider'); expect(hot.tip).toMatch(/point load/i); expect(hot.bar).toBe(true);
  // The guide card: controllers first, then hands.
  const guide = () => page.evaluate(() => { const t = window.nodalxr.tips; return { kind: t.kind, visible: t.mesh.visible, text: t.items.filter(i => i.kind === 'text').map(i => i.get()).join('\n') }; });
  let g = await guide(); expect(g.visible).toBe(true); expect(g.kind).toBe('controller'); expect(g.text).toMatch(/pull the trigger/); expect(g.text).toMatch(/Grab the orange ball and slide the load/);
  await page.evaluate(async () => { window.xrDevice.primaryInputMode = 'hand'; await window.next(40); });
  g = await guide(); expect(g.kind).toBe('hand'); expect(g.text).toMatch(/touch thumb and index finger together/);
  // "Got it" hides the guide; the button on the panel brings it back.
  await page.evaluate(async () => { const a = window.nodalxr; a.tips.items.find(i => i.kind === 'button').onClick(); await window.next(3); });
  expect((await guide()).visible).toBe(false);
  await page.evaluate(async () => { const a = window.nodalxr; a.panel.items.find(i => i.kind === 'toggle' && /Guide/.test(i.label)).set(true); await window.next(3); });
  expect((await guide()).visible).toBe(true);
  expect(errors).toEqual([]);
});

test('the headset picture is asked for at 1.5 times the default size, antialiased, with no foveation', async ({ page }) => {
  const errors = await start(page, { room: null, kind: 'vr' });
  await frames(page, 10);
  const r = await page.evaluate(() => ({ fov: window.nodalxr.renderer.xr.getFoveation() ?? 0, asked: window.layerAsked }));
  expect(r.fov).toBe(0); expect(r.asked.framebufferScaleFactor).toBe(1.5); expect(r.asked.antialias).toBe(true);
  expect(errors).toEqual([]);
});

test('life-size in passthrough puts the frame on the floor at true scale', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing);
  await page.evaluate(async () => { window.nodalxr.current.setKind('frame'); window.nodalxr.setSize('life'); await window.next(6); });
  const s = await state(page); expect(s.ft).toBeCloseTo(0.3048, 6); expect(Math.abs(s.stage[1])).toBeLessThan(0.02);
  await page.evaluate(async () => { window.nodalxr.setSize('table'); await window.next(6); });
  expect((await state(page)).stage[1]).toBeGreaterThan(0.6);
  expect(errors).toEqual([]);
});

test('virtual lab: the same scenes on a virtual table, with the controller menu button', async ({ page }) => {
  const errors = await start(page, { room: null, kind: 'vr', query: '?scene=shapes' });
  await frames(page, 10);
  const s = await state(page); expect(s.mode).toBe('vr');
  // The bench is laid out around the viewer: 0.75 m ahead, and at a height that suits someone whose eyes are at 1.45 m.
  const l = await layout(page); expect(s.stage[1]).toBeCloseTo(1.45 - 0.62, 1); expect(l.stage.dist).toBeCloseTo(0.75, 1); expect(l.stage.ahead).toBeGreaterThan(0.99);
  expect(l.panel.dist).toBeLessThan(0.85); expect(l.panel.left).toBeGreaterThan(0.3);
  expect(await page.evaluate(() => window.nodalxr.scene.background != null)).toBe(true);
  // Y / B on a controller shows the small menu above it; picking a scene there switches scenes.
  await page.evaluate(async () => { const c = window.xrDevice.controllers.left; c.updateButtonValue('y-button', 1); await window.next(3); c.updateButtonValue('y-button', 0); await window.next(3); });
  expect(await page.evaluate(() => window.nodalxr.wrist.mesh.visible)).toBe(true);
  await page.evaluate(async () => { window.nodalxr.wrist.items.find(i => i.kind === 'tabs').set('influence'); await window.next(6); });
  expect(await page.evaluate(() => window.nodalxr.state.scene)).toBe('influence');
  expect(errors).toEqual([]);
});

test('two hands: pulling apart while holding the load raises it; pinching empty space with both hands scales the model', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing);
  await page.evaluate(async () => { window.xrDevice.primaryInputMode = 'hand'; await window.next(6); });
  const r = await page.evaluate(async () => {
    const d = window.xrDevice, R = d.hands.right, L = d.hands.left, pr = window.slotOf('right', true).p, T = window.nodalxr.THREE, st = window.nodalxr.current.state;
    await window.reach('right', [0.6, 1.5, -0.2]); const open = pr.nearPoint.clone(); R.updatePinchValue(1); await window.next(8); const shift = pr.nearPoint.clone().sub(open); R.updatePinchValue(0); await window.next(8);
    await window.reach('right', new T.Vector3(...window.knobWorld()).sub(shift).toArray()); R.updatePinchValue(1); await window.next(8);
    const P0 = st.load.P, held = !!pr.target;
    // Second hand: pinch 20 cm away, then pull to 40 cm.
    const k = window.knobWorld(); await window.reach('left', [k[0] - 0.2, k[1], k[2] + 0.1]); L.updatePinchValue(1); await window.next(8);
    for (let i = 0; i < 10; i++) { L.position.set(L.position.x - 0.02, L.position.y, L.position.z); await window.next(2); }
    const P1 = st.load.P; L.updatePinchValue(0); R.updatePinchValue(0); await window.next(8);
    // Both hands on empty space, far from the model: pull apart.
    const z0 = window.nodalxr.state.zoom; await window.reach('right', [0.55, 1.5, 0.3]); await window.reach('left', [0.35, 1.5, 0.3]); R.updatePinchValue(1); L.updatePinchValue(1); await window.next(8);
    for (let i = 0; i < 10; i++) { L.position.set(L.position.x - 0.012, L.position.y, L.position.z); await window.next(2); }
    const z1 = window.nodalxr.state.zoom; R.updatePinchValue(0); L.updatePinchValue(0); await window.next(6);
    return { held, P0, P1, z0, z1 };
  });
  expect(r.held).toBe(true); expect(r.P1).toBeGreaterThan(r.P0 * 1.3); expect(r.z1).toBeGreaterThan(r.z0 * 1.2);
  expect(errors).toEqual([]);
});

test('fingertip: touching a button on the panel presses it', async ({ page }) => {
  const errors = await start(page);
  await page.waitForFunction(() => !window.nodalxr.state.placing);
  await page.evaluate(async () => { window.xrDevice.primaryInputMode = 'hand'; await window.next(6); });
  const kind = await page.evaluate(async () => {
    const a = window.nodalxr, T = a.THREE, R = window.xrDevice.hands.right, s = window.slotOf('right', true);
    const spot = a.panelSpot(a.panel, i => i.kind === 'tabs' && i.options.some(o => o.label === 'Portal frame'), 0.75), n = new T.Vector3(0, 0, 1).transformDirection(a.panel.mesh.matrixWorld);
    // Bring the index fingertip 6 cm in front of the button, then push it through the panel and pull back.
    const tipTo = async target => { for (let k = 0; k < 6; k++) { await window.next(2); const d = target.clone().sub(s.p.tipPoint); R.position.set(R.position.x + d.x, R.position.y + d.y, R.position.z + d.z); } await window.next(3); };
    await tipTo(spot.clone().addScaledVector(n, 0.06)); await tipTo(spot.clone().addScaledVector(n, -0.004)); await tipTo(spot.clone().addScaledVector(n, 0.07));
    return a.current.state.kind;
  });
  expect(kind).toBe('frame');
  expect(errors).toEqual([]);
});

test('steel shapes: a controller picks a shape from the shelf, turns the piece and scales it', async ({ page }) => {
  const errors = await start(page, { room: null, kind: 'vr', query: '?scene=shapes' });
  await frames(page, 10);
  const r = await page.evaluate(async () => {
    const a = window.nodalxr, T = a.THREE, c = window.xrDevice.controllers.right, st = a.current.state; c.position.set(0.25, 1.15, -0.15);
    const shelf = a.model.children[0].children[0], piece = shelf.children.filter(m => m.geometry?.type === 'ExtrudeGeometry')[1];
    await window.aim('right', piece.getWorldPosition(new T.Vector3()).toArray()); c.updateButtonValue('trigger', 1); await window.next(4); c.updateButtonValue('trigger', 0); await window.next(4);
    const picked = st.pick;
    // Grab the inspected piece and roll the controller: the piece turns with it.
    const bench = a.model.children[0].children[1]; await window.aim('right', bench.getWorldPosition(new T.Vector3()).toArray());
    const q0 = bench.children[0].quaternion.clone(); c.updateButtonValue('trigger', 1); await window.next(4);
    const roll = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), 0.6), q = new T.Quaternion(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w).multiply(roll); c.quaternion.set(q.x, q.y, q.z, q.w); await window.next(4);
    const turned = bench.children[0].quaternion.angleTo(q0), s0 = st.scale ?? 1;
    c.updateAxes('thumbstick', 0, -1); await window.next(25); c.updateAxes('thumbstick', 0, 0); c.updateButtonValue('trigger', 0); await window.next(4);
    return { picked, turned, grew: (st.scale ?? 1) / s0, labels: a.labels().filter(t => t.startsWith('W10×49')).length };
  });
  expect(r.picked).toBe(1); expect(r.labels).toBe(1); expect(r.turned).toBeGreaterThan(0.4); expect(r.turned).toBeLessThan(0.8); expect(r.grew).toBeGreaterThan(1.15);
  expect(errors).toEqual([]);
});
