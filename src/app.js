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

export const VERSION = '0.3.1';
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
// Draw the headset picture at 1.5 times the default size (sharper lines and text); ?sharp=1 turns it down if a headset struggles.
renderer.xr.setFramebufferScaleFactor(Math.min(2, Math.max(0.8, Number(params.get('sharp')) || 1.5)));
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
const panel = new Panel({ width: 0.46, title: 'Nodal XR' }), wrist = new Panel({ width: 0.24, ppm: 2500 }), about = new Panel({ width: 0.46, title: 'About Nodal XR' }), tips = new Panel({ width: 0.42, title: 'How to use it' });
for (const p of [panel, wrist, about, tips]) { scene.add(p.mesh); input.add(p.target); input.pokes.add(p); p.onChange = () => { panel.refresh(); wrist.refresh(); panel.urgent = wrist.urgent = true; }; }
wrist.mesh.visible = false; about.mesh.visible = false;
const toast = new Label({ size: 1.3, accent: 0x2563eb }); toast.visible = false; labelLayer.add(toast);
let toastUntil = 0;
const statsLabel = new Label({ plain: true, size: 0.62 }); labelLayer.add(statsLabel);
const finder = new Label({ size: 1.2, accent: 0xf97316 }); finder.visible = false; labelLayer.add(finder);   // "the model is behind you": shown when the model has been out of sight for a while   // frames per second, under the panel (not in photo mode)
/** A short message in front of the viewer. */
function say(text, seconds = 5) { toast.set(text); toast.visible = true; toastUntil = performance.now() + seconds * 1000; }
state.tips = false; state.used = {};      // the guide card opens when a headset session starts; on the desktop the bar at the bottom is enough
const sizeCards = k => { for (const p of [panel, about, tips]) p.setScale(k); };

function setScene(id) {
  const def = SCENES.find(s => s.id === id) ?? SCENES[0];
  if (app.current) { app.current.dispose?.(); input.clear('scene'); for (const l of app.sceneLabels) l.dispose(); model.clear(); }
  state.scene = def.id; app.sceneLabels = []; app.hooks = [];
  const root = new THREE.Group(); model.add(root);
  const ctx = {
    app, root, state, input, panel,
    label: o => { const l = new Label(o); labelLayer.add(l); app.sceneLabels.push(l); return l; },
    target: t => input.add({ group: 'scene', ...t }),
    changed: () => { panel.refresh(); },
    /** Run something every frame while this scene is shown: fn(seconds since the scene started, dt). */
    onFrame: fn => app.hooks.push(fn),
    /** Throw away what the scene has drawn so far (to rebuild it in another configuration). */
    reset: () => { input.clear('scene'); for (const l of app.sceneLabels) l.dispose(); app.sceneLabels = []; app.hooks = []; root.clear(); },
    /** Tell the app that the scene's size or controls changed. */
    refit: () => { app.bounds = app.current.bounds; buildPanels(); fitStage(); if (state.mode === 'desktop') frameCamera(); },
  };
  app.current = def.create(ctx); app.def = def; app.bounds = app.current.bounds;
  buildPanels(); fitStage(); if (state.demo) app.current.demo?.();
  if (state.mode === 'desktop') frameCamera();
}
const sceneTabs = () => SCENES.map(s => ({ value: s.id, label: s.menu }));
const pick = id => queueMicrotask(() => setScene(id));
const TIPS = {
  scene: h => SCENES[h?.i ?? 0]?.about,
  size: h => (h?.i ? 'Life-size: the structure at its real size, standing on the floor. Walk around it.' : 'Tabletop: a small model on the table in front of you.'),
  look: h => ['See-through: the members turn to glass, so the diagrams and the deflected shape behind them stay visible.', 'Photo mode: hides hints and the frame counter for clean pictures and recordings.'][h?.i ?? 0],
  model: h => ['Bring the model in front of you, at its normal size. Use it whenever the model is out of reach or out of sight.', 'Start this scene again from the beginning.'][h?.i ?? 0],
  cards: h => ['Bring both panels back beside you, wherever you left them.', 'About: version, checks against hand calculations, privacy, credit.'][h?.i ?? 0],
};
function buildPanels() {
  panel.items = []; panel.title = 'Nodal XR'; panel.subtitle = () => app.def.hint[0].toUpperCase() + app.def.hint.slice(1);
  panel.hints = () => (inputKind() === 'mouse' ? 'Point at a control to see what it does. Drag the dark bar below to move this panel.' : 'Point at a control to see what it does. Grab the dark bar below to move this panel.');
  const chip = (label, get, set) => ({ label, color: C.accent, get, set });
  panel.heading('1 · Scene').tabs(sceneTabs(), () => state.scene, pick, { cols: 2, h: 58 }).tip(TIPS.scene);
  panel.heading(`2 · ${app.def.title}`);
  app.current.controls?.(panel);
  panel.heading('3 · Model');
  panel.tabs([{ value: 'table', label: 'Tabletop' }, { value: 'life', label: 'Life-size' }], () => state.size, setSize, { h: 54 }).tip(TIPS.size);
  panel.toggles([chip('See-through', () => state.glass, v => setGlass(v)), chip('Photo mode', () => state.demo, v => queueMicrotask(() => setDemo(v)))]).tip(TIPS.look);
  panel.buttons([{ label: 'Bring model here', onClick: () => bringHere() }, { label: 'Reset scene', onClick: () => queueMicrotask(resetScene) }]).tip(TIPS.model);
  panel.button('Find my table', () => findTable()).tip('Puts the model on the real table in front of you. If the headset has not scanned the room yet, it asks to scan it first.').when(() => state.mode === 'ar' && state.size === 'table');
  panel.heading('4 · Panels and help');
  panel.toggle('Guide: how to use it', () => state.tips, v => setTips(v)).tip('Show or hide the “How to use it” card: the basic moves, and things to try in this scene.');
  panel.buttons([{ label: 'Bring panels here', onClick: () => bringCards() }, { label: 'About', on: () => state.about, onClick: () => { state.about = !state.about; about.mesh.visible = state.about; dock(); } }]).tip(TIPS.cards);
  wrist.items = []; wrist.heading('Scene').tabs(sceneTabs(), () => state.scene, pick, { cols: 2, h: 62 });
  wrist.tabs([{ value: 'table', label: 'Tabletop' }, { value: 'life', label: 'Life-size' }], () => state.size, setSize, { h: 58 });
  wrist.buttons([{ label: 'Bring model here', onClick: () => bringHere() }, { label: 'Bring panels here', onClick: () => bringCards() }]);
  wrist.toggles([chip('Guide', () => state.tips, v => setTips(v)), chip('See-through', () => state.glass, v => setGlass(v))]);
  buildTips(); panel.refresh(); wrist.refresh(); panel.urgent = wrist.urgent = true;
}
/** Which kind of pointer is in use right now: 'hand', 'controller' or 'mouse'. */
function inputKind() { if (!renderer.xr.isPresenting) return 'mouse'; return input.xr.some(s => s.p.active && s.p.kind === 'hand') ? 'hand' : 'controller'; }
/** The card for first-time users: how to point, press and grab with what they are holding, and what to try in this scene. */
function buildTips() {
  const kind = inputKind(); tips.kind = kind; tips.items = [];
  tips.subtitle = kind === 'hand' ? 'With your hands' : kind === 'controller' ? 'With the controllers' : 'With the mouse';
  const basics = {
    hand: ['Pinch = touch thumb and index finger together', 'Press a button: point at it and pinch,', '   or touch it with a fingertip', 'Grab: pinch the orange ball, move, let go', 'Move a panel or the model: pinch its dark bar', 'Menu anywhere: look at your palm', 'Resize or turn the model: pinch empty', '   space with both hands and pull or twist'],
    controller: ['Press a button: point at it, pull the trigger', 'Grab: point at the orange ball, hold the', '   trigger, move, let go', 'Move a panel or the model: grab its dark bar', '   (thumbstick: nearer or farther, up or down)', 'Thumbstick alone: turn and resize the model', 'A or X button: bring the model in front of you', 'B or Y button: a small menu at your hand'],
    mouse: ['Click the buttons on the panel', 'Drag the orange ball to move a load', 'Drag a dark bar to move a panel or the model', 'Drag anywhere else to look around', 'Scroll to zoom', 'Open this page in a Meta Quest 3', '   browser to step inside'],
  }[kind];
  tips.heading('The basics').text(() => basics.map(t => (t.startsWith('   ') ? '  ' + t : '•  ' + t)).join('\n'), { size: 24, lines: basics.length, h: 34 });
  tips.heading('Try this').text(() => app.def.steps.map((t, i) => `${i + 1}.  ${t}`).join('\n'), { size: 24, lines: app.def.steps.length, h: 34 });
  tips.button('Got it, hide this', () => setTips(false));
  tips.refresh(); tips.urgent = true;
}
function setTips(on) { state.tips = on; tips.mesh.visible = on && !state.demo; dock(); panel.refresh(); wrist.refresh(); }
function buildAbout() {
  const rows = runBenchmarks(), pass = rows.filter(r => r.error < 1e-6).length;
  about.items = [];
  about.text(() => `Version ${VERSION} · free and open source (MIT)`, { size: 26 });
  about.text(() => 'Structural behavior you can see and handle:\nloads, deflections, internal forces,\ninfluence lines and steel shapes.', { size: 26, lines: 3, h: 38, color: C.muted });
  about.heading('Solver').text(() => `Nodal ${SOLVER_VERSION.split('+')[0]} direct stiffness solver\n${pass} of ${rows.length} hand-calculation checks pass`, { size: 26, lines: 2, h: 38 });
  about.heading('Privacy').text(() => 'No accounts, no tracking, no data collected.\nWorks offline once loaded.', { size: 26, lines: 2, h: 38 });
  about.heading('Credit').text(() => 'Built by Sam Smith at K-State\n(email me for feedback: samsmith@ksu.edu)', { size: 26, lines: 2, h: 38 });
  about.text(() => 'github.com/hse95/nodal-xr', { size: 24, color: C.accent });
  about.button('Close', () => { state.about = false; about.mesh.visible = false; dock(); panel.refresh(); });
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
  panel.mesh.visible = !(state.demo && state.mode === 'desktop'); tips.mesh.visible = state.tips && !state.demo;
  app.plate = { w, d }; applyGlass(); dock();
}
function viewer(out = v1) { return camera.getWorldPosition(out); }
/**
 * Decide where the two cards go: the options on the left, "How to use it" on the right.
 * On the desktop they stand beside the model. In a headset they stay within reach of the viewer, on either side of
 * the model when it is close and in view, otherwise on either side of where the viewer is looking.
 */
const goal = { panel: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, tips: { p: new THREE.Vector3(), q: new THREE.Quaternion() } };
function dock(snap = false, force = false) {
  panel.update(); about.update(); tips.update();
  const head = viewer(new THREE.Vector3()), ph = panel.heightM ?? 0.3, th = tips.heightM ?? 0.3, xr = renderer.xr.isPresenting;
  // A card the user has moved by its bar stays exactly where they put it.
  const free = card => !card.placed, P = goal.panel, T = goal.tips;
  if (!xr) {
    const x = app.plate.w / 2 + 0.06;
    if (free(panel)) { P.p.set(-x - panel.widthM / 2, ph / 2 + 0.03, app.plate.d / 2 * 0.2).applyQuaternion(stage.quaternion).add(stage.position); faceCard(P, head, -0.2); }
    if (free(tips)) { T.p.set(x + tips.widthM / 2, th / 2 + 0.03, app.plate.d / 2 * 0.2).applyQuaternion(stage.quaternion).add(stage.position); faceCard(T, head, -0.2); }
    snap = true;
  } else {
    const gaze = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), to = new THREE.Vector3().copy(stage.position).sub(head).setY(0), dist = to.length(); to.normalize();
    const front = dist > 0.2 && dist < 2.2 && to.dot(gaze) > 0.3 ? to : gaze, A = 0.96, R = 0.68;      // 55 degrees to each side, within arm's reach
    const put = (g, a, h) => { g.p.copy(front).applyAxisAngle(UP, a).multiplyScalar(R).add(head); g.p.y = Math.max(0.25 + h / 2, head.y - 0.26); faceCard(g, head); };
    // Cards that are already within reach and in sight stay where they are (a card must not slide away from under a pointer
    // because a button on it was pressed); they are laid out afresh when the model is placed or the viewer has moved on.
    const near = g => { const d = v2.copy(g.p).sub(head); return d.length() < 1.15 && d.setY(0).normalize().dot(gaze) > 0.2; };
    const lead = free(panel) ? P : T;
    if (force || snap || app.snap || !app.docked || !near(lead)) { if (free(panel)) put(P, A, ph); if (free(tips)) put(T, -A, th); app.docked = { head: head.clone(), at: performance.now(), away: 0 }; }
    else { if (free(panel)) { P.p.y = Math.max(0.25 + ph / 2, P.p.y); faceCard(P, head); } if (free(tips)) { T.p.y = Math.max(0.25 + th / 2, T.p.y); faceCard(T, head); } }
  }
  if (snap || app.snap) { app.snap = false; settle(1); }
  panel.target.enabled = panel.mesh.visible && !state.about; tips.target.enabled = tips.mesh.visible;
}
/** Turn a card toward the viewer (tilt given, or tilted back so that it faces the eyes). */
function faceCard(g, head, tilt) { const yaw = Math.atan2(head.x - g.p.x, head.z - g.p.z); g.q.setFromEuler(new THREE.Euler(tilt ?? -Math.atan2(head.y - g.p.y, Math.hypot(head.x - g.p.x, head.z - g.p.z)) * 0.8, yaw, 0, 'YXZ')); }
/** Move the cards toward where they should be (k = 1: at once). */
function settle(k) {
  panel.mesh.position.lerp(goal.panel.p, k); panel.mesh.quaternion.slerp(goal.panel.q, k); tips.mesh.position.lerp(goal.tips.p, k); tips.mesh.quaternion.slerp(goal.tips.q, k);
  about.mesh.position.copy(panel.mesh.position).add(v2.set(0, 0, 0.012).applyQuaternion(panel.mesh.quaternion)); about.mesh.position.y += ((about.heightM ?? 0.3) - (panel.heightM ?? 0.3)) / 2; about.mesh.quaternion.copy(panel.mesh.quaternion); about.mesh.renderOrder = 12;
  statsLabel.world.copy(panel.mesh.position).add(v2.set(0, -(panel.heightM ?? 0.3) / 2 - 0.062, 0).applyQuaternion(panel.mesh.quaternion));
  for (const g of grips) { g.bar.visible = g.card.mesh.visible; g.target.enabled = g.bar.visible; g.bar.position.copy(g.card.mesh.position).add(v2.set(0, -(g.card.heightM ?? 0.3) / 2 - GRIP_GAP, 0).applyQuaternion(g.card.mesh.quaternion)); g.bar.quaternion.copy(g.card.mesh.quaternion); }
}
// ---- moving the cards ---------------------------------------------------------------------------------------------------
// Under each card is a dark bar, like the one in front of the model. Grab it and the card goes where the hand or the ray goes,
// turned toward the viewer. It then stays there, until "Bring panels here" lays the cards out beside the viewer again.
const GRIP_GAP = 0.024;
const grips = [[panel, goal.panel], [tips, goal.tips]].map(([card, g]) => {
  const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.13, 6, 16).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.5 })); scene.add(bar);
  const grip = { card, bar, held: false, near: false, dist: 0.7 };
  grip.target = input.add({
    object: bar, priority: 6, nearRadius: 0.06, cursor: 'grab', name: 'card', grab: () => bar.getWorldPosition(new THREE.Vector3()),
    hover(on) { bar.material.color.set(on || grip.held ? 0x2563eb : 0x2b303a); bar.scale.setScalar(on || grip.held ? 1.25 : 1); },
    down(p) {
      const at = bar.getWorldPosition(new THREE.Vector3()); grip.held = true; grip.near = p.mode === 'near';
      grip.dist = p.ray.origin.distanceTo(at); controls.enabled = false; return true;
    },
    move(p) {
      const at = grip.near ? v1.copy(p.nearPoint) : p.ray.at(grip.dist, v1);
      // The bar goes to the hand or the ray; the card stands above it, turned toward the viewer.
      const head = viewer(new THREE.Vector3()), up = (card.heightM ?? 0.3) / 2 + GRIP_GAP, tilt = renderer.xr.isPresenting ? undefined : -0.2;
      g.p.copy(at).y += up; faceCard(g, head, tilt); g.p.copy(at).add(v2.set(0, up, 0).applyQuaternion(g.q)); card.placed = true;
      card.mesh.position.copy(g.p); card.mesh.quaternion.copy(g.q); settle(0);
    },
    // Thumbstick while holding a card with the ray: push it away or pull it closer.
    axis(x, y, dt) { if (grip.held && !grip.near) grip.dist = THREE.MathUtils.clamp(grip.dist * (1 + y * 1.4 * dt), 0.25, 5); },
    up() { grip.held = false; controls.enabled = true; bar.material.color.set(0x2b303a); bar.scale.setScalar(1); panel.target.enabled = panel.mesh.visible && !state.about; },
  });
  return grip;
});
/** Lay the cards out beside the viewer again, wherever they were left. */
function bringCards() { panel.placed = tips.placed = false; dock(false, true); }
/**
 * In a headset: if the model has been out of sight for a few seconds, say where it is and how to bring it back.
 * The model stays where it was put (that is the point of putting it on a table), so a viewer who has turned or walked
 * away needs a way to find it again without knowing the app.
 */
function findModel(now, dt, presenting) {
  if (!presenting || state.placing || app.seat || app.bring || input.xr.some(s => s.p.active && s.p.isDown)) { app.lost = 0; finder.visible = false; return; }
  const cam = renderer.xr.getCamera(), head = cam.getWorldPosition(new THREE.Vector3()), look = cam.getWorldDirection(new THREE.Vector3()), life = state.size === 'life';
  const center = new THREE.Vector3(0, app.bounds.h * app.ft * 0.5, 0).applyQuaternion(stage.quaternion).add(stage.position), to = center.clone().sub(head), dist = to.length(); to.normalize();
  const cos = to.dot(look), out = life ? cos < -0.2 || dist > 14 : cos < (finder.visible ? 0.5 : 0.2) || dist > 3;        // tabletop: more than about 80 degrees off, or more than 3 m away
  app.lost = out ? (app.lost ?? 0) + dt : 0;
  if (app.lost < 3) { finder.visible = false; return; }
  const flat = to.clone().setY(0).normalize(), g = look.clone().setY(0).normalize(), side = g.x * flat.z - g.z * flat.x, ahead = flat.dot(g);
  const where = ahead < -0.5 ? 'behind you' : ahead > 0.85 ? (to.y < -0.3 ? 'below where you are looking' : dist > 3 ? 'straight ahead' : 'above where you are looking') : side > 0 ? 'to your right' : 'to your left';
  const far = dist > 2 ? `, about ${dist.toFixed(0)} m away` : '';
  finder.set(`The model is ${where}${far}\n${inputKind() === 'hand' ? 'To bring it here: look at your palm and press “Bring model here”' : 'To bring it here: press A or X, or “Bring model here” on the panel'}`);
  finder.visible = true; finder.world.copy(head).addScaledVector(look, 0.9).y -= 0.14;
}
/** In a headset: has the viewer walked away from the cards, or turned so that the options are out of sight? Then lay them out again. */
function keepInReach(now, dt) {
  const d = app.docked; if (!d || (panel.placed && tips.placed)) return;
  if (input.xr.some(s => s.p.active && (s.p.isDown || s.p.hover === panel.target || s.p.hover === tips.target))) { d.away = 0; return; }
  const lead = panel.placed ? goal.tips : goal.panel;
  const head = viewer(v1), gaze = camera.getWorldDirection(v2).setY(0).normalize(), toCard = new THREE.Vector3().copy(lead.p).sub(head).setY(0).normalize();
  d.away = toCard.dot(gaze) < 0.1 ? d.away + dt : 0;                   // more than about 85 degrees off to the side or behind
  if ((head.distanceTo(d.head) > 0.45 && now - d.at > 1200) || d.away > 2) dock(false, true);
}
function frameCamera() {
  const b = app.bounds, k = app.ft, h = Math.max(b.h * k, (panel.heightM ?? 0) * 0.92), both = tips.mesh.visible, w = b.w * k + (panel.widthM + 0.14) * (both ? 2 : 1), cx = both ? 0 : -(panel.widthM + 0.07) / 2;
  const center = new THREE.Vector3(state.demo ? 0 : cx, h * (state.demo ? 0.5 : 0.4), 0).applyQuaternion(stage.quaternion).add(stage.position);
  const fov = THREE.MathUtils.degToRad(camera.fov), dist = Math.max(h * (state.demo ? 1.3 : 1.62) / (2 * Math.tan(fov / 2)), (state.demo ? b.w * k * 1.2 : w * 1.12) / (2 * Math.tan(fov / 2) * camera.aspect));
  const dir = state.demo ? new THREE.Vector3(0.34, 0.24, 1).normalize() : new THREE.Vector3(0.1, 0.24, 1).normalize();
  controls.target.copy(center); camera.position.copy(center).addScaledVector(dir.applyQuaternion(stage.quaternion), dist); controls.update(); dock();
}
function homeStage() {
  const life = state.size === 'life';
  lab.updateMatrixWorld(); stage.position.set(0, life ? 0 : app.tableH ?? TABLE_H, life ? -(app.bounds.w * FT * 0.35 + 2.2) : TABLE_Z).applyMatrix4(lab.matrixWorld); stage.quaternion.copy(lab.quaternion);
  lab.userData.table.visible = !life; lab.userData.grid.visible = true;
}
/**
 * The virtual lab is laid out around the viewer: the table 0.75 m in front of where they stand and look when they
 * come in, and at a height that suits them (a bench when standing, a desk when sitting). No argument: back to the desktop layout.
 */
function seatLab(head, gaze) {
  const table = lab.userData.table;
  if (!head) { lab.position.set(0, 0, 0); lab.rotation.y = 0; app.tableH = TABLE_H; }
  else { lab.position.set(head.x, 0, head.z); lab.rotation.y = Math.atan2(-gaze.x, -gaze.z); app.tableH = THREE.MathUtils.clamp(head.y - 0.62, 0.7, 1.0); }
  table.scale.y = app.tableH / TABLE_H; homeStage(); fitStage();
}
function setSize(size) {
  if (size === state.size) return;
  if (size === 'life') app.tablePose = { p: stage.position.clone(), q: stage.quaternion.clone() };
  state.size = size; placement.release();
  if (state.mode === 'ar') {
    // Back to the tabletop model: it returns to its old spot only if the viewer is still standing at it. Otherwise it comes to the viewer.
    const head = viewer(new THREE.Vector3()), old = size === 'table' && app.tablePose, d = old && v2.copy(old.p).sub(head).setY(0), nearBy = old && d.length() < 1.5 && d.normalize().dot(camera.getWorldDirection(v1).setY(0).normalize()) > 0.3;
    if (nearBy) { stage.position.copy(old.p); stage.quaternion.copy(old.q); app.pin = true; } else app.bring = true;
  } else if (state.mode === 'vr') { toast.visible = false; app.seat = true; }      // laid out around the viewer on the next frame
  else homeStage();
  app.current.resized?.(); fitStage(); if (state.mode === 'desktop') frameCamera();
  panel.refresh(); wrist.refresh();
}
/** Start the current scene again from the beginning, at its normal size. */
function resetScene() { state.zoom = 1; setScene(state.scene); buildPanels(); if (state.mode === 'desktop') frameCamera(); }
/**
 * See-through structure: the members (and the steel shapes) are drawn like glass, so that what is behind or inside them
 * (the deflected axis, a diagram on the far side, the other flange) stays visible.
 */
function setGlass(on) { state.glass = !!on; applyGlass(); panel.refresh(); wrist.refresh(); }
function applyGlass() {
  model.traverse(o => {
    const m = o.isMesh && o.material; if (!m?.userData?.structure) return;
    m.userData.solid ??= { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite };
    const was = m.transparent, g = state.glass, base = m.userData.solid;
    m.opacity = g ? Math.min(base.opacity, 0.3) : base.opacity; m.transparent = g || base.transparent; m.depthWrite = g ? false : base.depthWrite;
    if (was !== m.transparent) m.needsUpdate = true;
    o.renderOrder = g ? 1 : 0;
  });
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
  // Thumbstick (or mouse wheel) while holding the bar with the ray: raise or lower the model, to set it on a real table by eye.
  axis(x, y, dt, p) { if (!p?.isDown || p.mode === 'near') return; const dy = THREE.MathUtils.clamp(stage.position.y + y * 0.3 * dt, 0, 2.2) - stage.position.y; stage.position.y += dy; grabOffset.y += dy; dock(); },
  up() { controls.enabled = true; app.pin = state.mode === 'ar'; },
});
const turn = (dYaw, scale) => {
  if (!Number.isFinite(dYaw) || !Number.isFinite(scale) || scale <= 0) return;
  stage.quaternion.premultiply(q1.setFromAxisAngle(UP, dYaw));
  if (scale !== 1 && state.size === 'table') { state.zoom = THREE.MathUtils.clamp(state.zoom * scale, 0.45, 2.6); fitStage(); } else dock();
  if (state.mode === 'ar') { placement.release(); app.pinSoon = performance.now() + 600; }
};
input.onStickFree = (x, y, dt) => turn(Math.abs(x) > 0.5 ? -x * 1.6 * dt : 0, Math.abs(y) > 0.5 ? 1 + y * 0.9 * dt : 1);
input.onEmpty = (ratio, dAng) => turn(-dAng, ratio);
input.onButton = (i, p, hand) => { if (i === 5) app.wristOn = app.wristOn === hand ? null : hand; else if (i === 4) bringHere(); };
input.onUse = t => { state.used[t.name ?? 'x'] = true; };

// ---- placing in passthrough -------------------------------------------------------------------------------------------
// The model is never hidden and never waits for a confirmation. It starts in front of the viewer at table height;
// if the headset knows of a table within reach, it moves onto it. "Bring model here" puts it where the viewer looks.
const spotInFront = (head, fwd, life) => v2.copy(head).addScaledVector(fwd.clone().setY(0).normalize(), life ? app.bounds.w * FT * 0.35 + 2.2 : 0.75).setY(life ? 0 : THREE.MathUtils.clamp(head.y - 0.55, 0.55, 1.1)).clone();
function startPlacing() { placement.release(); state.placing = { since: 0 }; stage.visible = true; }
function placeAt(point, frame, ref, on) {
  const head = viewer(new THREE.Vector3());
  stage.position.copy(point); faceViewer(point, head, stage.quaternion); stage.visible = true;
  state.placing = null; app.placedOn = on; fitStage(); dock(false, true);
  placement.pin(frame, ref, stage.position, stage.quaternion);
  if (!state.demo) greet(state.size === 'life' ? 'Life-size: the structure stands on the floor in front of you' : on === 'table' ? 'The model is on the table in front of you' : on === 'surface' ? 'The model is where you were looking' : 'The model is in front of you');
}
/** A message above the model. In the first seconds of a session it also says where the two cards are. */
function greet(text) { const first = performance.now() - (app.began ?? 0) < 6000; say(text + (first ? '\nOptions are on your left, a short guide on your right' : ''), first ? 9 : 4); }
/**
 * The first seconds in passthrough. The model is put in front of the viewer on the first frame and stays there (it
 * does not trail the head). For two seconds the app watches for a table the headset knows about, in front of where
 * the viewer stood, and moves the model onto it. Then the spot is pinned to the room.
 */
function updatePlacing(frame, ref) {
  const pl = state.placing, life = state.size === 'life';
  placement.readPlanes(frame, ref); stage.visible = true;
  if (!pl.since) {
    pl.since = performance.now(); pl.head = viewer(new THREE.Vector3()); pl.fwd = camera.getWorldDirection(new THREE.Vector3()); pl.front = spotInFront(pl.head, pl.fwd, life);
    stage.position.copy(pl.front); faceViewer(pl.front, pl.head, stage.quaternion); fitStage(); dock(true, true);
    if (!state.demo) greet(life ? 'Life-size: the structure stands on the floor in front of you' : 'The model is in front of you');
  }
  const untouched = stage.position.distanceTo(pl.front) < 0.01;          // not dragged away by its bar in the meantime
  if (!life && untouched) {
    const t = placement.findTable(pl.head, pl.fwd), reach = t && Math.hypot(t.point.x - pl.head.x, t.point.z - pl.head.z);
    // Only a surface that is in front, within reach and at a sensible height counts as "the table in front of you".
    const ok = t && reach < 1.5 && reach > 0.25 && t.point.y > 0.4 && t.point.y < pl.head.y - 0.25 && v2.copy(t.point).sub(pl.head).setY(0).normalize().dot(v1.copy(pl.fwd).setY(0).normalize()) > 0.5;
    if (ok) { placeAt(t.point, frame, ref, 'table'); return; }
  }
  if (performance.now() - pl.since > 2000) { state.placing = null; app.placedOn = 'air'; if (!input.xr.some(q => q.p.isDown)) placement.pin(frame, ref, stage.position, stage.quaternion); }
}
/**
 * "Find my table": put the tabletop model on the real table in front of the viewer. This needs the headset's room scan.
 * If there is none yet, the headset is asked to make one (the Quest browser can start Space Setup from here); the model
 * then goes onto the table as soon as the headset reports it.
 */
function findTable() {
  if (state.mode !== 'ar') { say('“Find my table” works after “Start on my table”,\nwhere you see your own room', 5); return; }
  if (state.size !== 'table') setSize('table');
  app.tableWatch = { until: performance.now() + 180000, asked: false };
}
function watchTable(frame, ref, now) {
  const w = app.tableWatch; if (!w || app.bring) return; if (now > w.until || state.size !== 'table') { app.tableWatch = null; return; }
  placement.readPlanes(frame, ref);
  const head = viewer(new THREE.Vector3()), fwd = camera.getWorldDirection(new THREE.Vector3());
  const t = placement.findTable(head, fwd), reach = t && Math.hypot(t.point.x - head.x, t.point.z - head.z);
  const ok = t && reach < 2.2 && reach > 0.2 && t.point.y > 0.4 && t.point.y < head.y - 0.2 && v2.copy(t.point).sub(head).setY(0).normalize().dot(v1.copy(fwd).setY(0).normalize()) > 0.3;
  if (ok) { app.tableWatch = null; placeAt(t.point, frame, ref, 'table'); return; }
  if (w.asked) return;
  w.asked = true;
  const session = renderer.xr.getSession(), none = !placement.planes.length;
  if (none && session?.initiateRoomCapture) { try { Promise.resolve(session.initiateRoomCapture()).catch(() => {}); } catch { /* not allowed now */ } say('Scan the room with the headset.\nAfterwards the model goes on the table in front of you', 10); }
  else if (none) say('The headset has no room scan yet (Settings, Space Setup).\nFor now: grab the dark bar in front of the model and set it on the table', 12);
  else { app.tableWatch = null; say('No table found in front of you.\nStand at the table, look at it, and press “Find my table” again', 9); }
}
/**
 * A last line of defense. Whatever happens to the tracking (the headset is taken off, hands appear at the same point,
 * a pose comes back empty), the model and the cards must end up somewhere real. If any number that places them is not
 * a number, everything goes back to a known state and the model is brought in front of the viewer.
 */
const finite = (...xs) => xs.every(Number.isFinite);
function sane() {
  let bad = false;
  if (!finite(state.zoom) || state.zoom < 0.2 || state.zoom > 4) { state.zoom = 1; bad = true; }
  const p = stage.position, q = stage.quaternion;
  if (!finite(p.x, p.y, p.z, q.x, q.y, q.z, q.w) || Math.abs(q.lengthSq() - 1) > 0.05) { q.identity(); if (!finite(p.x, p.y, p.z)) p.set(0, 0.9, -0.75); bad = true; }
  for (const [card, g] of [[panel, goal.panel], [tips, goal.tips]]) {
    const m = card.mesh;
    if (!finite(g.p.x, g.p.y, g.p.z, g.q.x, g.q.y, g.q.z, g.q.w, m.position.x, m.position.y, m.position.z, m.quaternion.w)) { g.p.set(0, 1.2, -0.6); g.q.identity(); m.position.copy(g.p); m.quaternion.identity(); card.placed = false; app.snap = true; bad = true; }
  }
  if (!bad) return;
  placement.release(); app.fixed = (app.fixed ?? 0) + 1;
  if (state.mode === 'ar') app.bring = true; else if (state.mode === 'vr') app.seat = true; else { homeStage(); }
  fitStage(); dock(true, true);
}
/**
 * The headset was taken off and put back on (or the system menu was open). Hands at the headset must not count as a
 * gesture, anything held is let go, and if the tabletop model is no longer near the viewer it comes to them.
 */
function awayAndBack(back) {
  input.releaseAll(); input.quietUntil = performance.now() + (back ? 2000 : 1e9);
  if (back) app.returned = performance.now();
}
function afterReturn() {
  app.returned = 0; if (state.placing || app.seat) return;
  const head = viewer(new THREE.Vector3()), d = Math.hypot(stage.position.x - head.x, stage.position.z - head.z);
  if (state.size === 'table' && !(d < 2.5)) { if (state.mode === 'ar') app.bring = true; else app.seat = true; }
  dock(false, true);
}
/** Put the model where the viewer is looking (a real surface if the headset can see one), or straight in front. */
function bringHere() {
  state.zoom = 1;                                  // also back to its normal size, whatever it was turned or stretched to
  if (state.mode === 'ar') { app.bring = true; return; }
  if (state.mode === 'vr') { app.seat = true; return; }
  homeStage(); fitStage(); frameCamera();
}
function bringNow(frame, ref) {
  const head = viewer(new THREE.Vector3()), fwd = camera.getWorldDirection(new THREE.Vector3()), life = state.size === 'life';
  placement.readPlanes(frame, ref);
  // A surface counts only if it faces up, is close, and is at a height that makes sense: the floor for life-size, between knee and chest for the tabletop model
  // (never a wall, a ceiling or a high shelf, where the model would be out of sight).
  const hit = placement.look(frame, ref, head, fwd), ok = hit && hit.normal.y > 0.8 && hit.point.distanceTo(head) < (life ? 8 : 2.2) && (life ? hit.point.y < 0.3 : hit.point.y > 0.35 && hit.point.y < head.y - 0.2);
  placeAt(ok ? hit.point : spotInFront(head, fwd, life), frame, ref, ok ? 'surface' : 'air');
}

// ---- entering and leaving XR ---------------------------------------------------------------------------------------
async function enter(kind) {
  if (!navigator.xr) return;
  const init = { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'plane-detection', 'hit-test', 'anchors', 'bounded-floor'] };
  let session;
  try { session = await navigator.xr.requestSession(kind, init); } catch (e) { document.getElementById('hint').textContent = 'Could not start: ' + (e?.message ?? e); return; }
  state.mode = kind === 'immersive-ar' ? 'ar' : 'vr'; document.body.classList.add('xr'); controls.enabled = false;
  renderer.xr.setFoveation?.(0);          // full resolution out to the edges
  await renderer.xr.setSession(session);
  const ar = state.mode === 'ar';
  lab.visible = !ar; scene.background = ar ? null : BG; renderer.setClearAlpha(ar ? 0 : 1); input.showBodies = !ar; plate.material.opacity = ar ? 0.55 : 0.92;
  session.addEventListener('visibilitychange', () => awayAndBack(session.visibilityState === 'visible'));
  // The headset moved its origin (a recenter, or tracking found itself again): check where the model is now.
  renderer.xr.getReferenceSpace()?.addEventListener?.('reset', () => { app.returned = performance.now(); });
  input.quietUntil = 0; app.returned = 0;
  panel.placed = tips.placed = false; app.tableWatch = null; app.snap = true; app.slow = 0; app.fov = 0; app.began = performance.now(); app.seat = !ar; app.lost = 0; toast.visible = false; finder.visible = false;
  if (ar) { placement.start(session); startPlacing(); } else { homeStage(); fitStage(); }
  state.tips = !state.demo; sizeCards(1); buildPanels(); setTips(state.tips);
  session.addEventListener('end', () => {
    state.mode = 'desktop'; state.placing = null; document.body.classList.remove('xr'); controls.enabled = true; lab.visible = true; scene.background = BG; renderer.setClearAlpha(1);
    reticle.visible = false; toast.visible = false; finder.visible = false; wrist.mesh.visible = false; stage.visible = true; plate.material.opacity = 0.92; app.seat = false; state.tips = false; panel.placed = tips.placed = false; sizeCards(0.72); seatLab(); if (state.size === 'life') setSize('table'); buildPanels(); setTips(false); frameCamera();
  });
}
app.enter = enter;
async function setupBar() {
  const bar = document.getElementById('bar'), hint = document.getElementById('hint');
  const ok = async k => { try { return !!(await navigator.xr?.isSessionSupported(k)); } catch { return false; } };
  const [ar, vr] = await Promise.all([ok('immersive-ar'), ok('immersive-vr')]);
  const btn = (text, sub, kind, primary) => { const b = document.createElement('button'), small = document.createElement('small'); b.textContent = text; small.textContent = sub; b.append(small); b.id = 'enter-' + kind; if (primary) b.className = 'primary'; b.onclick = () => enter('immersive-' + kind); bar.insertBefore(b, hint); };
  if (ar) btn('Start on my table', 'Mixed reality: you still see your room', 'ar', true);
  if (vr) btn('Start in the virtual lab', 'Virtual reality: a clean, empty room', 'vr', !ar);
  bar.classList.toggle('plain', !(ar || vr));
  hint.textContent = ar || vr ? 'Hands or controllers both work. A short guide appears beside the model when you start.' : 'Drag the orange ball to move the load. Drag elsewhere to look around. Open this page in the Meta Quest browser to step inside.';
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
  // The camera only carries the headset's pose once a frame has been drawn in the session, so nothing is placed before that.
  app.xrTicks = presenting ? (app.xrTicks ?? 0) + 1 : 0; const posed = app.xrTicks > 2;
  if (presenting) { input.head = viewer(app.headNow ??= new THREE.Vector3()); sane(); if (posed && app.returned && now - app.returned > 400) afterReturn(); }
  if (posed && frame && ref && state.mode === 'ar') {
    if (app.bring) { app.bring = false; bringNow(frame, ref); }
    else if (state.placing) updatePlacing(frame, ref);
    else {
      if (placement.follow(frame, ref, stage)) dock();
      watchTable(frame, ref, now);
      if (app.pin || (app.pinSoon && now > app.pinSoon)) { app.pin = false; app.pinSoon = 0; placement.pin(frame, ref, stage.position, stage.quaternion); }
    }
  }
  if (posed && app.seat && state.mode === 'vr') { const head = viewer(new THREE.Vector3()); if (head.y > 0.3) { app.seat = false; app.snap = true; seatLab(head, camera.getWorldDirection(new THREE.Vector3())); dock(true, true); if (!state.demo) greet(state.size === 'life' ? 'Life-size: the structure stands on the floor in front of you' : now - app.began < 6000 ? 'Welcome' : 'The model is in front of you'); } }
  input.update();
  controls.enabled = !presenting && !input.mouse.target;
  app.current?.update?.(dt); app.clock = (app.clock ?? 0) + dt; for (const h of app.hooks ?? []) h(app.clock, dt);
  updateWrist(); panel.update(); wrist.update(); about.update(); tips.update();
  if (presenting) {
    if (tips.kind !== inputKind() && (frames & 15) === 0) { buildTips(); panel.refresh(); }
    if (posed) keepInReach(now, dt); settle(1 - Math.exp(-dt * 7));
  }
  findModel(now, dt, posed && !state.demo);
  if (toast.visible) {
    if (now > toastUntil) toast.visible = false;
    else if (state.size === 'table') toast.world.set(0, app.bounds.h * app.ft + 0.14, 0).applyQuaternion(stage.quaternion).add(stage.position);     // just above the model
    else { const cam = presenting ? renderer.xr.getCamera() : camera, head = cam.getWorldPosition(v1), dir = cam.getWorldDirection(v2); toast.world.copy(head).addScaledVector(dir, 0.9).y -= 0.2; }
  }
  updateLabels(presenting ? renderer.xr.getCamera() : camera, presenting ? 0.029 : 0.019);
  renderer.render(scene, camera);
  app.ticks = (app.ticks ?? 0) + 1; frames++; acc += dt;
  if (acc >= 1) {
    const fps = frames / acc; frames = 0; acc = 0;
    statsLabel.visible = !state.demo && panel.mesh.visible; statsLabel.set(`${Math.round(fps)} frames per second · version ${VERSION}`);
    // The headset picture is drawn large and sharp. If this headset cannot keep up, soften the edges of the view (never the center) one step at a time.
    if (presenting && renderer.xr.getSession()?.visibilityState === 'visible') { const want = renderer.xr.getSession()?.frameRate ?? 72; app.slow = fps < want * 0.8 ? (app.slow ?? 0) + 1 : 0; if (app.slow >= 3 && (app.fov ?? 0) < 1) { app.fov = Math.min(1, (app.fov ?? 0) + 0.34); renderer.xr.setFoveation?.(app.fov); app.slow = 0; } }
  }
}
addEventListener('keydown', e => { if (e.key === 'd' || e.key === 'D') setDemo(!state.demo); });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

await loadFonts();
document.body.classList.toggle('demo', state.demo); if (state.demo) document.body.classList.add('quiet');
sizeCards(0.72); homeStage(); setScene(state.scene); buildAbout(); setTips(state.tips); frameCamera(); setupBar();
renderer.setAnimationLoop(tick);
app.ready = true; app.setScene = setScene; app.setSize = setSize; app.setDemo = setDemo; app.panel = panel; app.placement = placement; app.frameCamera = frameCamera;
// Small helpers used by the automated tests (and handy in the browser console).
app.THREE = THREE; app.labels = () => labelLayer.children.filter(l => l.visible && l.textValue != null).map(l => l.textValue);
app.screenOf = (world) => { const p = world.clone().project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; };
app.panelSpot = (pan, test, fx = 0.5) => { pan.update(); const it = pan.items.find(i => i.rect && test(i)); if (!it) return null; const u = (it.rect.x + it.rect.w * fx) / pan.w, v = 1 - (it.rect.y + it.rect.h / 2) / pan.hpx; return pan.mesh.localToWorld(new THREE.Vector3(u - 0.5, v - 0.5, 0)); };
app.wrist = wrist; app.about = about; app.tips = tips; app.input = input; app.bringHere = bringHere; app.bringCards = bringCards; app.findTable = findTable; app.setGlass = setGlass; app.resetScene = resetScene; app.awayAndBack = awayAndBack; app.grips = grips; app.say = say; app.finder = finder;
if ('serviceWorker' in navigator && location.protocol === 'https:' && !navigator.webdriver) navigator.serviceWorker.register('sw.js').catch(() => {});
