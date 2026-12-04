// The app in an ordinary browser window: every scene, driven with the mouse, and the numbers on screen against hand calculations.
import { test, expect } from '@playwright/test';

const fmt = x => { if (Math.abs(x) < 5e-4) return '0'; const a = Math.abs(x), d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3; return x.toFixed(d).replace('-', '−'); };
async function open(page, query = '') {
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/' + query); await page.waitForFunction(() => window.nodalxr?.ready && window.nodalxr.ticks > 3); await settle(page);
  return errors;
}
/** Wait until the app has drawn a few more frames, however slow the machine is. */
const settle = (page, n = 4) => page.evaluate(n => new Promise(res => { const a = window.nodalxr, t = (a.ticks ?? 0) + n, f = () => (a.ticks >= t ? res() : setTimeout(f, 15)); f(); }), n);
const labels = page => page.evaluate(() => window.nodalxr.labels());
const at = (page, fn, arg) => page.evaluate(fn, arg);
/** Drag with the mouse from one screen point to another, in steps. */
async function drag(page, a, b) { await page.mouse.move(a.x, a.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8); await page.mouse.up(); await settle(page); }
const worldToScreen = (page, fn) => page.evaluate(`(() => { const a = window.nodalxr, v = (${fn})(a); return a.screenOf(v); })()`);
const clickPanel = async (page, test, fx = 0.5) => { const p = await page.evaluate(`(() => { const a = window.nodalxr, w = a.panelSpot(a.panel, ${test}, ${fx}); return w && a.screenOf(w); })()`); expect(p).not.toBeNull(); await page.mouse.click(p.x, p.y); await settle(page); };

test('the structures stand on the table and the diagrams are above them', async ({ page }) => {
  await open(page);
  // The lowest point of the supports and of the members, and the lowest point of the shear and moment diagrams, above the table top (m).
  const measure = () => page.evaluate(() => {
    const a = window.nodalxr, T = a.THREE, table = a.stage.position.y, box = new T.Box3(); let supports = Infinity, members = Infinity, memberTop = -Infinity, diagrams = Infinity;
    a.model.updateMatrixWorld(true);
    a.model.traverse(o => {
      if (o.userData?.type && o.isGroup) supports = Math.min(supports, box.setFromObject(o).min.y);
      if (!o.isMesh || !o.visible || !o.geometry?.attributes?.position) return;
      const name = o.constructor.name; if (name !== 'SweptSolid' && name !== 'Band') return;
      // Only the part that is drawn (these meshes keep spare vertices at the origin).
      const g = o.geometry, pos = g.attributes.position, idx = g.index, n = Math.min(g.drawRange.count, idx ? idx.count : pos.count), v = new T.Vector3(), b = new T.Box3();
      for (let i = g.drawRange.start; i < g.drawRange.start + n; i++) b.expandByPoint(v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld));
      if (b.isEmpty()) return;
      if (name === 'SweptSolid') { members = Math.min(members, b.min.y); memberTop = Math.max(memberTop, b.max.y); } else diagrams = Math.min(diagrams, b.min.y);
    });
    return { supports: supports - table, members: members - table, memberTop: memberTop - table, diagrams: diagrams - table, ft: a.ft };
  });
  const scenes = [['load', null], ['load', "window.nodalxr.current.setKind('frame')"], ['influence', null], ['indeterminate', null]];
  for (const [id, then] of scenes) {
    await at(page, id => window.nodalxr.setScene(id), id); if (then) await page.evaluate(then); await settle(page, 6);
    const m = await measure();
    expect(m.supports, id + ': supports on the table').toBeGreaterThan(0.005); expect(m.supports, id + ': supports on the table').toBeLessThan(0.02);
    expect(m.members, id + ': nothing below the table').toBeGreaterThan(0.005);
    if (!then && id !== 'influence') expect(m.diagrams, id + ': diagrams above the beam').toBeGreaterThan(m.memberTop);
  }
  // However large the multiplier and the loads, a beam is not drawn through the table.
  await at(page, () => { const a = window.nodalxr; a.setScene('load'); });
  await settle(page, 4);
  await at(page, () => { const S = window.nodalxr.current.state; S.exaggeration = 150; S.load.P = 40; S.load.s = 0.5; S.dirty = true; });
  await settle(page, 6);
  let m = await measure(); expect(m.members).toBeGreaterThan(0.005);
  expect(await at(page, () => window.nodalxr.current.state.shown)).toBeLessThan(150);
  await at(page, () => { const a = window.nodalxr; a.setScene('indeterminate'); });
  await settle(page, 4);
  await at(page, () => { const a = window.nodalxr; a.current.set(['fixed', null, null, null, null]); const S = a.current.state; S.exaggeration = 150; S.w = 4; S.P = 30; S.px = 30; S.dirty = true; });
  await settle(page, 6);
  m = await measure(); expect(m.members).toBeGreaterThan(0.005);
});

test('a card can be dragged by its dark bar with the mouse', async ({ page }) => {
  await open(page);
  const where = () => page.evaluate(() => { const a = window.nodalxr; return { bar: a.screenOf(a.grips[0].bar.getWorldPosition(new a.THREE.Vector3())), panel: a.screenOf(a.panel.mesh.position.clone()), placed: !!a.panel.placed }; });
  const a = await where();
  await drag(page, a.bar, { x: a.bar.x + 160, y: a.bar.y - 90 }); await settle(page, 4);
  const b = await where();
  expect(b.placed).toBe(true); expect(b.panel.x - a.panel.x).toBeGreaterThan(130); expect(b.panel.x - a.panel.x).toBeLessThan(190); expect(a.panel.y - b.panel.y).toBeGreaterThan(60);
  // It stays there when the scene changes.
  await at(page, () => window.nodalxr.setScene('shapes')); await settle(page, 6);
  const c = await where(); expect(Math.abs(c.bar.x - b.bar.x)).toBeLessThan(4);
});

test('scene 1: the beam shows the hand-calculation values, and the load can be dragged', async ({ page }) => {
  const errors = await open(page);
  // P = 20 kip at 9 ft on a 24 ft span.
  let text = (await labels(page)).join(' | ');
  expect(text).toContain(`$R_y$ = ${fmt(20 * 15 / 24)} kip`); expect(text).toContain(`$R_y$ = ${fmt(20 * 9 / 24)} kip`); expect(text).toContain(`$M_{max}$ = ${fmt(20 * 9 * 15 / 24)} kip·ft`);
  const a = 9, b = 15, L = 24, EI = 29000 * 800, dmax = 20 * a * 12 * ((L * L - a * a) * 144) ** 1.5 / (9 * Math.sqrt(3) * L * 12 * EI);
  expect(text).toContain(`$δ_{max}$ = ${fmt(dmax)} in`);
  // Drag the handle to the right: the load follows the pointer along the beam.
  const from = await worldToScreen(page, 'a => a.model.children[0].children.find(c => c.children.some(k => k.geometry?.type === "SphereGeometry")).children.find(k => k.geometry?.type === "SphereGeometry").getWorldPosition(new a.THREE.Vector3())');
  const to = await worldToScreen(page, 'a => a.model.children[0].localToWorld(new a.THREE.Vector3(18, 0, 0))');
  await drag(page, from, to);
  const s = await at(page, () => window.nodalxr.current.state.load.s);
  expect(Math.abs(s * 24 - 18)).toBeLessThan(0.4);
  const x = s * 24; text = (await labels(page)).join(' | ');
  expect(text).toContain(`$R_y$ = ${fmt(20 * (24 - x) / 24)} kip`);
  expect(errors).toEqual([]);
});

test('scene 1: the portal frame solves and the panel switches structures', async ({ page }) => {
  const errors = await open(page);
  await clickPanel(page, 'i => i.kind === "tabs" && i.options.some(o => o.label === "Portal frame")', 0.75);
  expect(await at(page, () => window.nodalxr.current.state.kind)).toBe('frame');
  const r = await at(page, () => { const c = window.nodalxr.current.state.result; return { sumY: c.reactions.reduce((s, q) => s + q.Ry, 0), sumX: c.reactions.reduce((s, q) => s + q.Rx, 0) }; });
  expect(r.sumY).toBeCloseTo(20, 6); expect(Math.abs(r.sumX)).toBeLessThan(1e-6);
  // Move the load onto the left column: it then pushes sideways and the bases share the shear.
  await at(page, () => window.nodalxr.current.setLoad(0, 0.6, 12)); await settle(page);
  const q = await at(page, () => window.nodalxr.current.state.result.reactions.reduce((s, k) => s + k.Rx, 0));
  expect(q).toBeCloseTo(-12, 6);
  expect(errors).toEqual([]);
});

test('scene 2: the influence line draws itself and matches the formula; Müller-Breslau gives the same shape', async ({ page }) => {
  const errors = await open(page, '?scene=influence');
  await clickPanel(page, 'i => i.kind === "buttons" && i.list.some(b => b.primary)', 0.25);          // "Draw it"
  await page.waitForFunction(() => { const s = window.nodalxr.current.state; return !s.play && s.seen[1] >= 24 - 1e-9; }, null, { timeout: 20000 });
  // Moment at C = 9 ft with the load at the right end is zero; move the load to 12 ft: M_C = a (L - x) / L.
  await at(page, () => window.nodalxr.current.setX(12)); await settle(page);
  expect((await labels(page)).join(' | ')).toContain(`$M_C$ = ${fmt(9 * (24 - 12) / 24)} kip·ft`);
  await clickPanel(page, 'i => i.kind === "toggle"', 0.92);
  expect(await at(page, () => window.nodalxr.current.state.mb)).toBe(true);
  expect((await labels(page)).some(t => t.startsWith('Müller-Breslau'))).toBe(true);
  // Two spans, reaction at the middle support.
  await at(page, () => window.nodalxr.current.set({ beam: 'two', resp: 'R1', x: 10 })); await settle(page);
  expect((await labels(page)).join(' | ')).toContain(`$R_B$ = ${fmt(10 * (3 * 400 - 100) / (2 * 8000))} kip`);
  expect(errors).toEqual([]);
});

test('scene 3: tapping supports changes the degree of indeterminacy and leaves a ghost', async ({ page }) => {
  const errors = await open(page, '?scene=indeterminate');
  expect((await labels(page)).some(t => t.startsWith('Statically determinate'))).toBe(true);
  // Tap the ring at midspan: a roller appears there.
  const ring = await worldToScreen(page, 'a => a.model.children[0].localToWorld(new a.THREE.Vector3(15, -1.75, 0))');
  await page.mouse.click(ring.x, ring.y); await settle(page);
  let s = await at(page, () => ({ types: window.nodalxr.current.state.types, info: window.nodalxr.current.state.info, prev: window.nodalxr.current.state.prev }));
  expect(s.types[2]).toBe('roller'); expect(s.info.degree).toBe(1); expect(s.prev[2]).toBeNull();
  expect((await labels(page)).join(' | ')).toContain('Indeterminate to degree 1'); expect((await labels(page))).toContain('previous');
  // w = 2 kip/ft and P = 10 kip at 11 ft on two 15 ft spans: check the middle reaction by superposition of the two textbook cases.
  const RB = 5 * 2 * 15 / 4 + 10 * 11 * (3 * 225 - 121) / (2 * 3375);
  expect((await labels(page)).join(' | ')).toContain(`${fmt(RB)} kip`);
  // Take both end supports down to rollers: nothing holds the beam sideways.
  await at(page, () => window.nodalxr.current.set({ types: ['roller', null, 'roller', null, 'roller'] })); await settle(page);
  expect((await labels(page)).some(t => t.startsWith('Unstable'))).toBe(true);
  expect(errors).toEqual([]);
});

test('scene 4: shapes can be picked, sliced and bent; the card shows the computed properties', async ({ page }) => {
  const errors = await open(page, '?scene=shapes');
  expect((await labels(page)).some(t => t.startsWith('W18×50\n$A$ = 14.5 in²'))).toBe(true);
  // Click the channel on the shelf.
  const c = await worldToScreen(page, 'a => { const shelf = a.model.children[0].children[0]; return shelf.children.filter(m => m.geometry?.type === "ExtrudeGeometry")[6].getWorldPosition(new a.THREE.Vector3()).add(new a.THREE.Vector3(0, 0, 0.02)); }');
  await page.mouse.click(c.x, c.y); await settle(page);
  const text = (await labels(page)).join(' | ');
  expect(text).toContain('C10×15.3'); expect(text).toContain('shear center');
  // Strong against weak axis: the same pull needs Ix / Iy times the force.
  await settle(page); const strong = await at(page, () => window.nodalxr.current.state.P);
  await clickPanel(page, 'i => i.kind === "tabs" && i.options.some(o => o.label === "Weak axis")', 0.75);
  const weak = await at(page, () => window.nodalxr.current.state.P), p = await at(page, () => import('./src/solver/sections.js').then(m => { const q = m.properties(m.SHAPES[6]); return q.Ix / q.Iy; }));
  expect(strong / weak).toBeCloseTo(p, 6);
  // k = 48 EI / L^3 for the 12 ft span.
  const k = await at(page, () => window.nodalxr.current.state.k), Iy = await at(page, () => import('./src/solver/sections.js').then(m => m.properties(m.SHAPES[6]).Iy));
  expect(k).toBeCloseTo(48 * 29000 * Iy / 144 ** 3, 6);
  await clickPanel(page, 'i => i.kind === "slider" && i.label === "Slice"', 0.9);
  expect(await at(page, () => window.nodalxr.current.state.cut)).toBeGreaterThan(0.8);
  expect(errors).toEqual([]);
});

test('life-size, demo mode and the About panel', async ({ page }) => {
  const errors = await open(page);
  const k0 = await at(page, () => window.nodalxr.ft);
  await at(page, () => window.nodalxr.setSize('life')); await settle(page);
  expect(await at(page, () => window.nodalxr.ft)).toBeCloseTo(0.3048, 6); expect(k0).toBeLessThan(0.05);
  await at(page, () => window.nodalxr.setSize('table'));
  await clickPanel(page, 'i => i.kind === "buttons" && i.list.some(b => b.label === "About")', 0.9);
  expect(await at(page, () => window.nodalxr.about.mesh.visible)).toBe(true);
  expect(await at(page, () => window.nodalxr.about.items.filter(i => i.kind === 'text').map(i => i.get()).join(' '))).toContain('Built by Sam Smith at K-State\n(email me for feedback: samsmith@ksu.edu)');
  await page.keyboard.press('d'); await settle(page);
  expect(await at(page, () => window.nodalxr.state.demo)).toBe(true); expect(await at(page, () => window.nodalxr.panel.mesh.visible)).toBe(false);
  await expect(page.locator('#bar')).toBeHidden();
  expect(errors).toEqual([]);
});

test('nothing is sent anywhere: every request stays on the page\'s own origin', async ({ page }) => {
  const outside = []; page.on('request', r => { if (!r.url().startsWith('http://localhost:8091/') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url()); });
  await open(page); for (const s of ['influence', 'indeterminate', 'shapes']) { await at(page, id => window.nodalxr.setScene(id), s); await settle(page); }
  expect(outside).toEqual([]);
  expect(await at(page, () => document.cookie)).toBe(''); expect(await at(page, () => localStorage.length + sessionStorage.length)).toBe(0);
});
