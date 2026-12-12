// Orbit Song's longer checks, in a real browser, muted (pages load with ?mute and the browser itself is muted, as in
// check.mjs):
//   node scripts/orbit-checks.mjs <base-url> [--browser chromium|firefox] [--only r2|stress|reduced|touch|worlds|release] [--headed]
// r2       For each song alone, one full first pass after Begin (Cold Orbit ~116 s, Escape Velocity 60 s): every
//          planet's reaction counter equals the heard notes of its own part at every sample, the heard notes add up
//          to the band's note count (counted separately by the stage), each part's heard count covers its notes in
//          the score file, and every planet has reacted by the end. About 3.5 minutes.
// stress   Comets flung continuously for 10 s (drags and keys): active comets never above the cap, lights never
//          above maxLights, master peak under 0.99, frame time p95 under 40 ms, no errors. Run it alone: other
//          browsers running at the same time make the frame times noise.
// reduced  A context that prefers reduced motion: probe.reduced is true, orbits hold still, a fling still plays.
// touch    A phone viewport with touch: the stage fits the viewport, and a touch drag on the canvas flings a comet.
//          Phaser 4.2.1 listens to touchstart/touchmove/touchend when the device reports touch. In Chromium the
//          drag is real input through CDP Input.dispatchTouchEvent; in Firefox it is a sequence of TouchEvents
//          dispatched on the canvas (untrusted events, which Phaser accepts), a weaker proof.
// worlds   The world-switch distance check.mjs measures (0->1), for every transition 0->1, 1->2 and 2->0.
// release  A mouse drag that starts on the canvas and is released outside it still flings a comet.
import { chromium, firefox, webkit } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  if (i < 0) return dflt;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const browserName = opt('--browser', 'chromium');
const only = opt('--only', null);
const headed = args.includes('--headed') && args.splice(args.indexOf('--headed'), 1).length > 0;
const [baseArg] = args;
if (!baseArg) throw new Error('usage: orbit-checks.mjs <base-url> [--browser chromium|firefox] [--only r2|stress|reduced|touch|worlds|release]');
const base = baseArg.replace(/\/$/, '');
const parts = only ? only.split(',') : ['worlds', 'release', 'reduced', 'touch', 'stress', 'r2'];

const browser = await { chromium, firefox, webkit }[browserName].launch({
  headless: !headed,
  ...(browserName === 'chromium'
    ? { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] }
    : browserName === 'firefox'
      ? { firefoxUserPrefs: { 'media.volume_scale': '0.0', 'webgl.force-enabled': true, 'webgl.disable-fail-if-major-performance-caveat': true } }
      : {}),
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const report = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}  ${JSON.stringify(detail)}`);
};

async function open(query = '', contextOptions = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...contextOptions });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.goto(`${base}/orbit-song/?mute${query}`);
  await page.waitForFunction(() => window.__vignette?.ready, null, { timeout: 30000 });
  return { context, page, consoleErrors };
}

async function begin(page, tap = false) {
  if (tap) await page.tap('.begin');
  else await page.click('.begin');
  await page.waitForFunction(() => window.__vignette.started || window.__vignette.errors.length, null, { timeout: 30000 });
}

// Only plain fields: the probe also holds the whole Phaser scene.
const snapshot = (page) =>
  page.evaluate(() => {
    const v = window.__vignette;
    return {
      reduced: v.reduced, started: v.started, track: v.track, world: v.world, section: v.section, errors: v.errors, glslError: v.glslError,
      notes: { ...v.notes }, actions: v.actions, comets: v.comets, cometCap: v.cometCap, flung: v.flung, passes: v.passes, sung: v.sung,
      heard: { ...v.heard }, planets: v.planets, lights: v.lights(),
    };
  });

async function drag(page, box, [x0, y0, x1, y1], steps = 6) {
  await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) await page.mouse.move(box.x + box.width * (x0 + ((x1 - x0) * k) / steps), box.y + box.height * (y0 + ((y1 - y0) * k) / steps));
  await page.mouse.up();
}

async function worlds() {
  const { context, page, consoleErrors } = await open();
  await begin(page);
  await sleep(1500);
  const picture = () =>
    page.evaluate(async () => {
      const v = window.__vignette;
      const { W, H } = v.piece;
      const pts = [];
      for (const [fx, fy] of [[0.1, 0.1], [0.5, 0.2], [0.9, 0.15], [0.2, 0.6], [0.5, 0.75], [0.85, 0.9]]) pts.push(await v.sample(Math.floor(W * fx), Math.floor(H * fy), 12, 12));
      return pts;
    });
  const dist = (a, b) => a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]), 0) / a.length;
  let prev = await picture();
  for (let k = 0; k < 3; k++) {
    const from = await page.evaluate(() => window.__vignette.world);
    await page.keyboard.press('w');
    await sleep(2500);
    const cur = await picture();
    const to = await page.evaluate(() => window.__vignette.world);
    const d = dist(prev, cur);
    report(`worlds: ${from}->${to} changes the picture (check.mjs patches, 2.5 s after w)`, d > 12, { meanRgbDistance: +d.toFixed(1) });
    prev = cur;
  }
  const errors = await page.evaluate(() => window.__vignette.errors);
  report('worlds: no errors', errors.length === 0 && consoleErrors.length === 0, { errors, console: consoleErrors });
  await context.close();
}

async function r2(track) {
  const { context, page, consoleErrors } = await open(`&track=${track}`);
  await begin(page);
  const info = await page.evaluate(async () => {
    const v = window.__vignette;
    const file = v.piece.cfg.tracks[v.track].file;
    const score = await (await fetch(new URL(`../scores/${file}`, location.href))).json();
    const perPart = {};
    for (const e of score.events) if (e[1] === 'on') perPart[e[2]] = (perPart[e[2]] ?? 0) + 1;
    const byRole = Object.fromEntries(score.parts.map((p) => [p.name, perPart[p.part] ?? 0]));
    return { name: score.name, bpm: score.bpm, lengthBeats: score.lengthBeats, seconds: (score.lengthBeats * 60) / score.bpm, scoreNotes: byRole };
  });
  console.log(`r2 ${info.name} (${browserName}): ${info.seconds.toFixed(1)} s per pass, notes in the score per part ${JSON.stringify(info.scoreNotes)}`);
  const sample = () =>
    page.evaluate(() => {
      const v = window.__vignette;
      const band = v.piece.band;
      return { beat: band.beatAt(v.piece.audio.ctx.currentTime), section: v.section, band: v.notes.band, heard: { ...v.heard }, planets: v.planets };
    });
  const samples = [];
  let prev = null;
  let mismatches = 0;
  const t0 = Date.now();
  for (;;) {
    const s = await sample();
    samples.push(s);
    const roles = Object.keys(s.planets);
    const sum = Object.values(s.heard).reduce((a, b) => a + b, 0);
    const equal = roles.every((r) => s.planets[r].reactions === s.heard[r]) && Object.keys(s.heard).every((r) => roles.includes(r));
    if (!equal || sum !== s.band) mismatches++;
    const delta = Object.fromEntries(roles.map((r) => [r, s.heard[r] - (prev?.heard[r] ?? 0)]));
    const rdelta = Object.fromEntries(roles.map((r) => [r, s.planets[r].reactions - (prev?.planets[r].reactions ?? 0)]));
    console.log(
      `  t=${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s beat ${s.beat.toFixed(1).padStart(6)} ${String(s.section).padEnd(9)} band ${String(s.band).padStart(4)} heard+ ${JSON.stringify(delta)} reactions+ ${JSON.stringify(rdelta)}${equal && sum === s.band ? '' : '  MISMATCH'}`,
    );
    prev = s;
    if (s.beat >= info.lengthBeats + 4) break;
    await sleep(5000);
  }
  const last = samples.at(-1);
  const roles = Object.keys(last.planets);
  report(`r2 ${info.name}: every planet's reactions equal its own part's heard notes, at every sample`, mismatches === 0 && roles.every((r) => last.planets[r].reactions === last.heard[r]), {
    samples: samples.length, mismatches, reactions: Object.fromEntries(roles.map((r) => [r, last.planets[r].reactions])), heard: last.heard,
  });
  const sum = Object.values(last.heard).reduce((a, b) => a + b, 0);
  report(`r2 ${info.name}: heard notes add up to the band's note count`, sum === last.band, { sumHeard: sum, notesBand: last.band });
  report(`r2 ${info.name}: each part's heard notes cover its notes in the score's first pass`, roles.every((r) => last.heard[r] >= info.scoreNotes[r]), {
    heard: last.heard, scoreFirstPass: info.scoreNotes, beat: +last.beat.toFixed(1),
  });
  // Within the first pass: the last sample taken before the score's end.
  const inPass = samples.filter((x) => x.beat <= info.lengthBeats).at(-1);
  report(`r2 ${info.name}: all four planets reacted within the first pass`, roles.length === 4 && roles.every((r) => inPass.planets[r].reactions > 0), {
    beat: +inPass.beat.toFixed(1), ...inPass.planets,
  });
  const errors = await page.evaluate(() => window.__vignette.errors);
  report(`r2 ${info.name}: no errors`, errors.length === 0 && consoleErrors.length === 0, { errors, console: consoleErrors });
  await context.close();
}

async function stress() {
  const { context, page, consoleErrors } = await open();
  await begin(page);
  await sleep(2000);
  // In-page sampler: every frame delta, the most comets and lights at once, and the master's peak polled every 10 ms
  // (each level() reads a 2048-sample window, about 43 ms, so nothing between polls is missed).
  await page.evaluate(() => {
    const v = window.__vignette;
    const s = (window.__stress = { frames: [], maxComets: 0, maxLights: 0, peak: 0, run: true });
    let last = performance.now();
    const raf = (t) => {
      s.frames.push(t - last);
      last = t;
      s.maxComets = Math.max(s.maxComets, v.comets);
      s.maxLights = Math.max(s.maxLights, v.lights().count);
      if (s.run) requestAnimationFrame(raf);
    };
    requestAnimationFrame((t) => {
      last = t;
      requestAnimationFrame(raf);
    });
    s.timer = setInterval(() => (s.peak = Math.max(s.peak, v.level()?.peak ?? 0)), 10);
  });
  const before = await snapshot(page);
  const box = await page.locator('#game canvas').boundingBox();
  const keys = ['1', '2', '3', '4', ' ', 'Enter'];
  let i = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    if (i % 2) await page.keyboard.press(keys[(i >> 1) % keys.length]);
    else {
      const a = (i * 0.37) % 1, b = (i * 0.61) % 1;
      await drag(page, box, [0.05 + a * 0.4, 0.1 + b * 0.5, 0.35 + a * 0.4, 0.3 + b * 0.5], 4);
    }
    i++;
    await sleep(60);
  }
  await sleep(1500);
  const s = await page.evaluate(() => {
    const st = window.__stress;
    st.run = false;
    clearInterval(st.timer);
    const f = [...st.frames].sort((a, b) => a - b);
    return { frames: f.length, p50: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)], max: f.at(-1), maxComets: st.maxComets, maxLights: st.maxLights, peak: st.peak };
  });
  const after = await snapshot(page);
  const flung = after.flung - before.flung;
  console.log(`stress (${browserName}): ${i} visitor actions in 10 s, ${flung} comets flung, ${after.passes - before.passes} passes, ${after.sung - before.sung} comet notes heard`);
  console.log(`  frames ${s.frames}, p50 ${s.p50.toFixed(2)} ms, p95 ${s.p95.toFixed(2)} ms, max ${s.max.toFixed(2)} ms; most comets at once ${s.maxComets} (cap ${after.cometCap}); most lights ${s.maxLights} (maxLights ${after.lights.cfg}); master peak ${s.peak.toFixed(3)}`);
  report('stress: comets flung continuously', flung >= 40 && after.actions - before.actions >= 40, { actions: i, flung });
  report('stress: active comets never above the cap', s.maxComets <= after.cometCap && s.maxComets > 0, { maxComets: s.maxComets, cap: after.cometCap });
  report('stress: lights never above maxLights', s.maxLights <= after.lights.cfg && after.lights.max === after.lights.cfg, { maxLights: s.maxLights, cfg: after.lights.cfg });
  report('stress: master peak under 0.99', s.peak < 0.99, { peak: +s.peak.toFixed(3) });
  report('stress: frame time p95 under 40 ms', s.p95 < 40, { p95: +s.p95.toFixed(2), frames: s.frames });
  report('stress: no errors', after.errors.length === 0 && consoleErrors.length === 0, { errors: after.errors, console: consoleErrors });
  await context.close();
}

async function reduced() {
  const { context, page, consoleErrors } = await open('', { reducedMotion: 'reduce' });
  await begin(page);
  await sleep(1500);
  const pos = () => page.evaluate(() => window.__vignette.piece.planets.map((p) => [Math.round(p.x), Math.round(p.y)]));
  const p0 = await pos();
  const before = await snapshot(page);
  await page.keyboard.press('1');
  const box = await page.locator('#game canvas').boundingBox();
  await drag(page, box, [0.15, 0.2, 0.3, 0.4]);
  await sleep(2500);
  const p1 = await pos();
  const after = await snapshot(page);
  console.log(`reduced probe: ${JSON.stringify(after)}`);
  report('reduced: probe.reduced is true', after.reduced === true, { reduced: after.reduced });
  report('reduced: orbits hold still', JSON.stringify(p0) === JSON.stringify(p1), { before: p0, after: p1 });
  report('reduced: flings still play', after.flung - before.flung === 2 && after.sung > before.sung && after.notes.hand > before.notes.hand, {
    flung: after.flung - before.flung, sung: after.sung - before.sung, handNotes: after.notes.hand - before.notes.hand,
  });
  report('reduced: no errors', after.errors.length === 0 && consoleErrors.length === 0, { errors: after.errors, console: consoleErrors });
  await context.close();
}

async function release() {
  const { context, page, consoleErrors } = await open();
  await begin(page);
  await sleep(1000);
  const box = await page.locator('#game canvas').boundingBox();
  const before = await snapshot(page);
  // From inside the stage to the page margin right of the letterboxed canvas (the 1280x720 page is wider than 16:9 above the rail).
  const x0 = box.x + box.width * 0.6, y0 = box.y + box.height * 0.5, x1 = box.x + box.width + 20, y1 = y0 - 30;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++) await page.mouse.move(x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8);
  const outside = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? null, [x1, y1]);
  await page.mouse.up();
  await sleep(200);
  const after = await snapshot(page);
  report('release: a drag released outside the canvas still flings', after.flung === before.flung + 1 && x1 > box.x + box.width && outside !== 'CANVAS', {
    flung: after.flung - before.flung, releasedOn: outside, at: [Math.round(x1), Math.round(y1)], canvasRight: Math.round(box.x + box.width),
  });
  report('release: no errors', after.errors.length === 0 && consoleErrors.length === 0, { errors: after.errors, console: consoleErrors });
  await context.close();
}

async function touch() {
  const viewport = { width: 390, height: 844 };
  const { context, page, consoleErrors } = await open('', { viewport, hasTouch: true, ...(browserName === 'chromium' ? { isMobile: true, deviceScaleFactor: 3 } : {}) });
  await begin(page, true);
  await sleep(1500);
  const box = await page.locator('#game canvas').boundingBox();
  const rail = await page.locator('.rail').boundingBox();
  const inside = (b) => b && b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= viewport.width + 0.5 && b.y + b.height <= viewport.height + 0.5;
  report('touch: the stage and the controls fit the phone viewport', inside(box) && inside(rail) && box.y + box.height <= rail.y + 0.5, { canvas: box, rail });
  const before = await snapshot(page);
  const path = Array.from({ length: 9 }, (_, k) => [box.x + box.width * (0.15 + 0.2 * (k / 8)), box.y + box.height * (0.2 + 0.25 * (k / 8))]);
  let how;
  if (browserName === 'chromium') {
    how = 'CDP Input.dispatchTouchEvent';
    const cdp = await context.newCDPSession(page);
    const at = ([x, y]) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(path[0]) });
    for (const p of path.slice(1)) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) });
      await sleep(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    how = 'TouchEvents dispatched on the canvas (untrusted)';
    await page.evaluate(async (pts) => {
      const canvas = document.querySelector('#game canvas');
      const touchAt = ([x, y]) => new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 4, radiusY: 4, force: 1 });
      const fire = (type, t, live) => canvas.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: live ? [t] : [], targetTouches: live ? [t] : [], changedTouches: [t] }));
      fire('touchstart', touchAt(pts[0]), true);
      for (const p of pts.slice(1)) {
        fire('touchmove', touchAt(p), true);
        await new Promise((r) => setTimeout(r, 16));
      }
      fire('touchend', touchAt(pts.at(-1)), false);
    }, path);
  }
  await sleep(250);
  const mid = await snapshot(page);
  await sleep(2500);
  const after = await snapshot(page);
  report(`touch: a touch drag on the canvas flings a comet (${how})`, mid.flung === before.flung + 1 && mid.comets >= 1 && mid.actions > before.actions, {
    flung: mid.flung - before.flung, activeComets: mid.comets, actions: mid.actions - before.actions, passesAfter2_5s: after.passes - before.passes,
  });
  report('touch: no errors', after.errors.length === 0 && consoleErrors.length === 0, { errors: after.errors, console: consoleErrors });
  await context.close();
}

for (const part of parts) {
  try {
    if (part === 'worlds') await worlds();
    else if (part === 'stress') await stress();
    else if (part === 'reduced') await reduced();
    else if (part === 'touch') await touch();
    else if (part === 'release') await release();
    else if (part === 'r2') {
      await r2(0);
      await r2(1);
    } else throw new Error(`unknown part ${part}`);
  } catch (err) {
    report(`${part}: ran to the end`, false, String(err));
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
