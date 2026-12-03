// Helpers for running the app inside an emulated Meta Quest 3 (Meta's IWER runtime with a synthetic room).
import { readFileSync } from 'node:fs';
const here = new URL('..', import.meta.url).pathname;
export const CHROME_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'];

/** Install the emulated headset before the page loads. room: one of the room scans that ship with @iwer/sem, or null. */
export async function installHeadset(page, { room = 'office_small' } = {}) {
  await page.addInitScript({ path: here + 'node_modules/iwer/build/iwer.min.js' });
  await page.addInitScript({ path: here + 'node_modules/@iwer/sem/build/iwer-sem.min.js' });
  const scan = room ? JSON.parse(readFileSync(`${here}node_modules/@iwer/sem/captures/${room}.json`, 'utf8')) : null;
  await page.addInitScript(scan => {
    const d = new IWER.XRDevice(IWER.metaQuest3); d.installRuntime({ forceInstall: true }); window.xrDevice = d;
    if (scan) { d.installSEM(IWER_SEM.SyntheticEnvironmentModule); d.sem.loadEnvironment(scan); }
    d.position.set(0, 1.6, 0);
  }, scan);
}
/** Start a session the way a student does: by pressing the button on the page. */
export async function enterXR(page, kind = 'ar') {
  await page.waitForFunction(() => window.nodalxr?.ready);
  await page.locator('#enter-' + kind).click();
  await page.waitForFunction(k => window.nodalxr.state.mode === k, kind);
}
/** Let the emulated headset run some frames. */
export const frames = (page, n = 10) => page.evaluate(n => new Promise(res => { let i = 0; const s = window.nodalxr.renderer.xr.getSession(); const f = () => (++i >= n ? res() : s.requestAnimationFrame(f)); s.requestAnimationFrame(f); }), n);
