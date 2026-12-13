// Orbit Song's longer checks, in a real browser, muted (pages load with ?mute and the browser itself is muted, as in
// check.mjs):
//   node scripts/orbit-checks.mjs <base-url> [--browser chromium|firefox] [--only layout|aim|r2|stress|reduced|touch|worlds|release] [--headed]
// layout   The orbits as the page computes them (planet.at, companionAt), swept over 3000 s in every world: planet
//          discs never overlap each other, no planet touches a sun (its whole idle sprite against the sun's whole idle
//          and flare frames, measured from the textures' alpha in the page), every disc stays on the stage, no three
//          planets within 30 degrees in the first 2 minutes, all four spread over 120+ degrees from 5 s to 70 s.
// aim      Keys 1 to 4 at 8 orbit phases in each world (the phase is set on the piece, so every layout is covered):
//          each key's comet passes its own planet and its note is heard there. Reports the hit rate.
// r2       For each song alone, one full first pass after Begin (Cold Orbit ~116 s, Escape Velocity 60 s): every
//          planet's reaction counter equals the heard notes of its own part, each part's heard notes match the
//          score file's note-ons up to the sampled beat (within -0.25 s .. +0.1 s for notes in flight), the heard
//          notes add up to the band's note count (counted separately by the stage), and every planet has reacted
//          within the first pass. About 3.5 minutes.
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
if (!baseArg) throw new Error('usage: orbit-checks.mjs <base-url> [--browser chromium|firefox] [--only layout|aim|r2|stress|reduced|touch|worlds|release]');
const base = baseArg.replace(/\/$/, '');
const parts = only ? only.split(',') : ['layout', 'worlds', 'aim', 'release', 'reduced', 'touch', 'stress', 'r2'];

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
    const fpb = (score.sampleRate * 60) / score.bpm;
    const onBeats = Object.fromEntries(score.parts.map((p) => [p.name, []]));
    for (const e of score.events) if (e[1] === 'on') onBeats[score.parts.find((p) => p.part === e[2]).name].push(e[0] / fpb);
    for (const list of Object.values(onBeats)) list.sort((a, b) => a - b);
    return { name: score.name, bpm: score.bpm, lengthBeats: score.lengthBeats, seconds: (score.lengthBeats * 60) / score.bpm, onBeats };
  });
  // Note-ons of a part in the score up to an absolute beat (the score loops).
  const upTo = (role, beat) => {
    if (beat < 0) return 0;
    const list = info.onBeats[role];
    const loops = Math.floor(beat / info.lengthBeats);
    const rem = beat - loops * info.lengthBeats;
    let n = 0;
    while (n < list.length && list[n] <= rem) n++;
    return loops * list.length + n;
  };
  const scoreNotes = Object.fromEntries(Object.entries(info.onBeats).map(([r, l]) => [r, l.length]));
  console.log(`r2 ${info.name} (${browserName}): ${info.seconds.toFixed(1)} s per pass, notes in the score per part ${JSON.stringify(scoreNotes)}`);
  const lo = (0.25 * info.bpm) / 60, hi = (0.1 * info.bpm) / 60;
  const sample = () =>
    page.evaluate(() => {
      const v = window.__vignette;
      const band = v.piece.band;
      return { beat: band.beatAt(v.piece.audio.ctx.currentTime), section: v.section, band: v.notes.band, heard: { ...v.heard }, planets: v.planets };
    });
  const samples = [];
  let prev = null;
  let mismatches = 0, offScore = 0;
  const t0 = Date.now();
  for (;;) {
    const s = await sample();
    samples.push(s);
    const roles = Object.keys(s.planets);
    const sum = Object.values(s.heard).reduce((a, b) => a + b, 0);
    const equal = roles.every((r) => s.planets[r].reactions === s.heard[r]) && Object.keys(s.heard).every((r) => roles.includes(r));
    if (!equal || sum !== s.band) mismatches++;
    // Heard minus the score's note-ons up to this beat, per part; in range when inside the in-flight window.
    const vsScore = Object.fromEntries(roles.map((r) => [r, s.heard[r] - upTo(r, s.beat)]));
    const inRange = roles.every((r) => s.heard[r] >= upTo(r, s.beat - lo) && s.heard[r] <= upTo(r, s.beat + hi));
    if (!inRange) offScore++;
    const delta = Object.fromEntries(roles.map((r) => [r, s.heard[r] - (prev?.heard[r] ?? 0)]));
    console.log(
      `  t=${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s beat ${s.beat.toFixed(1).padStart(6)} ${String(s.section).padEnd(9)} band ${String(s.band).padStart(4)} heard+ ${JSON.stringify(delta)} heard-score ${JSON.stringify(vsScore)}${equal && sum === s.band ? '' : '  MISMATCH'}${inRange ? '' : '  OFF-SCORE'}`,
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
  // The last sample inside the first pass, against the score's note-ons up to that beat.
  const inPass = samples.filter((x) => x.beat <= info.lengthBeats).at(-1);
  report(`r2 ${info.name}: each part's heard notes match the score's note-ons up to the sampled beat, at every sample`, offScore === 0, {
    samples: samples.length, offScore, beat: +inPass.beat.toFixed(1), heard: inPass.heard, score: Object.fromEntries(roles.map((r) => [r, upTo(r, inPass.beat)])), firstPass: scoreNotes,
  });
  report(`r2 ${info.name}: all four planets reacted within the first pass`, roles.length === 4 && roles.every((r) => inPass.planets[r].reactions > 0), {
    beat: +inPass.beat.toFixed(1), ...inPass.planets,
  });
  const errors = await page.evaluate(() => window.__vignette.errors);
  report(`r2 ${info.name}: no errors`, errors.length === 0 && consoleErrors.length === 0, { errors, console: consoleErrors });
  await context.close();
}

async function layout() {
  const { context, page, consoleErrors } = await open();
  const r = await page.evaluate(() => {
    const piece = window.__vignette.piece;
    const { W, H } = piece;
    // The body discs the art draws (sheet notes: drift r12, pulse r8 with its ring outside, core r10, beacon r7).
    const DISC = { drift: 12, pulse: 8, core: 10, beacon: 7 };
    // A tag's whole extent: the farthest opaque pixel from the frame's centre, over all its frames.
    const sheets = {};
    const extent = (key) => {
      let r = 0;
      for (const { frame } of piece.anims.get(key).frames) {
        const img = frame.source.image;
        if (!sheets[frame.texture.key]) {
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          c.getContext('2d').drawImage(img, 0, 0);
          sheets[frame.texture.key] = c.getContext('2d');
        }
        const d = sheets[frame.texture.key].getImageData(frame.cutX, frame.cutY, frame.cutWidth, frame.cutHeight).data;
        for (let y = 0; y < frame.cutHeight; y++) for (let x = 0; x < frame.cutWidth; x++) if (d[(y * frame.cutWidth + x) * 4 + 3] > 0) r = Math.max(r, Math.hypot(x + 0.5 - frame.cutWidth / 2, y + 0.5 - frame.cutHeight / 2));
      }
      return r;
    };
    const worlds = ['nebula', 'giant', 'binary'];
    const planets = piece.planets;
    const { sun: SUN, companion } = window.__vignette.orbit;
    const out = [];
    for (let w = 0; w < 3; w++) {
      const sunR = Math.max(extent(`sun_idle_${worlds[w]}`), extent(`sun_flare_${worlds[w]}`));
      const compR = w === 2 ? Math.max(extent('companion_idle_binary'), extent('companion_flare_binary')) : 0;
      const ext = Object.fromEntries(planets.map((p) => [p.role, extent(`${p.role}_idle_${worlds[w]}`)]));
      let disc = { d: 1e9 }, whole = { d: 1e9 }, sun = { d: 1e9 }, comp = { d: 1e9 }, stage = { d: 1e9 };
      for (let T = 0; T < 3000; T += 0.05) {
        const pos = planets.map((p) => p.at(T));
        let sx = SUN.x, sy = SUN.y, cx = 0, cy = 0;
        if (w === 2) {
          [cx, cy] = piece.companionAt(T);
          sx = SUN.x - (cx - SUN.x) * companion.bary;
          sy = SUN.y - (cy - SUN.y) * companion.bary;
        }
        for (let i = 0; i < 4; i++) {
          const a = planets[i].role;
          const [x, y] = pos[i];
          const ds = Math.hypot(x - sx, y - sy) - sunR - ext[a];
          if (ds < sun.d) sun = { d: ds, T, planet: a };
          if (w === 2) {
            const dc = Math.hypot(x - cx, y - cy) - compR - ext[a];
            if (dc < comp.d) comp = { d: dc, T, planet: a };
          }
          const edge = Math.min(x - DISC[a], W - x - DISC[a], y - DISC[a], H - y - DISC[a]);
          if (edge < stage.d) stage = { d: edge, T, planet: a };
          for (let j = i + 1; j < 4; j++) {
            const b = planets[j].role;
            const d = Math.hypot(x - pos[j][0], y - pos[j][1]);
            if (d - DISC[a] - DISC[b] < disc.d) disc = { d: d - DISC[a] - DISC[b], T, pair: `${a}-${b}` };
            if (d - ext[a] - ext[b] < whole.d) whole = { d: d - ext[a] - ext[b], T, pair: `${a}-${b}` };
          }
        }
      }
      const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]));
      out.push({ world: worlds[w], sunExtent: +sunR.toFixed(1), companionExtent: +compR.toFixed(1), planetExtent: Object.fromEntries(Object.entries(ext).map(([k, v]) => [k, +v.toFixed(1)])), discs: round(disc), wholeSprites: round(whole), sun: round(sun), companion: w === 2 ? round(comp) : null, stage: round(stage) });
    }
    // Angular spread (the same in every world).
    let minArc = { deg: 360 }, triple = { deg: 360 };
    for (let T = 0; T <= 120; T += 0.1) {
      const angs = planets.map((p) => {
        const [x, y] = p.at(T);
        return (Math.atan2((y - SUN.y) / p.orbit.b, (x - SUN.x) / p.orbit.a) + 2 * Math.PI) % (2 * Math.PI);
      }).sort((a, b) => a - b);
      let gap = 0;
      for (let i = 0; i < 4; i++) gap = Math.max(gap, i < 3 ? angs[i + 1] - angs[i] : angs[0] + 2 * Math.PI - angs[3]);
      const arc = ((2 * Math.PI - gap) * 180) / Math.PI;
      if (T >= 5 && T <= 70 && arc < minArc.deg) minArc = { deg: +arc.toFixed(1), T: +T.toFixed(1) };
      for (let s = 0; s < 4; s++) {
        const t3 = ((((angs[(s + 2) % 4] - angs[s]) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) * 180) / Math.PI;
        if (t3 < triple.deg) triple = { deg: +t3.toFixed(1), T: +T.toFixed(1) };
      }
    }
    return { worlds: out, minArc, triple };
  });
  for (const w of r.worlds) {
    console.log(`layout ${w.world}: ${JSON.stringify(w)}`);
    report(`layout ${w.world}: planet discs never overlap over 3000 s`, w.discs.d >= 0, w.discs);
    report(`layout ${w.world}: no planet's sprite touches the sun's (idle and flare)`, w.sun.d >= 0, w.sun);
    if (w.companion) report(`layout ${w.world}: no planet's sprite touches the companion's (idle and flare)`, w.companion.d >= 0, w.companion);
    report(`layout ${w.world}: every planet disc stays on the stage`, w.stage.d >= 0, w.stage);
    console.log(`  whole planet sprites (ring, glow) closest approach ${JSON.stringify(w.wholeSprites)}`);
  }
  report('layout: all four planets spread over 120+ degrees from 5 s to 70 s', r.minArc.deg >= 120, r.minArc);
  report('layout: no three planets within 30 degrees in the first 2 minutes', r.triple.deg >= 30, r.triple);
  report('layout: no errors', consoleErrors.length === 0, { console: consoleErrors });
  await context.close();
}

async function aim() {
  const { context, page, consoleErrors } = await open();
  await begin(page);
  await sleep(1500);
  const keys = await page.evaluate(() => window.__vignette.orbit.keys);
  const results = [];
  for (let w = 0; w < 3; w++) {
    for (let k = 0; k < 8; k++) {
      // Each phase of the 540 s pattern, spread out; the test sets the orbital clock, then plays the keys.
      const T = 7 + k * 67.3;
      for (let n = 1; n <= 4; n++) {
        await page.evaluate((T) => {
          window.__vignette.piece.orbitT = T;
          document.activeElement?.blur();
        }, T);
        const id = (await page.evaluate(() => window.__vignette.flung)) + 1;
        await page.keyboard.press(String(n));
        const target = keys[n - 1];
        const got = await page
          .waitForFunction(({ id, target }) => window.__vignette.passLog.some((p) => p.id === id && p.role === target && p.sung), { id, target }, { timeout: 3500 })
          .then(() => true, () => false);
        const log = await page.evaluate((id) => window.__vignette.passLog.filter((p) => p.id === id), id);
        results.push({ world: w, T: +T.toFixed(1), key: n, target, hit: got, passes: log.map((p) => `${p.role}${p.sung ? '+' : ''}`).join(' ') });
        await sleep(150);
      }
    }
    await page.keyboard.press('w');
    await sleep(300);
  }
  const misses = results.filter((x) => !x.hit);
  for (const m of misses) console.log(`  miss ${JSON.stringify(m)}`);
  const byKey = Object.fromEntries([1, 2, 3, 4].map((n) => [`${n}:${keys[n - 1]}`, `${results.filter((x) => x.key === n && x.hit).length}/${results.filter((x) => x.key === n).length}`]));
  console.log(`aim (${browserName}): hits per key ${JSON.stringify(byKey)}`);
  report('aim: every key flings a comet that passes its own planet and sings there', misses.length === 0, { hits: results.length - misses.length, trials: results.length, byKey });
  const errors = await page.evaluate(() => window.__vignette.errors);
  report('aim: no errors', errors.length === 0 && consoleErrors.length === 0, { errors, console: consoleErrors });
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
  // A cancelled touch (the system takes the gesture mid-drag) must fling nothing.
  const preCancel = await snapshot(page);
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    const at = ([x, y]) => [{ x, y, id: 2, radiusX: 4, radiusY: 4, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(path[0]) });
    for (const p of path.slice(1)) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(p) });
      await sleep(16);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  } else {
    await page.evaluate(async (pts) => {
      const canvas = document.querySelector('#game canvas');
      const touchAt = ([x, y]) => new Touch({ identifier: 2, target: canvas, clientX: x, clientY: y, pageX: x, pageY: y });
      const fire = (type, t, live) => canvas.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: type !== 'touchcancel', touches: live ? [t] : [], targetTouches: live ? [t] : [], changedTouches: [t] }));
      fire('touchstart', touchAt(pts[0]), true);
      for (const p of pts.slice(1)) {
        fire('touchmove', touchAt(p), true);
        await new Promise((r) => setTimeout(r, 16));
      }
      fire('touchcancel', touchAt(pts.at(-1)), false);
    }, path);
  }
  await sleep(250);
  const postCancel = await snapshot(page);
  report('touch: a cancelled touch drag flings nothing', postCancel.flung === preCancel.flung, { flung: postCancel.flung - preCancel.flung, actions: postCancel.actions - preCancel.actions });
  // Phaser 4.2.1's TouchManager calls preventDefault on every touchcancel, which is never cancelable; Chromium logs
  // that intervention as a console error. It is Phaser's (plugin friction), so it is listed apart from the piece's errors.
  const phaserCancel = consoleErrors.filter((t) => /Ignored attempt to cancel a touchcancel event/.test(t));
  const others = consoleErrors.filter((t) => !phaserCancel.includes(t));
  if (phaserCancel.length) console.log(`  Phaser touchcancel intervention logged ${phaserCancel.length}x: ${phaserCancel[0]}`);
  report('touch: no errors (apart from Phaser\'s touchcancel intervention)', postCancel.errors.length === 0 && others.length === 0, { errors: postCancel.errors, console: others });
  await context.close();
}

for (const part of parts) {
  try {
    if (part === 'worlds') await worlds();
    else if (part === 'layout') await layout();
    else if (part === 'aim') await aim();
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
