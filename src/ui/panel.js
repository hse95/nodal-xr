// A flat control panel drawn on one canvas: title, tabs, switches, sliders, buttons and lines of text.
// It is one mesh and one draw call, and it is used with a ray (mouse, controller, hand) or by touching it.
import * as THREE from 'three';
import { C } from '../kit/theme.js';
import { drawRich, richBox, roundRect } from './text.js';

const PPM = 2600;      // canvas pixels per meter of panel
const PAD = 26, GAP = 14;

export class Panel {
  /** width in meters. */
  constructor({ width = 0.3, title = '', subtitle = '' } = {}) {
    this.w = Math.round(width * PPM); this.widthM = width; this.title = title; this.subtitle = subtitle; this.items = []; this.dirty = true; this.hot = null; this.active = null;
    this.canvas = document.createElement('canvas'); this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false }));
    this.mesh.renderOrder = 10;
    const self = this;
    this.target = {
      object: this.mesh, priority: 2, cursor: 'pointer',
      hover(on) { if (!on) { self.hot = null; self.dirty = true; } },
      track(p, h) { if (h?.uv) self.point(h.uv.x, h.uv.y); },
      down(p, h) { if (!h?.uv) return false; self.press(h.uv.x, h.uv.y); return true; },
      move(p) { const uv = self.uvOf(p); if (uv) self.drag(uv.x, uv.y); },
      up() { self.release(); },
    };
  }
  // ---- content ----
  add(item) { this.items.push(item); this.dirty = this.urgent = true; return this; }
  heading(text) { return this.add({ kind: 'heading', text, h: 40 }); }
  text(get, o = {}) { return this.add({ kind: 'text', get, h: o.h ?? 46, size: o.size ?? 30, color: o.color, lines: o.lines ?? 1 }); }
  tabs(options, get, set, o = {}) { return this.add({ kind: 'tabs', options, get, set, h: o.h ?? 64, cols: o.cols ?? options.length }); }
  toggle(label, get, set, o = {}) { return this.add({ kind: 'toggle', label, get, set, h: 60, color: o.color }); }
  toggles(list) { return this.add({ kind: 'chips', list, h: 60 }); }
  slider(label, get, set, { min = 0, max = 1, step = 0, format = v => v.toFixed(2) } = {}) { return this.add({ kind: 'slider', label, get, set, min, max, step, format, h: 96 }); }
  button(label, onClick, o = {}) { return this.add({ kind: 'button', label, onClick, h: 66, primary: o.primary }); }
  buttons(list) { return this.add({ kind: 'buttons', list, h: 66 }); }
  space(h = 10) { return this.add({ kind: 'space', h }); }
  when(test) { this.items[this.items.length - 1].when = test; return this; }
  refresh() { this.dirty = true; }

  // ---- drawing ----
  layout() {
    let y = PAD + (this.title ? 58 : 0) + (this.subtitle ? 36 : 0) + (this.title ? 12 : 0);
    this.rects = [];
    for (const it of this.items) {
      if (it.when && !it.when()) { it.rect = null; continue; }
      const rows = it.kind === 'tabs' ? Math.ceil(it.options.length / it.cols) : 1, h = it.kind === 'tabs' ? rows * it.h + (rows - 1) * 8 : it.kind === 'text' ? it.h * it.lines : it.h;
      it.rect = { x: PAD, y, w: this.w - 2 * PAD, h }; y += h + GAP;
    }
    return y - GAP + PAD;
  }
  draw() {
    const h = Math.ceil(this.layout()), c = this.canvas;
    if (c.width !== this.w || c.height !== h) { this.tex.dispose(); c.width = this.w; c.height = h; }
    const ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, h);
    ctx.fillStyle = 'rgba(255,255,255,0.97)'; roundRect(ctx, 2, 2, this.w - 4, h - 4, 30); ctx.fill();
    ctx.strokeStyle = 'rgba(22,26,33,0.14)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.textBaseline = 'alphabetic';
    let y = PAD;
    if (this.title) { drawRich(ctx, this.title, PAD, y + 40, 40, { weight: 600 }); y += 58; }
    if (this.subtitle) { drawRich(ctx, typeof this.subtitle === 'function' ? this.subtitle() : this.subtitle, PAD, y + 22, 26, { weight: 400, color: C.muted }); }
    for (const it of this.items) if (it.rect) this.drawItem(ctx, it);
    this.tex.needsUpdate = true; this.dirty = false; this.hpx = h;
    this.mesh.scale.set(this.widthM, h / PPM, 1); this.heightM = h / PPM;
  }
  drawItem(ctx, it) {
    const r = it.rect, hot = this.hot?.it === it, mid = r.y + r.h / 2;
    const pill = (x, y, w, h, fill, stroke) => { roundRect(ctx, x, y, w, h, Math.min(h / 2, 18)); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2.5; ctx.stroke(); } };
    if (it.kind === 'heading') drawRich(ctx, it.text.toUpperCase(), r.x, r.y + 30, 22, { weight: 600, color: C.muted });
    else if (it.kind === 'text') { const t = String(it.get()).split('\n'); t.forEach((line, i) => drawRich(ctx, line, r.x, r.y + it.h * i + it.h * 0.68, it.size, { weight: 500, color: it.color ?? C.ink })); }
    else if (it.kind === 'tabs') {
      const n = it.cols, cw = (r.w - (n - 1) * 8) / n, cur = it.get();
      it.options.forEach((o, i) => {
        const x = r.x + (i % n) * (cw + 8), y = r.y + Math.floor(i / n) * (it.h + 8), on = o.value === cur, h = this.hot?.it === it && this.hot.i === i;
        pill(x, y, cw, it.h, on ? C.accent : h ? '#e8eefc' : '#f1f2f4');
        drawRich(ctx, o.label, x + cw / 2, y + it.h / 2 + 10, 28, { weight: 600, color: on ? '#fff' : C.ink, align: 'center' });
      });
    } else if (it.kind === 'toggle') {
      const on = !!it.get(), w = 86, x = r.x + r.w - w;
      drawRich(ctx, it.label, r.x + (it.color ? 34 : 0), mid + 10, 30, { weight: 500 });
      if (it.color) { ctx.fillStyle = it.color; ctx.beginPath(); ctx.arc(r.x + 12, mid, 11, 0, 7); ctx.fill(); }
      pill(x, mid - 22, w, 44, on ? C.accent : hot ? '#c9ced6' : '#d9dce1'); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(on ? x + w - 22 : x + 22, mid, 17, 0, 7); ctx.fill();
    } else if (it.kind === 'chips') {
      let x = r.x; it.spots = [];
      it.list.forEach((ch, i) => {
        const on = !!ch.get(), b = richBox(ch.label, 26, 600), w = b.w + 40 + (ch.color ? 26 : 0), h = this.hot?.it === it && this.hot.i === i;
        pill(x, r.y + 6, w, r.h - 12, on ? '#eaf0fe' : h ? '#f1f2f4' : '#fff', on ? C.accent : '#d9dce1');
        if (ch.color) { ctx.fillStyle = ch.color; ctx.globalAlpha = on ? 1 : 0.35; ctx.beginPath(); ctx.arc(x + 26, mid, 9, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
        b.draw(ctx, x + 20 + (ch.color ? 26 : 0), mid + 9, on ? C.ink : C.muted);
        it.spots.push({ x, w }); x += w + 10;
      });
    } else if (it.kind === 'slider') {
      const v = it.get(), f = (v - it.min) / (it.max - it.min), ty = r.y + 68, x0 = r.x + 20, x1 = r.x + r.w - 20, kx = x0 + (x1 - x0) * Math.min(1, Math.max(0, f));
      drawRich(ctx, it.label, r.x, r.y + 30, 28, { weight: 500, color: C.muted }); drawRich(ctx, it.format(v), r.x + r.w, r.y + 30, 28, { weight: 600, align: 'right' });
      ctx.lineCap = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = '#e3e5e9'; ctx.beginPath(); ctx.moveTo(x0, ty); ctx.lineTo(x1, ty); ctx.stroke();
      ctx.strokeStyle = C.accent; ctx.beginPath(); ctx.moveTo(x0, ty); ctx.lineTo(kx, ty); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(kx, ty, hot || this.active?.it === it ? 21 : 18, 0, 7); ctx.fill(); ctx.strokeStyle = C.accent; ctx.lineWidth = 5; ctx.stroke();
    } else if (it.kind === 'button' || it.kind === 'buttons') {
      const list = it.kind === 'button' ? [it] : it.list, n = list.length, cw = (r.w - (n - 1) * 10) / n;
      list.forEach((b, i) => {
        const x = r.x + i * (cw + 10), h = this.hot?.it === it && (this.hot.i ?? 0) === i, on = b.on?.();
        pill(x, r.y, cw, r.h, b.primary || on ? (h ? '#1d4fd0' : C.accent) : h ? '#e8eefc' : '#f1f2f4');
        drawRich(ctx, typeof b.label === 'function' ? b.label() : b.label, x + cw / 2, mid + 10, 28, { weight: 600, color: b.primary || on ? '#fff' : C.ink, align: 'center' });
      });
    }
  }
  /** Redraw when needed. Changes that come from the scene (values that follow a drag) are drawn at most 8 times a second; using the panel itself is drawn at once. */
  update() {
    if (!this.dirty || !this.mesh.visible) return;
    const now = performance.now();
    if (this.urgent || this.hpx === undefined || now - (this.drawn ?? 0) > 125) { this.draw(); this.drawn = now; this.urgent = false; }
  }

  // ---- interaction (u, v in 0..1 with v up, as three.js reports them) ----
  find(u, v) {
    const x = u * this.w, y = (1 - v) * (this.hpx ?? 1);
    for (const it of this.items) {
      const r = it.rect; if (!r || x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
      if (it.kind === 'tabs') { const n = it.cols, cw = (r.w - (n - 1) * 8) / n, i = Math.min(n - 1, Math.floor((x - r.x) / (cw + 8))) + n * Math.floor((y - r.y) / (it.h + 8)); return i < it.options.length ? { it, i, x } : null; }
      if (it.kind === 'chips') { const i = it.spots?.findIndex(s => x >= s.x && x <= s.x + s.w) ?? -1; return i >= 0 ? { it, i, x } : null; }
      if (it.kind === 'buttons') { const n = it.list.length, cw = (r.w - (n - 1) * 10) / n; return { it, i: Math.min(n - 1, Math.floor((x - r.x) / (cw + 10))), x }; }
      if (it.kind === 'toggle' || it.kind === 'slider' || it.kind === 'button') return { it, x };
      return null;
    }
    return null;
  }
  point(u, v) { const h = this.find(u, v); if (h?.it !== this.hot?.it || h?.i !== this.hot?.i) { this.hot = h; this.dirty = this.urgent = true; } }
  setSlider(it, x) { const r = it.rect, f = Math.min(1, Math.max(0, (x - r.x - 20) / (r.w - 40))); let v = it.min + f * (it.max - it.min); if (it.step) v = Math.round(v / it.step) * it.step; if (v !== it.get()) { it.set(v); this.onChange?.(); this.dirty = this.urgent = true; } }
  press(u, v) {
    const h = this.find(u, v); this.active = h; if (!h) return;
    const it = h.it;
    if (it.kind === 'tabs') it.set(it.options[h.i].value);
    else if (it.kind === 'toggle') it.set(!it.get());
    else if (it.kind === 'chips') it.list[h.i].set(!it.list[h.i].get());
    else if (it.kind === 'slider') this.setSlider(it, h.x);
    else if (it.kind === 'button') it.onClick();
    else if (it.kind === 'buttons') it.list[h.i].onClick();
    this.onChange?.(); this.dirty = this.urgent = true;
  }
  drag(u) { if (this.active?.it.kind === 'slider') this.setSlider(this.active.it, u * this.w); }
  release() { this.active = null; this.dirty = this.urgent = true; }
  uvOf(p) {
    const plane = (this._plane ??= new THREE.Plane()), n = new THREE.Vector3(0, 0, 1).transformDirection(this.mesh.matrixWorld), o = this.mesh.getWorldPosition(new THREE.Vector3());
    plane.setFromNormalAndCoplanarPoint(n, o);
    const hit = p.onPlane(plane); if (!hit) return null;
    const l = this.mesh.worldToLocal(hit); return { x: l.x + 0.5, y: l.y + 0.5 };
  }
}
