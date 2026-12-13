// Captures each piece's own frame at its native 320x180 (muted, a few seconds in) as public/posters/<slug>.png,
// for the hub and for the plugin sites that link here. node scripts/posters.mjs <base-url> [slug...]
import { writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const [base, ...slugsArg] = process.argv.slice(2);
const slugs = slugsArg.length ? slugsArg : ['lantern-choir', 'weather-engine', 'clockwork-orchestra', 'night-garden', 'orbit-song'];
const plan = {
  'lantern-choir': { keys: ['3', '5', '6'], waitMs: 6000 },
  'weather-engine': { keys: [], waitMs: 5000, poke: 'strike' },
  'clockwork-orchestra': { keys: [], waitMs: 9000 },
  'night-garden': { keys: [], waitMs: 12000 },
  'orbit-song': { keys: ['1', '3'], waitMs: 12000, at: 1.2 },
};
mkdirSync(new URL('../public/posters/', import.meta.url), { recursive: true });
const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const slug of slugs) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(`${base.replace(/\/$/, '')}/${slug}/?mute`);
  await page.waitForFunction(() => window.__vignette?.ready, null, { timeout: 30000 });
  await page.click('.begin');
  await page.waitForFunction(() => window.__vignette.started, null, { timeout: 30000 });
  const p = plan[slug];
  await page.waitForTimeout(p.waitMs);
  for (const k of p.keys) {
    await page.keyboard.press(k);
    await page.waitForTimeout(120);
  }
  await page.waitForTimeout(p.at ? p.at * 1000 : 900);
  // A poke runs in the same frame as the snapshot, for moments shorter than a screenshot's latency (a bolt).
  const dataUrl = await page.evaluate(
    (poke) =>
      new Promise((resolve) => {
        if (poke === 'strike') window.__vignette.piece.strike(150);
        window.__game.renderer.snapshot((img) => resolve(img.src));
      }),
    p.poke ?? null,
  );
  writeFileSync(new URL(`../public/posters/${slug}.png`, import.meta.url), Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('poster', slug);
  await page.close();
}
await browser.close();
