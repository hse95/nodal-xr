// Text drawn on canvases: labels that face the viewer, and a small typesetter for symbols and equations.
// Rich text: plain text in Inter, with math between dollar signs, e.g. "$M_{max}$ = 96.0 kip·ft".
// Math supports italic letters, upright digits and operators, _sub and ^sup (one character or {group}) and \frac{a}{b}.
import * as THREE from 'three';
import { C } from '../kit/theme.js';

const FONTS = [['Inter', 'Inter-Regular.woff2', '400'], ['Inter', 'Inter-Medium.woff2', '500'], ['Inter', 'Inter-SemiBold.woff2', '600'], ['NXMath', 'KaTeX_Math-Italic.woff2', '400'], ['NXMain', 'KaTeX_Main-Regular.woff2', '400']];
export async function loadFonts() {
  await Promise.all(FONTS.map(async ([family, file, weight]) => {
    try { const f = new FontFace(family, `url(${new URL('../../vendor/fonts/' + file, import.meta.url)})`, { weight }); await f.load(); document.fonts.add(f); } catch { /* fall back to system fonts */ }
  }));
}
const SANS = 'Inter, system-ui, sans-serif';
const measureCtx = document.createElement('canvas').getContext('2d');

// ---- boxes ----
const textBox = (text, font, size, color) => {
  measureCtx.font = `${font.weight ?? 400} ${size}px ${font.family}`;
  const w = measureCtx.measureText(text).width;
  return { w, asc: size * 0.74, desc: size * 0.22, draw(ctx, x, y, c) { ctx.font = `${font.weight ?? 400} ${size}px ${font.family}`; ctx.fillStyle = color ?? c; ctx.fillText(text, x, y); } };
};
const row = boxes => ({
  w: boxes.reduce((s, b) => s + b.w, 0), asc: Math.max(0, ...boxes.map(b => b.asc - (b.dy ?? 0))), desc: Math.max(0, ...boxes.map(b => b.desc + (b.dy ?? 0))),
  draw(ctx, x, y, c) { for (const b of boxes) { b.draw(ctx, x, y + (b.dy ?? 0), c); x += b.w; } },
});
function group(src, i) {            // returns [string, next index] for "{...}" or a single character
  if (src[i] === '{') { let d = 1, j = i + 1; for (; j < src.length && d > 0; j++) { if (src[j] === '{') d++; else if (src[j] === '}') d--; } return [src.slice(i + 1, j - 1), j]; }
  return [src[i] ?? '', i + 1];
}
function mathBox(src, size) {
  const out = [], MATH = { family: 'NXMath, "Times New Roman", serif' }, MAIN = { family: 'NXMain, "Times New Roman", serif' };
  for (let i = 0; i < src.length;) {
    const ch = src[i];
    if (src.startsWith('\\frac', i)) {
      const [a, j] = group(src, i + 5), [b, k] = group(src, j), num = mathBox(a, size * 0.78), den = mathBox(b, size * 0.78), w = Math.max(num.w, den.w) + size * 0.24, axis = size * 0.27;
      out.push({ w, asc: axis + num.asc + num.desc + size * 0.16, desc: den.asc + den.desc + size * 0.1 - axis,
        draw(ctx, x, y, c) { num.draw(ctx, x + (w - num.w) / 2, y - axis - num.desc - size * 0.1, c); den.draw(ctx, x + (w - den.w) / 2, y - axis + den.asc + size * 0.1, c); ctx.fillStyle = c; ctx.fillRect(x + size * 0.04, y - axis - size * 0.025, w - size * 0.08, size * 0.05); } });
      i = k;
    } else if (ch === '_' || ch === '^') {
      const [g, j] = group(src, i + 1), b = mathBox(g, size * 0.68);
      out.push({ ...b, dy: ch === '_' ? size * 0.2 : -size * 0.36, w: b.w + size * 0.03 });
      i = j;
    } else if (ch === ' ') { out.push({ w: size * 0.22, asc: 0, desc: 0, draw() {} }); i++; }
    else {
      let j = i + 1; const letter = c => /[A-Za-zα-ωΑ-Ω]/.test(c), isL = letter(ch);
      while (j < src.length && !'_^\\ {}'.includes(src[j]) && letter(src[j]) === isL) j++;
      const text = src.slice(i, j), op = /^[=+\-−×·<>≤≥≈]$/.test(text);
      const b = textBox(op ? text.replace('-', '−') : text, isL && !/[Δ]/.test(text) ? MATH : MAIN, size);
      out.push(op ? { ...b, w: b.w + size * 0.44, draw: (ctx, x, y, c) => b.draw(ctx, x + size * 0.22, y, c) } : b);
      i = j;
    }
  }
  return row(out);
}
/** Lay out one line of rich text. */
export function richBox(text, size, weight = 500, color) {
  const parts = String(text).split('$'), boxes = [];
  parts.forEach((p, i) => { if (!p) return; boxes.push(i % 2 ? mathBox(p, size * 1.12) : textBox(p, { family: SANS, weight }, size, color)); });
  return row(boxes);
}
export function drawRich(ctx, text, x, y, size, { weight = 500, color = C.ink, align = 'left' } = {}) {
  const b = richBox(text, size, weight);
  b.draw(ctx, align === 'center' ? x - b.w / 2 : align === 'right' ? x - b.w : x, y, color);
  return b.w;
}
export function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

// ---- labels ----
const PX = 44;                       // text size in layout units
const SS = 2;                        // canvas pixels per layout unit: labels are drawn at twice their layout size so they stay sharp in a headset
const labels = new Set();
/**
 * A card with one or two lines of rich text that faces the viewer and keeps a readable size.
 * Place it with label.at(object, x, y, z) (a point in that object's own coordinates) or set label.world directly.
 */
export class Label extends THREE.Mesh {
  constructor({ accent = null, size = 1, plain = false, anchor = 'center', weight = 500, table = false } = {}) {
    const canvas = document.createElement('canvas'), tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    super(Label.geo ??= new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    Object.assign(this, { canvas, tex, accent, k: size, plain, table, anchorSide: anchor, weight, textValue: null, world: new THREE.Vector3(), host: null, local: new THREE.Vector3(), offset: new THREE.Vector2() });
    this.renderOrder = 20; this.frustumCulled = false;
    labels.add(this);
  }
  set(text, accent = this.accent) {
    if (text === this.textValue && accent === this.accent) return this;
    this.textValue = text; this.accent = accent;
    if (this.table) return this.setTable(text, accent);
    const lines = String(text).split('\n').map((t, i) => richBox(t, i ? PX * 0.8 : PX, i ? 400 : this.weight));
    const padX = this.plain ? 14 : 22, padY = this.plain ? 7 : 14, gap = 8, bar = accent != null && !this.plain ? 10 : 0;
    const w = Math.ceil(Math.max(...lines.map(l => l.w)) + 2 * padX + bar), lh = PX * 1.12, h = Math.ceil(lines.length * lh + (lines.length - 1) * gap + 2 * padY);
    const ctx = this.fit(w, h);
    // Plain tags have a soft white backing, so dark text stays readable over a dark real-world background.
    if (this.plain) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; roundRect(ctx, 1, 1, w - 2, h - 2, 14); ctx.fill(); }
    if (!this.plain) {
      ctx.fillStyle = 'rgba(255,255,255,0.96)'; roundRect(ctx, 1, 1, w - 2, h - 2, 16); ctx.fill();
      ctx.strokeStyle = 'rgba(22,26,33,0.16)'; ctx.lineWidth = 2; ctx.stroke();
      if (bar) { ctx.save(); roundRect(ctx, 1, 1, w - 2, h - 2, 16); ctx.clip(); ctx.fillStyle = typeof accent === 'number' ? '#' + accent.toString(16).padStart(6, '0') : accent; ctx.fillRect(0, 0, bar, h); ctx.restore(); }
    }
    ctx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => l.draw(ctx, padX + bar, padY + i * (lh + gap) + PX * 0.82, i ? C.muted : C.ink));
    this.tex.needsUpdate = true; this.aspect = w / h; this.hpx = h;
    return this;
  }
  /**
   * Make room for a w x h card. The canvas only grows in steps, and the texture shows just the part in use, so a
   * value that changes while something is dragged does not make the graphics card allocate a new texture every frame.
   */
  fit(w, h) {
    const pw = Math.ceil(w * SS), ph = Math.ceil(h * SS), c = this.canvas, cw = Math.ceil(pw / 128) * 128, ch = Math.ceil(ph / 32) * 32;
    if (c.width < pw || c.height < ph || c.width > cw + 256 || c.height > ch + 64) { this.tex.dispose(); c.width = cw; c.height = ch; }
    const ctx = c.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.setTransform(SS, 0, 0, SS, 0, 0);
    this.tex.repeat.set(pw / c.width, ph / c.height); this.tex.offset.set(0, 1 - ph / c.height);
    return ctx;
  }
  /** A card with a title line and rows of cells separated by tabs, set in columns. */
  setTable(text, accent) {
    const rows = String(text).split('\n'), title = richBox(rows[0], PX, 600), body = rows.slice(1).map(r => r.split('\t').map(c => richBox(c, PX * 0.86, 500)));
    const cols = Math.max(1, ...body.map(r => r.length)), cw = Array.from({ length: cols }, (_, i) => Math.max(0, ...body.map(r => r[i]?.w ?? 0)));
    const pad = 26, colGap = 44, lh = PX * 1.22, w = Math.ceil(Math.max(title.w, cw.reduce((a, b) => a + b, 0) + colGap * (cols - 1)) + 2 * pad), h = Math.ceil(pad * 2 + PX * 1.3 + 14 + body.length * lh);
    const ctx = this.fit(w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.97)'; roundRect(ctx, 1, 1, w - 2, h - 2, 20); ctx.fill(); ctx.strokeStyle = 'rgba(22,26,33,0.16)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.textBaseline = 'alphabetic'; title.draw(ctx, pad, pad + PX * 0.85, C.ink);
    ctx.fillStyle = typeof accent === 'number' ? '#' + accent.toString(16).padStart(6, '0') : (accent ?? C.accent); ctx.fillRect(pad, pad + PX * 1.22, w - 2 * pad, 4);
    body.forEach((r, i) => { let x = pad; r.forEach((cell, k) => { cell.draw(ctx, x, pad + PX * 1.3 + 14 + i * lh + PX * 0.86, C.ink); x += cw[k] + colGap; }); });
    this.tex.needsUpdate = true; this.aspect = w / h; this.hpx = h; return this;
  }
  /** Follow a point given in the coordinates of `host`. offset is in label heights, in screen directions. */
  at(host, x, y, z = 0, ox = 0, oy = 0) { this.host = host; this.local.set(x, y, z); this.offset.set(ox, oy); return this; }
  dispose() { labels.delete(this); this.removeFromParent(); this.tex.dispose(); this.material.dispose(); }
}
const tmp = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
/** Call once per frame: turns every label toward the viewer and sizes it by distance. */
export function updateLabels(camera, base = 0.02) {
  camera.getWorldPosition(tmp);
  const cq = camera.getWorldQuaternion(new THREE.Quaternion());
  right.set(1, 0, 0).applyQuaternion(cq); up.set(0, 1, 0).applyQuaternion(cq);
  for (const l of labels) {
    if (!l.visible || !l.parent || l.textValue == null) continue;
    if (l.host) { l.host.updateWorldMatrix(true, false); l.world.copy(l.local).applyMatrix4(l.host.matrixWorld); }
    const d = l.world.distanceTo(tmp), h = Math.min(0.2, Math.max(0.011, d * base)) * l.k * (l.hpx / 72);
    l.position.copy(l.world).addScaledVector(right, l.offset.x * h + (l.anchorSide === 'left' ? h * l.aspect / 2 : l.anchorSide === 'right' ? -h * l.aspect / 2 : 0)).addScaledVector(up, l.offset.y * h);
    l.quaternion.copy(cq); l.scale.set(h * l.aspect, h, 1);
  }
}
