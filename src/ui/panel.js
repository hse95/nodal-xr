// A flat control panel drawn on one canvas: title, tabs, switches, sliders, buttons and lines of text.
// It is one mesh and one draw call, and it is used with a ray (mouse, controller, hand) or by touching it.
import * as THREE from 'three';
import { C } from '../kit/theme.js';
import { drawRich, richBox, roundRect } from './text.js';

const PPM = 1800;      // layout units per meter of panel, unless the panel says otherwise (28-unit text is then 15 mm tall)
const SS = 1.3;        // canvas pixels per layout unit: about 2,300 pixels per meter of panel, a little more than a Quest 3 can show at arm's length
const PAD = 26, GAP = 14;

export class Panel {
  /** width in meters. */
  constructor({ width = 0.3, title = '', subtitle = '', ppm = PPM } = {}) {
    this.ppm = ppm; this.w = Math.round(width * ppm); this.baseW = this.widthM = width; this.k = 1; this.title = title; this.subtitle = subtitle; this.items = []; this.dirty = true; this.hot = null; this.active = null;
    this.canvas = document.createElement('canvas'); this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 16; this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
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
  heading(text) { return this.add({ kind: 'heading', text, h: 50 }); }
  text(get, o = {}) { return this.add({ kind: 'text', get, h: o.h ?? 46, size: o.size ?? 30, color: o.color, lines: o.lines ?? 1 }); }
  tabs(options, get, set, o = {}) { return this.add({ kind: 'tabs', options, get, set, h: o.h ?? 64, cols: o.cols ?? options.length }); }
  toggle(label, get, set, o = {}) { return this.add({ kind: 'toggle', label, get, set, h: 60, color: o.color }); }
  toggles(list) { return this.add({ kind: 'chips', list, h: 60 }); }
  slider(label, get, set, { min = 0, max = 1, step = 0, format = v => v.toFixed(2) } = {}) { return this.add({ kind: 'slider', label, get, set, min, max, step, format, h: 96 }); }
  button(label, onClick, o = {}) { return this.add({ kind: 'button', label, onClick, h: 66, primary: o.primary }); }
  buttons(list) { return this.add({ kind: 'buttons', list, h: 66 }); }
  space(h = 10) { return this.add({ kind: 'space', h }); }
  when(test) { this.items[this.items.length - 1].when = test; return this; }
  /** What the last added control does, in a sentence. Shown in the hint bar while the pointer is on it. */
  tip(text) { this.items[this.items.length - 1].tip = text; return this; }
  refresh() { this.dirty = true; }
  /** Show the whole panel larger or smaller (1 = the size given when it was made). */
  setScale(k) { this.k = k; this.widthM = this.baseW * k; this.dirty = this.urgent = true; }

  // ---- drawing ----
  layout() {
    let y = PAD + (this.title ? 58 : 0) + (this.subtitle ? 36 : 0) + (this.title ? 12 : 0);
    this.rects = [];
    for (const it of this.items) {
      if (it.when && !it.when()) { it.rect = null; continue; }
      const rows = it.kind === 'tabs' ? Math.ceil(it.options.length / it.cols) : 1, h = it.kind === 'tabs' ? rows * it.h + (rows - 1) * 8 : it.kind === 'text' ? it.h * it.lines : it.h;
      it.rect = { x: PAD, y, w: this.w - 2 * PAD, h }; y += h + GAP;
    }
    if (this.hints) { this.hintRect = { x: PAD, y: y + 2, w: this.w - 2 * PAD, h: 92 }; y += 94 + GAP; } else this.hintRect = null;
    return y - GAP + PAD;
  }
  draw() {
    const h = Math.ceil(this.layout()), c = this.canvas, pw = Math.round(this.w * SS), ph = Math.round(h * SS);
    if (c.width !== pw || c.height !== ph) { this.tex.dispose(); c.width = pw; c.height = ph; }
    const ctx = c.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, pw, ph); ctx.setTransform(SS, 0, 0, SS, 0, 0);
    ctx.fillStyle = 'rgba(255,255,255,0.97)'; roundRect(ctx, 2, 2, this.w - 4, h - 4, 30); ctx.fill();
    ctx.strokeStyle = 'rgba(22,26,33,0.14)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.textBaseline = 'alphabetic';
    let y = PAD;
    if (this.title) { drawRich(ctx, this.title, PAD, y + 40, 40, { weight: 600 }); y += 58; }
    if (this.subtitle) { drawRich(ctx, typeof this.subtitle === 'function' ? this.subtitle() : this.subtitle, PAD, y + 22, 26, { weight: 400, color: C.muted }); }
    for (const it of this.items) if (it.rect) this.drawItem(ctx, it);
    if (this.hintRect) {
      const r = this.hintRect, hot = this.hot?.it, tipOf = t => (typeof t === 'function' ? t(this.hot) : t), text = (hot && tipOf(hot.tip)) || tipOf(this.hints) || '';
      ctx.fillStyle = hot?.tip ? '#eaf0fe' : '#f6f6f4'; roundRect(ctx, r.x, r.y, r.w, r.h, 16); ctx.fill();
      // wrap to two lines
      const words = String(text).split(' '), lines = ['']; for (const w of words) { const t = (lines[lines.length - 1] + ' ' + w).trim(); if (richBox(t, 24, 500).w > r.w - 36 && lines[lines.length - 1]) lines.push(w); else lines[lines.length - 1] = t; }
      lines.slice(0, 2).forEach((l, i) => drawRich(ctx, l, r.x + 18, r.y + (lines.length > 1 ? 37 : 55) + i * 32, 24, { weight: 500, color: hot?.tip ? C.ink : C.muted }));
    }
    this.tex.needsUpdate = true; this.dirty = false; this.hpx = h;
    this.heightM = h / this.ppm * this.k; this.mesh.scale.set(this.widthM, this.heightM, 1);
  }
  drawItem(ctx, it) {
    const r = it.rect, hot = this.hot?.it === it, mid = r.y + r.h / 2;
    const pill = (x, y, w, h, fill, stroke) => { roundRect(ctx, x, y, w, h, Math.min(h / 2, 18)); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2.5; ctx.stroke(); } };
    if (it.kind === 'heading') {
      // "3 · Model" draws as a numbered badge and a title, with a rule above it that separates the sections.
      const m = /^(\d+) · (.*)$/.exec(it.text), first = this.items.find(q => q.rect && q.kind === 'heading') === it;
      if (!first) { ctx.fillStyle = '#e4e6ea'; ctx.fillRect(r.x, r.y + 2, r.w, 2); }
      if (m) { ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(r.x + 15, r.y + 30, 15, 0, 7); ctx.fill(); drawRich(ctx, m[1], r.x + 15, r.y + 38, 22, { weight: 700, color: '#fff', align: 'center' }); drawRich(ctx, m[2], r.x + 42, r.y + 39, 26, { weight: 700, color: C.ink }); }
      else drawRich(ctx, it.text.toUpperCase(), r.x, r.y + 38, 22, { weight: 600, color: C.muted });
    }
    else if (it.kind === 'text') { const t = String(it.get()).split('\n'); t.forEach((line, i) => drawRich(ctx, line, r.x, r.y + it.h * i + it.h * 0.68, it.size, { weight: 500, color: it.color ?? C.ink })); }
    else if (it.kind === 'tabs') {
      const n = it.cols, cw = (r.w - (n - 1) * 8) / n, cur = it.get();
      it.options.forEach((o, i) => {
        const x = r.x + (i % n) * (cw + 8), y = r.y + Math.floor(i / n) * (it.h + 8), on = o.value === cur, h = this.hot?.it === it && this.hot.i === i;
        pill(x, y, cw, it.h, on ? C.accent : h ? '#e8eefc' : '#f1f2f4');
        const fs = Math.min(28, 28 * (cw - 20) / Math.max(1, richBox(o.label, 28, 600).w)); drawRich(ctx, o.label, x + cw / 2, y + it.h / 2 + fs * 0.36, fs, { weight: 600, color: on ? '#fff' : C.ink, align: 'center' });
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
        pill(x, r.y + 6, w, r.h - 12, on ? '#eaf0fe' : h ? '#f1f2f4' : '#fff', on ? C.accent : '#b9bfc8');
        // On: a filled dot. Off: an empty ring. The text stays dark either way, so an option that is off does not look unavailable.
        if (ch.color) { ctx.beginPath(); ctx.arc(x + 26, mid, on ? 9 : 8, 0, 7); if (on) { ctx.fillStyle = ch.color; ctx.fill(); } else { ctx.strokeStyle = ch.color; ctx.lineWidth = 3; ctx.stroke(); } }
        b.draw(ctx, x + 20 + (ch.color ? 26 : 0), mid + 9, on ? C.ink : '#3b4350');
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
        const text = typeof b.label === 'function' ? b.label() : b.label, fs = Math.min(28, 28 * (cw - 20) / Math.max(1, richBox(text, 28, 600).w)); drawRich(ctx, text, x + cw / 2, mid + fs * 0.36, fs, { weight: 600, color: b.primary || on ? '#fff' : C.ink, align: 'center' });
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
      if (it.kind === 'text' || it.kind === 'heading') return null;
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
