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
  await stand(page); await enterXR(page, kind);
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

test('no room scan: the model follows the pointer and is placed with the trigger; Move starts placing again', async ({ page }) => {
  const errors = await start(page, { room: null });
  await page.waitForTimeout(2200); await frames(page, 10);
  let s = await state(page); expect(s.placing).toBe(true);
  expect(await page.evaluate(() => window.nodalxr.labels().some(t => /pinch or pull the trigger/i.test(t)))).toBe(true);
  await page.evaluate(async () => { const c = window.xrDevice.controllers.right; c.updateButtonValue('trigger', 1); await window.next(4); c.updateButtonValue('trigger', 0); await window.next(4); });
  s = await state(page); expect(s.placing).toBe(false); expect(s.placedOn).toBe('air'); expect(s.stage[1]).toBeGreaterThan(0.3);
  await page.evaluate(async () => { window.nodalxr.panel.items.find(i => i.kind === 'buttons').list.find(b => b.label === 'Move').onClick(); await window.next(4); });
  expect((await state(page)).placing).toBe(true);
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
  const s = await state(page); expect(s.mode).toBe('vr'); expect(s.stage[1]).toBeCloseTo(0.74, 5);
  expect(await page.evaluate(() => window.nodalxr.scene.background != null)).toBe(true);
  // Y / B on a controller shows the small menu above it; picking a scene there switches scenes.
  await page.evaluate(async () => { const c = window.xrDevice.controllers.left; c.updateButtonValue('y-button', 1); await window.next(3); c.updateButtonValue('y-button', 0); await window.next(3); });
  expect(await page.evaluate(() => window.nodalxr.wrist.mesh.visible)).toBe(true);
  await page.evaluate(async () => { window.nodalxr.wrist.items[0].set('influence'); await window.next(6); });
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
