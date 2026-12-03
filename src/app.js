// Nodal XR: the app shell. Renderer, the three ways to view (passthrough, virtual lab, desktop), the stage the
// model stands on, the menus, and switching between scenes. The scenes themselves are in src/scenes.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';
import { Input } from './xr/input.js';
import { Placement, faceViewer } from './xr/placement.js';
import { Panel } from './ui/panel.js';
import { Label, loadFonts, updateLabels } from './ui/text.js';
import { C } from './kit/theme.js';
import { SOLVER_VERSION } from './solver/frame.js';
import { runBenchmarks } from './solver/benchmarks.js';
import { SCENES } from './scenes/index.js';

export const VERSION = '0.1.0';
const CREDIT = 'Built by Sam Smith at K-State (email me for feedback: samsmith@ksu.edu)';
const params = new URLSearchParams(location.search);
const TABLE_H = 0.74, TABLE_Z = -0.75, FT = 0.3048;
const UP = new THREE.Vector3(0, 1, 0), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion();

const state = { mode: 'desktop', size: 'table', demo: params.has('demo'), scene: SCENES.some(s => s.id === params.get('scene')) ? params.get('scene') : SCENES[0].id, about: false, placing: null, zoom: 1, yaw: 0 };

// ---- renderer, camera, light --------------------------------------------------------------------------------------
let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch { document.getElementById('fail').style.display = 'grid'; throw new Error('WebGL is not available'); }
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), BG = new THREE.Color(C.bg);
scene.background = BG;
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.02, 80);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.2, 3, 2); scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xcfd3da, 0.9));
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.12; controls.minDistance = 0.3; controls.maxDistance = 30; controls.maxPolarAngle = Math.PI * 0.52;

// ---- the virtual lab (desktop and VR) -----------------------------------------------------------------------------
const lab = new THREE.Group(); scene.add(lab);
{
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), rg = g.createRadialGradient(256, 256, 20, 256, 256, 256);
  rg.addColorStop(0, '#e6e4dd'); rg.addColorStop(0.55, '#eeece6'); rg.addColorStop(1, C.bg); g.fillStyle = rg; g.fillRect(0, 0, 512, 512);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), toneMapped: false }));
  floor.material.map.colorSpace = THREE.SRGBColorSpace;
  const grid = new THREE.GridHelper(32, 64, 0xd4d1c8, 0xdddad2); grid.position.y = 0.002; grid.material.transparent = true; grid.material.opacity = 0.5;
  const table = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: 0xf7f5f0, roughness: 0.75 }), leg = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.6 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.035, 0.85), wood); top.position.y = TABLE_H - 0.0175; table.add(top);
  for (const [x, z] of [[-0.78, -0.36], [0.78, -0.36], [-0.78, 0.36], [0.78, 0.36]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, TABLE_H - 0.035, 12), leg); l.position.set(x, (TABLE_H - 0.035) / 2, z); table.add(l); }
  table.position.z = TABLE_Z; lab.add(floor, grid, table); lab.userData = { table, grid };
}

// ---- the stage ----------------------------------------------------------------------------------------------------
// stage: where the model stands (meters). model: the scene's content, in feet, scaled to fit.
const stage = new THREE.Group(), model = new THREE.Group(), labelLayer = new THREE.Group();
scene.add(stage, labelLayer); stage.add(model);
const plate = new THREE.Mesh(new THREE.BoxGeometry(1, 0.006, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, transparent: true, opacity: 0.92 }));
const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 8, 64, 64, 64); r.addColorStop(0, 'rgba(20,24,32,0.28)'); r.addColorStop(1, 'rgba(20,24,32,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, toneMapped: false }));
const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.14, 6, 16).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.5 }));
shadow.position.y = 0.001; shadow.renderOrder = -1; stage.add(shadow, plate, handle);
const reticle = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.085, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2563eb, toneMapped: false, transparent: true, opacity: 0.9 }));
reticle.visible = false; scene.add(reticle);

const input = new Input(renderer, camera, scene), placement = new Placement(renderer);
const app = { state, renderer, scene, camera, input, stage, model, VERSION, current: null, ft: 1, bounds: { w: 30, h: 16, d: 4 } };
window.nodalxr = app;                       // for the automated tests and for curious students

// ---- scenes -------------------------------------------------------------------------------------------------------
const panel = new Panel({ width: 0.3, title: 'Nodal XR' }), wrist = new Panel({ width: 0.2 }), about = new Panel({ width: 0.34, title: 'About Nodal XR' });
for (const p of [panel, wrist, about]) { scene.add(p.mesh); input.add(p.target); input.pokes.add(p); p.onChange = () => { panel.refresh(); wrist.refresh(); panel.urgent = wrist.urgent = true; }; }
wrist.mesh.visible = false; about.mesh.visible = false;
const toast = new Label({ size: 1.25 }); toast.visible = false; labelLayer.add(toast);
let stats = '';

function setScene(id) {
  const def = SCENES.find(s => s.id === id) ?? SCENES[0];
  if (app.current) { app.current.dispose?.(); input.clear('scene'); for (const l of app.sceneLabels) l.dispose(); model.clear(); }
  state.scene = def.id; app.sceneLabels = [];
  const root = new THREE.Group(); model.add(root);
  const ctx = {
    app, root, state, input, panel,
    label: o => { const l = new Label(o); labelLayer.add(l); app.sceneLabels.push(l); return l; },
    target: t => input.add({ group: 'scene', ...t }),
    changed: () => { panel.refresh(); },
    /** Throw away what the scene has drawn so far (to rebuild it in another configuration). */
    reset: () => { input.clear('scene'); for (const l of app.sceneLabels) l.dispose(); app.sceneLabels = []; root.clear(); },
    /** Tell the app that the scene's size or controls changed. */
    refit: () => { app.bounds = app.current.bounds; buildPanels(); fitStage(); if (state.mode === 'desktop') frameCamera(); },
  };
  app.current = def.create(ctx); app.def = def; app.bounds = app.current.bounds;
  buildPanels(); fitStage(); if (state.demo) app.current.demo?.();
  if (state.mode === 'desktop') frameCamera();
}
const sceneTabs = () => SCENES.map(s => ({ value: s.id, label: s.short }));
function buildPanels() {
  panel.items = []; panel.title = app.def.title; panel.subtitle = app.def.hint;
  panel.tabs(sceneTabs(), () => state.scene, id => queueMicrotask(() => setScene(id)), { cols: 2, h: 58 }).space(4);
  app.current.controls?.(panel);
  panel.space(4).buttons([
    { label: () => state.size === 'table' ? 'Life-size' : 'Tabletop', onClick: () => setSize(state.size === 'table' ? 'life' : 'table') },
    { label: 'Move', onClick: () => startPlacing() }, { label: 'Demo', on: () => state.demo, onClick: () => setDemo(!state.demo) }, { label: 'About', on: () => state.about, onClick: () => { state.about = !state.about; about.mesh.visible = state.about; dock(); } },
  ]);
  panel.text(() => stats, { size: 22, color: C.muted, h: 34 }).when(() => !state.demo);
  wrist.items = []; wrist.tabs(sceneTabs(), () => state.scene, id => queueMicrotask(() => setScene(id)), { cols: 2, h: 60 });
  wrist.buttons([{ label: () => state.size === 'table' ? 'Life-size' : 'Tabletop', onClick: () => setSize(state.size === 'table' ? 'life' : 'table') }, { label: 'Move', onClick: () => startPlacing() }]);
  panel.refresh(); wrist.refresh(); panel.urgent = wrist.urgent = true;
}
function buildAbout() {
  const rows = runBenchmarks(), pass = rows.filter(r => r.error < 1e-6).length;
  about.items = [];
  about.text(() => `Version ${VERSION} · free and open source (MIT)`, { size: 26 });
  about.text(() => 'Structural behavior you can see and handle:\nloads, deflections, internal forces,\ninfluence lines and steel shapes.', { size: 26, lines: 3, h: 38, color: C.muted });
  about.heading('Solver').text(() => `Nodal ${SOLVER_VERSION.split('+')[0]} direct stiffness solver\n${pass} of ${rows.length} hand-calculation checks pass`, { size: 26, lines: 2, h: 38 });
  about.heading('Privacy').text(() => 'No accounts, no tracking, no data collected.\nWorks offline once loaded.', { size: 26, lines: 2, h: 38 });
  about.heading('Credit').text(() => 'Built by Sam Smith at K-State\n(email me for feedback: samsmith@ksu.edu)', { size: 26, lines: 2, h: 38 });
  about.text(() => 'github.com/hse95/nodal-xr', { size: 24, color: C.accent });
  about.button('Close', () => { state.about = false; about.mesh.visible = false; panel.refresh(); });
  about.refresh();
}

// ---- stage layout ---------------------------------------------------------------------------------------------------
/** Scale the model to fit the stage and lay out the plate, the handle and the shadow. */
function fitStage() {
  const b = app.bounds, life = state.size === 'life';
  const k = (life ? FT * (b.life ?? 1) : Math.min(1.0 / b.w, 0.62 / b.h, 0.9)) * (life ? 1 : state.zoom);
  app.ft = k; model.scale.setScalar(k); model.position.set(0, life ? 0.004 - (b.ground ?? 0) * k : 0.012, 0);   // life-size: the structure's own ground goes on the floor
  const w = b.w * k + (life ? 0.6 : 0.08), d = Math.max(b.d * k + 0.05, life ? 1.2 : 0.16);
  plate.scale.set(w, 1, d); plate.position.y = 0.003; plate.visible = !life || state.mode !== 'ar';
  shadow.scale.set(w * 1.5, 1, d * 2.2);
  handle.position.set(0, 0.012, d / 2 + 0.035); handle.visible = !state.demo;
  panel.mesh.visible = !(state.demo && state.mode === 'desktop'); panel.target.enabled = panel.mesh.visible && !state.about;
  app.plate = { w, d }; dock();
}
function viewer(out = v1) { return camera.getWorldPosition(out); }
/** Put the control panel beside the stage, turned toward the viewer. */
function dock() {
  panel.update(); about.update();
  const head = viewer(new THREE.Vector3()), life = state.size === 'life', ph = panel.heightM ?? 0.3;
  if (!life) {
    const x = -(app.plate.w / 2 + panel.widthM / 2 + 0.05);
    panel.mesh.position.set(x, ph / 2 + 0.03, app.plate.d / 2 * 0.2).applyQuaternion(stage.quaternion).add(stage.position);
  } else {
    const to = v2.copy(stage.position).sub(head).setY(0), dist = to.length() || 1; to.normalize();
    const side = new THREE.Vector3().crossVectors(to, UP);
    panel.mesh.position.copy(head).addScaledVector(to, Math.min(0.9, dist * 0.4)).addScaledVector(side, -0.42); panel.mesh.position.y = Math.max(0.2 + ph / 2, head.y - 0.42);
  }
  const face = p => { const yaw = Math.atan2(head.x - p.position.x, head.z - p.position.z); p.quaternion.setFromEuler(new THREE.Euler(-0.2, yaw, 0, 'YXZ')); };
  face(panel.mesh);
  about.mesh.position.copy(panel.mesh.position).add(v2.set(0, 0, 0.012).applyQuaternion(panel.mesh.quaternion)); about.mesh.position.y += ((about.heightM ?? 0.3) - ph) / 2; about.mesh.quaternion.copy(panel.mesh.quaternion); about.mesh.renderOrder = 12;
  panel.target.enabled = panel.mesh.visible && !state.about;
}
function frameCamera() {
  const b = app.bounds, k = app.ft, h = b.h * k, w = b.w * k + panel.widthM + 0.1, cx = -(panel.widthM + 0.05) / 2;
  const center = new THREE.Vector3(state.demo ? 0 : cx, h * (state.demo ? 0.5 : 0.46), 0).applyQuaternion(stage.quaternion).add(stage.position);
  const fov = THREE.MathUtils.degToRad(camera.fov), dist = Math.max(h * (state.demo ? 1.3 : 1.42) / (2 * Math.tan(fov / 2)), (state.demo ? b.w * k * 1.2 : w * 1.12) / (2 * Math.tan(fov / 2) * camera.aspect));
  const dir = state.demo ? new THREE.Vector3(0.34, 0.14, 1).normalize() : new THREE.Vector3(0.1, 0.1, 1).normalize();
  controls.target.copy(center); camera.position.copy(center).addScaledVector(dir.applyQuaternion(stage.quaternion), dist); controls.update(); dock();
}
function homeStage() {
  const life = state.size === 'life';
  stage.position.set(0, life ? 0 : TABLE_H, life ? -(app.bounds.w * FT * 0.5 + 3) : TABLE_Z); stage.quaternion.identity();
  lab.userData.table.visible = !life; lab.userData.grid.visible = true;
}
function setSize(size) {
  if (size === state.size) return;
  if (size === 'life') app.tablePose = { p: stage.position.clone(), q: stage.quaternion.clone() };
  state.size = size; placement.release();
  if (state.mode === 'ar') {
    const head = viewer(new THREE.Vector3()), fwd = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    if (size === 'life') { stage.position.copy(head).addScaledVector(fwd, app.bounds.w * FT * 0.35 + 2.2).setY(0); faceViewer(stage.position, head, stage.quaternion); }
    else if (app.tablePose) { stage.position.copy(app.tablePose.p); stage.quaternion.copy(app.tablePose.q); }
    app.pin = true;
  } else homeStage();
  app.current.resized?.(); fitStage(); if (state.mode === 'desktop') frameCamera();
  panel.refresh(); wrist.refresh();
}
function setDemo(on) {
  state.demo = on; document.body.classList.toggle('demo', on && state.mode === 'desktop');
  document.body.classList.remove('quiet'); clearTimeout(app.quiet); if (on) app.quiet = setTimeout(() => document.body.classList.add('quiet'), 2500);
  if (on) app.current.demo?.();
  fitStage(); buildPanels(); if (state.mode === 'desktop') frameCamera();
}

// ---- moving the stage -----------------------------------------------------------------------------------------------
const dragPlane = new THREE.Plane(), grabOffset = new THREE.Vector3();
input.add({
  object: handle, priority: 3, nearRadius: 0.09, cursor: 'grab', grab: () => handle.getWorldPosition(new THREE.Vector3()),
  hover(on) { handle.material.color.set(on ? 0x2563eb : 0x2b303a); },
  down(p) { placement.release(); dragPlane.setFromNormalAndCoplanarPoint(UP, stage.position); const at = p.mode === 'near' ? p.nearPoint : p.onPlane(dragPlane); if (!at) return false; grabOffset.copy(stage.position).sub(at); controls.enabled = false; return true; },
  move(p) { const at = p.mode === 'near' ? p.nearPoint : p.onPlane(dragPlane); if (at) { stage.position.copy(at).add(grabOffset); dock(); } },
  up() { controls.enabled = true; app.pin = state.mode === 'ar'; },
});
const turn = (dYaw, scale) => {
  stage.quaternion.premultiply(q1.setFromAxisAngle(UP, dYaw));
  if (scale !== 1 && state.size === 'table') { state.zoom = THREE.MathUtils.clamp(state.zoom * scale, 0.45, 2.6); fitStage(); } else dock();
  if (state.mode === 'ar') { placement.release(); app.pinSoon = performance.now() + 600; }
};
input.onStickFree = (x, y, dt) => turn(Math.abs(x) > 0.5 ? -x * 1.6 * dt : 0, Math.abs(y) > 0.5 ? 1 + y * 0.9 * dt : 1);
input.onEmpty = (ratio, dAng) => turn(-dAng, ratio);
input.onButton = (i, p, hand) => { if (i === 4 || i === 5) { app.wristOn = app.wristOn === hand ? null : hand; } };

// ---- placing in passthrough ----------------------------------------------------------------------------------------
function startPlacing(auto = false) {
  if (state.mode !== 'ar') { homeStage(); fitStage(); if (state.mode === 'desktop') frameCamera(); return; }
  placement.release(); state.placing = { auto, since: performance.now(), armed: false }; input.suspended = true;
}
function placeAt(point, frame, ref) {
  const head = viewer(new THREE.Vector3());
  stage.position.copy(point); faceViewer(point, head, stage.quaternion);
  state.placing = null; input.suspended = false; reticle.visible = false; toast.visible = false; fitStage();
  placement.pin(frame, ref, stage.position, stage.quaternion);
}
function updatePlacing(frame, ref) {
  const pl = state.placing, head = viewer(new THREE.Vector3()), fwd = camera.getWorldDirection(new THREE.Vector3());
  placement.readPlanes(frame, ref);
  const life = state.size === 'life';
  if (pl.auto && !life) {
    const t = placement.findTable(head, fwd);
    if (t) { placeAt(t.point, frame, ref); app.placedOn = 'table'; return; }
    if (performance.now() - pl.since < 1500) { stage.visible = false; return; }
    pl.auto = false;
  }
  stage.visible = true;
  // Follow the first pointer that hits a real surface; otherwise float in front of the viewer.
  let hit = null, any = false, press = false;
  for (const s of input.xr) { if (!s.p.active) continue; any = true; hit ??= placement.cast(frame, ref, s); if (s.p.isDown && !s.p.wasPlacing) press = pl.armed; s.p.wasPlacing = s.p.isDown; }
  if (!input.xr.some(s => s.p.isDown)) pl.armed = true;
  const point = hit && Math.abs(hit.normal.y) > 0.8 ? hit.point : v2.copy(head).addScaledVector(fwd.setY(0).normalize(), life ? 3 : 0.7).setY(life ? 0 : Math.max(0.3, head.y - 0.5)).clone();
  stage.position.lerp(point, 0.35); faceViewer(stage.position, head, stage.quaternion); dock();
  reticle.visible = !!hit; if (hit) reticle.position.copy(hit.point).y += 0.002;
  toast.visible = true; toast.set(hit ? 'Pinch or pull the trigger to place the model here' : 'Point at a table or the floor,\nthen pinch or pull the trigger');
  toast.world.copy(head).addScaledVector(camera.getWorldDirection(v1), 0.9).y -= 0.12;
  if (press || (!any && performance.now() - pl.since > 4000)) { placeAt(stage.position.clone(), frame, ref); app.placedOn = hit ? 'surface' : 'air'; }
}

// ---- entering and leaving XR ---------------------------------------------------------------------------------------
async function enter(kind) {
  if (!navigator.xr) return;
  const init = { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'plane-detection', 'hit-test', 'anchors', 'bounded-floor'] };
  let session;
  try { session = await navigator.xr.requestSession(kind, init); } catch (e) { document.getElementById('hint').textContent = 'Could not start: ' + (e?.message ?? e); return; }
  state.mode = kind === 'immersive-ar' ? 'ar' : 'vr'; document.body.classList.add('xr'); controls.enabled = false;
  renderer.xr.setFoveation?.(1);
  await renderer.xr.setSession(session);
  const ar = state.mode === 'ar';
  lab.visible = !ar; scene.background = ar ? null : BG; renderer.setClearAlpha(ar ? 0 : 1); input.showBodies = !ar; plate.material.opacity = ar ? 0.55 : 0.92;
  if (ar) { placement.start(session); startPlacing(true); } else { homeStage(); fitStage(); }
  session.addEventListener('end', () => {
    state.mode = 'desktop'; state.placing = null; input.suspended = false; document.body.classList.remove('xr'); controls.enabled = true; lab.visible = true; scene.background = BG; renderer.setClearAlpha(1);
    reticle.visible = false; toast.visible = false; wrist.mesh.visible = false; stage.visible = true; plate.material.opacity = 0.92; state.size === 'life' ? setSize('table') : (homeStage(), fitStage()); frameCamera();
  });
}
app.enter = enter;
async function setupBar() {
  const bar = document.getElementById('bar'), hint = document.getElementById('hint');
  const ok = async k => { try { return !!(await navigator.xr?.isSessionSupported(k)); } catch { return false; } };
  const [ar, vr] = await Promise.all([ok('immersive-ar'), ok('immersive-vr')]);
  const btn = (text, kind, primary) => { const b = document.createElement('button'); b.textContent = text; b.id = 'enter-' + kind; if (primary) b.className = 'primary'; b.onclick = () => enter('immersive-' + kind); bar.append(b); };
  if (ar) btn('Enter', 'ar', true);
  if (vr) btn(ar ? 'Virtual lab' : 'Enter', 'vr', !ar);
  if (ar || vr) hint.textContent = ar ? 'Enter places the model on your table.' : 'Enter opens the virtual lab.';
  else hint.textContent = 'Drag an orange handle. Open this page in the Meta Quest browser to step inside.';
}

// ---- wrist menu ------------------------------------------------------------------------------------------------------
function updateWrist() {
  let show = false;
  if (renderer.xr.isPresenting && !state.placing) {
    const head = viewer(new THREE.Vector3());
    for (const s of input.xr) {
      if (!s.p.active) continue;
      const j = s.hand.joints, hand = s.source?.handedness;
      if (s.p.kind === 'hand' && j?.wrist && j['middle-finger-metacarpal'] && j['index-finger-metacarpal'] && j['pinky-finger-metacarpal']) {
        const w = j.wrist.getWorldPosition(new THREE.Vector3()), mid = j['middle-finger-metacarpal'].getWorldPosition(new THREE.Vector3()), a = j['index-finger-metacarpal'].getWorldPosition(new THREE.Vector3()).sub(w), b = j['pinky-finger-metacarpal'].getWorldPosition(new THREE.Vector3()).sub(w);
        const n = a.cross(b).normalize(); if (hand === 'left') n.negate();
        const palm = w.clone().add(mid).multiplyScalar(0.5), toHead = head.clone().sub(palm).normalize();
        if (n.dot(toHead) > 0.72 && !s.pinching) { show = true; wrist.mesh.position.copy(palm).addScaledVector(UP, 0.11).addScaledVector(toHead, 0.03); }
      } else if (s.p.kind === 'controller' && app.wristOn === hand) { show = true; s.grip.getWorldPosition(wrist.mesh.position).addScaledVector(UP, 0.14); }
      if (show) { wrist.mesh.lookAt(head); break; }
    }
  }
  wrist.mesh.visible = show; wrist.target.enabled = show;
}

// ---- the loop ----------------------------------------------------------------------------------------------------------
let last = performance.now(), frames = 0, acc = 0;
function tick(time, frame) {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
  const presenting = renderer.xr.isPresenting, ref = renderer.xr.getReferenceSpace();
  if (!presenting) controls.update();
  if (presenting && frame && ref && state.mode === 'ar') {
    if (state.placing) updatePlacing(frame, ref);
    else {
      if (placement.follow(frame, ref, stage)) dock();
      if (app.pin || (app.pinSoon && now > app.pinSoon)) { app.pin = false; app.pinSoon = 0; placement.pin(frame, ref, stage.position, stage.quaternion); }
    }
  }
  if (!input.suspended) input.update(); else for (const s of input.xr) { input.readSlot(s, presenting); input.drawSlot(s, presenting); }
  controls.enabled = !presenting && !input.mouse.target;
  app.current?.update?.(dt);
  updateWrist(); panel.update(); wrist.update(); about.update();
  if (presenting && state.size === 'life' && (frames & 31) === 0) dock();
  updateLabels(presenting ? renderer.xr.getCamera() : camera, presenting ? 0.026 : 0.019);
  renderer.render(scene, camera);
  app.ticks = (app.ticks ?? 0) + 1; frames++; acc += dt;
  if (acc >= 1) { const s = `${Math.round(frames / acc)} fps · ${renderer.info.render.calls} draw calls · solver ${SOLVER_VERSION.split('+')[0]}`; if (s !== stats) { stats = s; if (!state.demo) panel.refresh(); } frames = 0; acc = 0; }
}
addEventListener('keydown', e => { if (e.key === 'd' || e.key === 'D') setDemo(!state.demo); });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

await loadFonts();
document.body.classList.toggle('demo', state.demo); if (state.demo) document.body.classList.add('quiet');
homeStage(); setScene(state.scene); buildAbout(); frameCamera(); setupBar();
renderer.setAnimationLoop(tick);
app.ready = true; app.setScene = setScene; app.setSize = setSize; app.setDemo = setDemo; app.panel = panel; app.placement = placement; app.frameCamera = frameCamera;
// Small helpers used by the automated tests (and handy in the browser console).
app.THREE = THREE; app.labels = () => labelLayer.children.filter(l => l.visible && l.textValue != null).map(l => l.textValue);
app.screenOf = (world) => { const p = world.clone().project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; };
app.panelSpot = (pan, test, fx = 0.5) => { pan.update(); const it = pan.items.find(i => i.rect && test(i)); if (!it) return null; const u = (it.rect.x + it.rect.w * fx) / pan.w, v = 1 - (it.rect.y + it.rect.h / 2) / pan.hpx; return pan.mesh.localToWorld(new THREE.Vector3(u - 0.5, v - 0.5, 0)); };
app.wrist = wrist; app.about = about; app.input = input;
if ('serviceWorker' in navigator && location.protocol === 'https:' && !navigator.webdriver) navigator.serviceWorker.register('sw.js').catch(() => {});
