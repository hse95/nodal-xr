// Records the pictures and GIFs in docs/media from the running app (desktop demo mode). Needs ffmpeg and Chrome.
//   node scripts/serve.mjs 8090 &   then   node scripts/record.mjs
import { chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
const out = new URL('../docs/media/', import.meta.url).pathname, tmp = '/tmp/nodal-xr-frames', base = process.env.URL ?? 'http://localhost:8090/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const ease = k => k * k * (3 - 2 * k), lerp = (a, b, k) => a + (b - a) * k;
async function clip(name, query, steps, { still } = {}) {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 }, deviceScaleFactor: 1 });
  await page.goto(base + query); await page.waitForFunction(() => window.nodalxr?.ready); await page.waitForTimeout(500);
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  let n = 0; const shot = async () => page.screenshot({ path: `${tmp}/f${String(n++).padStart(4, '0')}.png` });
  for (const st of steps) {
    if (st.run) { await page.evaluate(st.run); await page.waitForTimeout(st.wait ?? 150); }
    const frames = st.frames ?? 1;
    for (let i = 0; i < frames; i++) { if (st.tween) await page.evaluate(`(${st.tween})(${ease(frames > 1 ? i / (frames - 1) : 1)})`); await page.waitForTimeout(st.tween ? 45 : 60); await shot(); }
  }
  if (still) await page.screenshot({ path: out + still });
  await page.close();
  execSync(`ffmpeg -v error -y -framerate 14 -i ${tmp}/f%04d.png -vf "scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" ${out}${name}.gif`);
  console.log(name, n, 'frames');
}
const hold = frames => ({ frames });
await clip('load', '?demo', [
  hold(8),
  { frames: 26, tween: 'k => window.nodalxr.current.setLoad(0, 0.375 + (0.8 - 0.375) * k)' }, hold(4),
  { frames: 30, tween: 'k => window.nodalxr.current.setLoad(0, 0.8 + (0.2 - 0.8) * k)' }, hold(4),
  { frames: 18, tween: 'k => window.nodalxr.current.setLoad(0, 0.2 + (0.5 - 0.2) * k)' },
  { frames: 16, tween: 'k => window.nodalxr.current.setLoad(0, 0.5, 20 + 18 * k)' }, hold(6),
  { run: 'window.nodalxr.current.setKind("frame")', wait: 400, frames: 8 },
  { frames: 24, tween: 'k => window.nodalxr.current.setLoad(1, 0.35 + 0.45 * k)' },
  { frames: 22, tween: 'k => { const s = 0.8 + 0.2 * k; window.nodalxr.current.setLoad(1, Math.min(1, s)); }' },
  { frames: 26, tween: 'k => window.nodalxr.current.setLoad(2, 0.02 + 0.5 * k)' }, hold(12),
], {});
await clip('influence', '?scene=influence&demo', [
  { run: 'window.nodalxr.current.set({ beam: "two", resp: "M", c: 8, mb: false, x: 0, seen: [0, 0] })', wait: 400, frames: 6 },
  { frames: 60, tween: 'k => window.nodalxr.current.setX(40 * k)' }, hold(8),
  { run: 'window.nodalxr.current.state.seenDemo = true; window.nodalxr.current.set({ mb: true })', wait: 500, frames: 4 },
  { frames: 30, tween: 'k => window.nodalxr.current.setX(40 * 0.62 + (8 - 40 * 0.62) * k)' }, hold(14),
], {});
await clip('indeterminate', '?scene=indeterminate', [
  { run: 'window.nodalxr.setDemo(true); window.nodalxr.current.set({ types: ["pin", null, null, null, "roller"], prev: null, P: 10, px: 22.5, w: 2, exaggeration: 20 })', wait: 500, frames: 14 },
  { run: 'window.nodalxr.current.cycle(2)', wait: 300, frames: 18 },
  { run: 'window.nodalxr.current.cycle(0)', wait: 300, frames: 18 },
  { frames: 24, tween: 'k => window.nodalxr.current.set({ px: 22.5 - 15 * k })' }, hold(6),
  { run: 'window.nodalxr.current.cycle(4); window.nodalxr.current.cycle(4)', wait: 300, frames: 20 },
], {});
await clip('shapes', '?scene=shapes&demo', [
  hold(8),
  { frames: 24, tween: 'k => window.nodalxr.current.set({ cut: 0.4 + 0.5 * k })' },
  { frames: 16, tween: 'k => window.nodalxr.current.set({ cut: 0.9 - 0.5 * k })' },
  { frames: 22, tween: 'k => window.nodalxr.current.set({ pull: 0.6 + 0.7 * k })' },
  { run: 'window.nodalxr.current.set({ axis: "weak" })', wait: 300, frames: 14 },
  { frames: 14, tween: 'k => window.nodalxr.current.set({ pull: 1.3 - 0.7 * k })' },
  { run: 'window.nodalxr.current.select(6)', wait: 300, frames: 16 }, { run: 'window.nodalxr.current.select(8)', wait: 300, frames: 16 },
  { run: 'window.nodalxr.current.select(9)', wait: 300, frames: 14 }, { run: 'window.nodalxr.current.set({ axis: "strong" }); window.nodalxr.current.select(2)', wait: 300, frames: 16 },
], {});
// Still pictures of every scene.
for (const [name, query, run] of [['scene-load', '?demo'], ['scene-frame', '?demo', 'window.nodalxr.current.setKind("frame")'], ['scene-influence', '?scene=influence&demo', 'window.nodalxr.current.state.seenDemo = true; window.nodalxr.current.set({ beam: "two", resp: "M", c: 8, mb: true })'], ['scene-indeterminate', '?scene=indeterminate&demo'], ['scene-shapes', '?scene=shapes&demo']]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await page.goto(base + query); await page.waitForFunction(() => window.nodalxr?.ready); if (run) await page.evaluate(run); await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}${name}.png` }); await page.close();
}
await browser.close();
