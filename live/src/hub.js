// The hub: a live vizard sky in the masthead (no audio; it follows the pointer and the piece you point at).
import '@fontsource/gloock';
import '@fontsource/silkscreen';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import './stage/stage.css';
import './hub.css';
import { vizard } from './plugins.js';
import glsl from './shaders/hub-sky.glsl?raw';

const canvas = document.getElementById('sky');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lit = [0, 0, 0, 0, 0];
let focus = -1;
let pointerX = 0.5;

document.querySelectorAll('.card').forEach((card, i) => {
  const on = () => (focus = i % lit.length);
  const off = () => (focus = focus === i % lit.length ? -1 : focus);
  card.addEventListener('pointerenter', on);
  card.addEventListener('pointerleave', off);
  card.addEventListener('focusin', on);
  card.addEventListener('focusout', off);
});
window.addEventListener('pointermove', (e) => (pointerX = e.clientX / window.innerWidth));

try {
  const { VizardSource } = await vizard();
  const viz = new VizardSource({ canvas, width: canvas.width, height: canvas.height, scene: 'Custom GLSL Shader', glsl });
  if (viz.glslError) throw new Error(viz.glslError);
  const start = performance.now();
  let last = start;
  const frame = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    lit.forEach((v, i) => (lit[i] = v + ((focus === i ? 1 : 0) - v) * Math.min(1, dt * 4)));
    viz.setParams([...lit, pointerX, 0, 0]);
    viz.render(reduced ? 0 : (now - start) / 1000);
    if (!reduced || focus >= 0 || lit.some((v) => v > 0.01 && v < 0.99)) requestAnimationFrame(frame);
    else setTimeout(() => requestAnimationFrame(frame), 250);
  };
  requestAnimationFrame(frame);
} catch (err) {
  // The page reads fine without the sky; the gradient behind it stays.
  canvas.hidden = true;
  console.warn('hub sky unavailable:', err);
}
