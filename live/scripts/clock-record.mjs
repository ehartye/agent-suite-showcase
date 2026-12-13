// Records the raw AudioContext clock for the clock unit test's replay: every change of currentTime, baseLatency,
// outputLatency or state, sampled on a 1 ms interval, for 1.5 s after the context is created and after each resume
// (hidden tab, Pause), plus the number of latency changes over the whole run (does outputLatency flap in steady play?).
// Usage (from live/, with a preview server running): node scripts/clock-record.mjs <base-url> <chromium|firefox> <out.json> [steadySeconds]
// clock-recordings.json (src/play/core) holds windows picked from such recordings (start and resume-hidden-0, 1.2 s).
// Muted like every test browser. Chromium uses the platform GPU flags play-check uses locally.
import { writeFileSync } from 'node:fs';
import { chromium, firefox } from 'playwright-core';
const [base, which = 'chromium', out, steady = '40'] = process.argv.slice(2);
const b = which === 'firefox'
  ? await firefox.launch({ headless: true, firefoxUserPrefs: { 'media.volume_scale': '0.0', 'webgl.force-enabled': true } })
  : await chromium.launch({ headless: true, args: ['--mute-audio', `--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--force_high_performance_gpu'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(() => {
  const AC = window.AudioContext;
  window.__rec = { windows: [], latencies: [], lastLat: null };
  window.AudioContext = class extends AC {
    constructor(...a) {
      super(...a);
      const c = this;
      const rec = window.__rec;
      let win = null;
      const open = (label) => { win = { label, t0: performance.now(), rows: [], last: null }; rec.windows.push(win); };
      open('start');
      c.addEventListener('statechange', () => { if (c.state === 'running' && rec.windows.length > 1 || (c.state === 'running' && window.__mark)) open(`resume-${window.__mark ?? '?'}`); });
      setInterval(() => {
        const p = performance.now();
        const lat = `${c.baseLatency}|${c.outputLatency}`;
        if (c.state === 'running' && lat !== rec.lastLat) { rec.latencies.push([+p.toFixed(3), c.baseLatency, c.outputLatency]); rec.lastLat = lat; }
        if (!win || p - win.t0 > 1500) return;
        const key = `${c.currentTime}|${lat}|${c.state}`;
        if (key === win.last) return;
        win.last = key;
        win.rows.push([+p.toFixed(3), c.currentTime, c.baseLatency ?? null, c.outputLatency ?? null, c.state]);
      }, 1);
    }
  };
});
const page = await ctx.newPage();
await page.goto(`${base}/play/beat-check/?mute&length=full`);
await page.waitForFunction(() => window.__game?.snapshot().ready, null, { timeout: 30000 });
const mark = (m) => page.evaluate((m) => { window.__mark = m; }, m);
const setHidden = (h) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, h);
await page.click('.title-panel .begin');
await page.waitForFunction(() => window.__game.snapshot().state === 'playing', null, { timeout: 20000 });
await page.waitForTimeout(2000);
for (let k = 0; k < 3; k++) { await mark(`hidden-${k}`); await setHidden(true); await page.waitForTimeout(1200); await setHidden(false); await page.waitForTimeout(2000); }
for (let k = 0; k < 2; k++) { await mark(`pause-${k}`); await page.keyboard.press('KeyP'); await page.waitForTimeout(1200); await page.keyboard.press('KeyP'); await page.waitForTimeout(2000); }
const t0 = await page.evaluate(() => performance.now());
await page.waitForTimeout(+steady * 1000);
const rec = await page.evaluate(() => ({ windows: window.__rec.windows.map((w) => ({ label: w.label, rows: w.rows })), latencies: window.__rec.latencies }));
const ua = await page.evaluate(() => navigator.userAgent);
writeFileSync(out, JSON.stringify({ browser: which, ua, recordedAt: new Date().toISOString(), ...rec }));
console.log(which, 'windows', rec.windows.map((w) => `${w.label}:${w.rows.length}`).join(' '));
console.log(which, 'latency values while running (perf, base, out):', JSON.stringify(rec.latencies));
console.log(which, 'latency changes during the last', steady, 's of steady play:', rec.latencies.filter((l) => l[0] > t0).length);
await b.close();
