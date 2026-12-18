// Checks each live piece in a real browser, muted (the page measures its master before the mute):
//   node scripts/check.mjs <base-url> [slug...] [--browser chromium|firefox] [--shots <dir>]
// For each piece: no errors and a compiled shader; sound after Begin; the visitor's action plays the second
// felucca; a track switch goes quiet, then sounds different; a world switch changes the picture; frame time holds;
// the scene's lights stay within its maxLights; and, for a piece whose cfg.check names an effect, the vizard
// backdrop visibly changes when the visitor fires it (compared with the sky's own motion over the same interval).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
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
const shots = opt('--shots', null);
const headed = args.includes('--headed') && args.splice(args.indexOf('--headed'), 1).length > 0;
const [base, ...slugsArg] = args;
const slugs = slugsArg.length ? slugsArg : ['lantern-choir', 'weather-engine', 'clockwork-orchestra', 'night-garden', 'orbit-song'];
if (!base) throw new Error('usage: check.mjs <base-url> [slug...]');
if (shots) mkdirSync(shots, { recursive: true });

// The browser itself is muted too, so the Mute-button check never reaches a speaker.
const browser = await { chromium, firefox, webkit }[browserName].launch({
  headless: !headed,
  ...(browserName === 'chromium'
    ? { args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] }
    : browserName === 'firefox'
      ? // CI runners have no GPU: let headless Firefox use software WebGL.
        { firefoxUserPrefs: { 'media.volume_scale': '0.0', 'webgl.force-enabled': true, 'webgl.disable-fail-if-major-performance-caveat': true } }
      : {}),
});
let failed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const slug of slugs) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const consoleErrors = [];
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok: !!ok, detail });
    if (!ok) failed++;
  };
  const probe = (fn, arg) => page.evaluate(fn, arg);
  const spectrum = async (ms = 1200) => {
    const acc = new Array(16).fill(0);
    let n = 0;
    for (let t = 0; t < ms; t += 100, n++) {
      const b = await probe(() => Array.from(window.__vignette.piece.viz.state.bands));
      b.forEach((v, i) => (acc[i] += v));
      await sleep(100);
    }
    return acc.map((v) => v / n);
  };
  const cosine = (a, b) => {
    let d = 0, na = 0, nb = 0;
    a.forEach((v, i) => { d += v * b[i]; na += v * v; nb += b[i] * b[i]; });
    return d / Math.sqrt(na * nb || 1);
  };
  const picture = () =>
    probe(async () => {
      const v = window.__vignette;
      const { W, H } = v.piece;
      const pts = [];
      for (const [fx, fy] of [[0.1, 0.1], [0.5, 0.2], [0.9, 0.15], [0.2, 0.6], [0.5, 0.75], [0.85, 0.9]]) {
        pts.push(await v.sample(Math.floor(W * fx), Math.floor(H * fy), 12, 12));
      }
      return pts;
    });
  const pixelDistance = (a, b) => a.reduce((s, p, i) => s + Math.hypot(p[0] - b[i][0], p[1] - b[i][1], p[2] - b[i][2]), 0) / a.length;
  // Every light the scene holds (Phaser culls lights beyond render.maxLights silently, so count them all, lit or not).
  const lightPeak = { count: 0, max: null, cfg: null };
  const countLights = async () => {
    const l = await probe(() => {
      const p = window.__vignette.piece;
      return { count: p.lights.getLightCount(), max: p.lights.maxLights, cfg: p.cfg.maxLights ?? 10 };
    });
    lightPeak.count = Math.max(lightPeak.count, l.count);
    lightPeak.max = l.max;
    lightPeak.cfg = l.cfg;
  };
  // Sweeps the open sky around a point for `ms`: whole-stage snapshots about every 80 ms, each giving the mean RGB of
  // small patches on rings 16 to 76 px out and whether a visible sprite covers each one (probe.occupied), so only
  // open sky is compared. A short effect is caught wherever it reaches while it runs. Occupancy is read on the
  // renderer's postrender event, which Phaser emits in the same postRender() call that reads the snapshot's pixels.
  const sweep = (cx, cy, ms) =>
    probe(
      async ({ cx, cy, ms }) => {
        const v = window.__vignette;
        const { W, H } = v.piece;
        const P = 6;
        const spots = [];
        for (let d = 16; d <= 76; d += 6) {
          for (let k = 0; k < 16; k++) {
            const x = Math.round(cx + Math.cos((k * Math.PI) / 8) * d - P / 2);
            const y = Math.round(cy + Math.sin((k * Math.PI) / 8) * d - P / 2);
            if (x >= 0 && y >= 0 && x + P <= W && y + P <= H) spots.push([x, y]);
          }
        }
        const renderer = window.__game.renderer;
        const shot = () =>
          new Promise((resolve) => {
            let open = null;
            renderer.once('postrender', () => {
              open = spots.map(([x, y]) => !(v.occupied?.(x - 1, y - 1, P + 2, P + 2) ?? false));
            });
            renderer.snapshotArea(0, 0, W, H, (img) => {
              const c = document.createElement('canvas');
              c.width = W;
              c.height = H;
              const g = c.getContext('2d');
              g.drawImage(img, 0, 0);
              const data = g.getImageData(0, 0, W, H).data;
              resolve(
                spots.map(([x, y], k) => {
                  const m = [0, 0, 0];
                  for (let j = y; j < y + P; j++) for (let i = x; i < x + P; i++) for (let ch = 0; ch < 3; ch++) m[ch] += data[(j * W + i) * 4 + ch];
                  return { rgb: m.map((t) => t / (P * P)), open: open[k] };
                }),
              );
            });
          });
        const frames = [];
        const t0 = performance.now();
        while (performance.now() - t0 < ms) {
          frames.push(await shot());
          await new Promise((r) => setTimeout(r, 80));
        }
        return { spots, frames, effectCount: v.effectCount ?? 0 };
      },
      { cx, cy, ms },
    );
  // The largest change of any open patch across a sweep, measured against a reference frame.
  const sweepDelta = (frames, ref) => {
    let best = { d: 0, i: -1 };
    for (const f of frames) {
      f.forEach((p, i) => {
        if (!p.open || !ref[i].open) return;
        const d = Math.hypot(p.rgb[0] - ref[i].rgb[0], p.rgb[1] - ref[i].rgb[1], p.rgb[2] - ref[i].rgb[2]);
        if (d > best.d) best = { d, i };
      });
    }
    return best;
  };

  try {
    // Keep the narrow gallery round trip under the same console policy as
    // the rest of this Phaser piece. play-check.mjs covers the 3D route.
    if (slug === 'lantern-choir') {
      const root = base.replace(/\/$/, '') + '/';
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(root, { waitUntil: 'networkidle' });
      await page.locator('.play-games a[href="lantern-choir/"]').click();
      await page.waitForURL(root + 'lantern-choir/', { waitUntil: 'networkidle' });
      await page.locator('a.home:visible').first().click();
      await page.waitForURL(root, { waitUntil: 'networkidle' });
      check('Lantern Choir returns to the mixed gallery', await page.locator('.play-games a.card').count() === 11 &&
        consoleErrors.length === 0, { url: page.url(), consoleErrors });
      await page.setViewportSize({ width: 1280, height: 720 });
    }
    await page.goto(`${base.replace(/\/$/, '')}/${slug}/?mute`);
    await page.waitForFunction(() => window.__vignette?.ready, null, { timeout: 30000 }).catch(async (err) => {
      throw new Error(`${err.message} (page errors: ${JSON.stringify(consoleErrors)}; probe: ${JSON.stringify(await probe(() => window.__vignette?.errors ?? null))})`);
    });
    const pre = await probe(() => ({ errors: window.__vignette.errors, glsl: window.__vignette.glslError }));
    check('loads without errors, shader compiles', pre.errors.length === 0 && !pre.glsl, pre);
    await countLights();

    await page.click('.begin');
    await page.waitForFunction(() => window.__vignette.started || window.__vignette.errors.length, null, { timeout: 30000 });
    await sleep(3500);
    const lvl = await probe(() => window.__vignette.level());
    check('sound after Begin (master, before mute)', lvl && lvl.rms > 0.004, lvl);

    const play = await probe(() => window.__vignette.piece.cfg.check);
    const handBefore = await probe(() => window.__vignette.notes.hand);
    const actionsBefore = await probe(() => window.__vignette.actions);
    let handPeak = 0;
    for (const step of play.actions) {
      if (step.key) await page.keyboard.press(step.key);
      if (step.click) {
        const box = await page.locator('#game canvas').boundingBox();
        await page.mouse.click(box.x + box.width * step.click[0], box.y + box.height * step.click[1]);
      }
      if (step.drag) {
        const box = await page.locator('#game canvas').boundingBox();
        const [x0, y0, x1, y1] = step.drag;
        await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
        await page.mouse.down();
        for (let k = 1; k <= 12; k++) await page.mouse.move(box.x + box.width * (x0 + ((x1 - x0) * k) / 12), box.y + box.height * (y0 + ((y1 - y0) * k) / 12));
        await page.mouse.up();
      }
      for (let k = 0; k < 4; k++) {
        await sleep(step.wait ? step.wait / 4 : 100);
        handPeak = Math.max(handPeak, (await probe(() => window.__vignette.handLevel()))?.peak ?? 0);
      }
    }
    await sleep(play.settle ?? 600);
    handPeak = Math.max(handPeak, (await probe(() => window.__vignette.handLevel()))?.peak ?? 0);
    const handAfter = await probe(() => window.__vignette.notes.hand);
    const actionsAfter = await probe(() => window.__vignette.actions);
    await countLights();
    check('visitor actions land and play the second felucca', actionsAfter > actionsBefore && handAfter > handBefore && handPeak > 0.001, {
      actions: actionsAfter - actionsBefore, notes: handAfter - handBefore, handPeak,
    });

    const before = await spectrum();
    const trackBefore = await probe(() => window.__vignette.track);
    const oldDeck = await probe(() => window.__vignette.piece.band.active);
    await page.keyboard.press('t');
    await page.waitForFunction((i) => window.__vignette.piece.band.active !== i, oldDeck, { timeout: 3000 });
    await sleep(600);
    // The old song must be out of the mix (its deck's fader closed) once the switch settles.
    const oldInMix = await probe((i) => window.__vignette.deckLevel(i), oldDeck);
    const decks = await probe(() => ({ active: window.__vignette.piece.band.active, post: [0, 1].map((i) => +window.__vignette.deckLevel(i).peak.toFixed(4)) }));
    await sleep(2000);
    const after = await spectrum();
    const trackAfter = await probe(() => window.__vignette.track);
    const lvl2 = await probe(() => window.__vignette.level());
    const sim = cosine(before, after);
    check('track switch: old song leaves the mix, new one sounds different', trackAfter !== trackBefore && oldInMix.peak < 0.002 && lvl2.rms > 0.001 && sim < 0.995, {
      track: [trackBefore, trackAfter], oldDeck, decks, oldDeckInMix: +oldInMix.peak.toFixed(5), rmsAfter: +lvl2.rms.toFixed(4), similarity: +sim.toFixed(4),
    });

    const pic1 = await picture();
    if (shots) await page.screenshot({ path: join(shots, `${slug}-world0.png`) });
    await page.keyboard.press('w');
    await sleep(2500);
    const pic2 = await picture();
    if (shots) await page.screenshot({ path: join(shots, `${slug}-world1.png`) });
    const dist = pixelDistance(pic1, pic2);
    check('world switch changes the picture', dist > 12, { meanRgbDistance: +dist.toFixed(1) });
    await countLights();
    check('lights stay within the configured maxLights', lightPeak.count <= lightPeak.cfg && lightPeak.max === lightPeak.cfg, lightPeak);

    const knob = await page.locator('.knob input').first();
    await knob.focus();
    for (let k = 0; k < 10; k++) await page.keyboard.press('ArrowRight');
    check('knobs respond to the keyboard', Number(await knob.inputValue()) > 0, await knob.inputValue());

    await sleep(2000);
    const stats = await probe(() => window.__vignette.frameStats());
    check('frame time holds (p95 under 40 ms)', stats && stats.p95 < 40, stats);
    let peak = 0;
    for (let k = 0; k < 20; k++) {
      peak = Math.max(peak, (await probe(() => window.__vignette.level()))?.peak ?? 0);
      await sleep(50);
    }
    check('master stays under full scale', peak < 0.99, { peak: +peak.toFixed(3) });
    // Mute toggles both ways (the page started muted).
    const pressed = [];
    for (let k = 0; k < 2; k++) {
      await page.click('.mute');
      pressed.push(await page.getAttribute('.mute', 'aria-pressed'));
    }
    check('Mute toggles both ways', pressed[0] === 'false' && pressed[1] === 'true', pressed);

    // A hidden tab pauses the audio clock and a visible one resumes it.
    const setHidden = (h) =>
      probe((hidden) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
        document.dispatchEvent(new Event('visibilitychange'));
      }, h);
    await setHidden(true);
    await sleep(400);
    const hiddenState = await probe(() => window.__vignette.piece.audio.ctx.state);
    await setHidden(false);
    await sleep(1200);
    let shownState = await probe(() => window.__vignette.piece.audio.ctx.state);
    let resumedBy = 'returning to the tab';
    if (shownState !== 'running') {
      // Some browsers need a gesture to resume; the page resumes on the visitor's next key.
      await page.keyboard.press('Shift');
      await sleep(600);
      shownState = await probe(() => window.__vignette.piece.audio.ctx.state);
      resumedBy = 'the next key';
    }
    const lvl3 = await probe(() => window.__vignette.level());
    check('hidden tab pauses, visible resumes', hiddenState === 'suspended' && shownState === 'running' && lvl3.peak < 0.99, { hiddenState, shownState, resumedBy, peak: +lvl3.peak.toFixed(3) });

    // The backdrop effect, fired through the visitor's own path (a key), must change open sky near where it fires
    // by clearly more than the sky's own motion (stars, nebula, music-driven glow) over the same interval.
    if (play.effect) {
      // play.effect.ms outlasts the effect, so the sweep after it shows the sky without it.
      const MS = play.effect.ms ?? 2200;
      // The Mute button still has focus, and keys on a focused control belong to it: hand the key to the stage.
      await probe(() => document.activeElement?.blur());
      // The visitor's key fires it; a key whose comet misses gets up to two more tries before the check fails.
      let at = null;
      const tries = [];
      for (let attempt = 0; attempt < 3 && !at; attempt++) {
        const n0 = await probe(() => window.__vignette.effectCount ?? 0);
        await page.keyboard.press(play.effect.key);
        const hit = await page
          .waitForFunction((n) => (window.__vignette.effectCount ?? 0) > n, n0, { polling: 'raf', timeout: play.effect.within ?? 4000 })
          .then(() => true, () => false);
        tries.push(hit);
        if (hit) at = await probe(() => window.__vignette.effects.at(-1));
      }
      if (!at) throw new Error(`effect key ${play.effect.key} fired no effect in ${tries.length} tries`);
      const fired = await sweep(at.x, at.y, MS);
      // The control: a sweep of the same length, accepted only when no effect fired during it or the sweep before it
      // (the fired sweep counts only if the effect it measured was its last), so none is showing; else the next is tried.
      const series = [fired];
      let quiet = null;
      for (let attempt = 0; attempt < 8 && !quiet; attempt++) {
        series.push(await sweep(at.x, at.y, MS));
        const [a, b] = series.slice(-2);
        if (a.effectCount === b.effectCount && (series.length > 2 ? series.at(-3).effectCount === a.effectCount : fired.effectCount === at.n)) quiet = b;
      }
      // The effect: every frame of the sweep against the first frame of the quiet sweep (no effect showing); the
      // control: every frame of the quiet sweep against its own last frame (the same span of time).
      const after = quiet?.frames[0];
      const effect = quiet ? sweepDelta(fired.frames, after) : { d: 0, i: -1 };
      const control = quiet ? sweepDelta(quiet.frames, quiet.frames.at(-1)) : null;
      const openPatches = fired.spots.filter((_, i) => fired.frames.some((f) => f[i].open)).length;
      check('backdrop effect changes the sky beyond its own motion', !!quiet && effect.d > 20 && effect.d > 3 * control.d, {
        at: { x: at.x, y: at.y }, keyTries: tries.length, frames: fired.frames.length, patches: fired.spots.length, openPatches,
        effectDelta: +effect.d.toFixed(1), effectPatch: fired.spots[effect.i], controlDelta: control && +control.d.toFixed(1), controlPatch: control && fired.spots[control.i],
      });
    }

    // Two switches in quick succession must not leave a player behind.
    await page.keyboard.press('t');
    await sleep(60);
    await page.keyboard.press('t');
    await sleep(1500);

    // Stop the band outright: every note it started must release (a hung note would hold the level up).
    await probe(() => window.__vignette.piece.band.stop());
    await sleep(3000);
    const tail = await probe(() => window.__vignette.bandLevel());
    check('stopping the band releases every note', tail.peak < 0.005, { peak3sAfterStop: +tail.peak.toFixed(5) });
    const post = await probe(() => window.__vignette.errors);
    check('no errors while playing', post.length === 0 && consoleErrors.length === 0, { errors: post, console: consoleErrors });
  } catch (err) {
    check('ran to the end', false, String(err));
  }
  console.log(`\n${slug} (${browserName})`);
  for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.name}  ${JSON.stringify(r.detail)}`);
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
