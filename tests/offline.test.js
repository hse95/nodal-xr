import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { build, assets } from '../scripts/build-sw.mjs';

const root = new URL('..', import.meta.url).pathname, read = f => readFileSync(root + f, 'utf8');
describe('offline and privacy', () => {
  it('sw.js is up to date with the files on disk (run "npm run sw")', () => expect(read('sw.js')).toBe(build()));
  it('every module the app imports is in the offline list', () => {
    const list = new Set(assets());
    for (const f of assets().filter(f => f.endsWith('.js'))) for (const m of read(f).matchAll(/from '(\.[^']+)'/g)) { const target = new URL(m[1], 'file:///' + f).pathname.slice(1); expect(list.has(target), `${f} imports ${target}`).toBe(true); }
  });
  it('the app has no analytics, tracking or outside addresses in its own code', () => {
    const walk = d => readdirSync(root + d).flatMap(f => (statSync(root + d + '/' + f).isDirectory() ? walk(d + '/' + f) : [d + '/' + f]));
    for (const f of [...walk('src'), 'index.html']) {
      const text = read(f);
      expect(/google-analytics|gtag\(|sendBeacon|XMLHttpRequest|document\.cookie\s*=|localStorage\.setItem|indexedDB/.test(text), f).toBe(false);
      for (const m of text.matchAll(/https?:\/\/[^\s'"`)]+/g)) expect(/^https?:\/\/(github\.com\/hse95|www\.w3\.org|x$)/.test(m[0]), `${f}: ${m[0]}`).toBe(true);
    }
  });
  it('the credit line is in the app', () => expect(read('src/app.js')).toContain('Built by Sam Smith at K-State (email me for feedback: samsmith@ksu.edu)'));
});
