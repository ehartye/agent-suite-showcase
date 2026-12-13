// Orbit Song's suns, 64x64 cells, every body centred on (32, 32).
//   sun_idle_<world> (4 frames, a slow corona flicker) and sun_flare_<world> (3 frames: the flare peaks first,
//   then settles) for nebula (a small blue-white star), giant (a large red giant) and binary (the gold primary);
//   companion_idle_binary / companion_flare_binary: the binary world's second sun, a smaller teal-white star in
//   its own tag so the piece can place it and give it its own light.
// Cell 0 is sun_idle_nebula frame 0. The disc is a dome; the hot face is a nested dome and the granules/core
// carry the same sphere as explicit grid normals, so the dome survives the detail. The corona is unsurfaced.
import { P, cellAt, emit, newScene, rng, tag } from '../../../scenes/lib.mjs';

const SIZE = 64, C = 32;
// ramp: [limb, face, bright, core]; corona: [deep, mid, hot]; ext = corona reach beyond the disc.
const STARS = {
  nebula: { r: 11, ext: 11, rays: 12, ramp: ['#4a7ae8', '#8abcff', '#c8e8ff', '#f4fbff'], corona: ['#24187a', '#2e50c0', '#9ad8ff'], seed: 11 },
  giant: { r: 21, ext: 9, rays: 18, ramp: ['#b02010', '#e04820', '#f88038', '#ffc070'], corona: ['#4a0606', '#901810', '#ff6a20'], seed: 22 },
  binary: { r: 14, ext: 10, rays: 14, ramp: ['#e09018', '#f8c038', '#ffe880', '#fffbe0'], corona: ['#5a3204', '#c07a10', '#fff0a0'], seed: 33 },
  companion: { r: 7, ext: 8, rays: 10, ramp: ['#30b0b8', '#60e8e0', '#b8fff4', '#f4ffff'], corona: ['#06384a', '#1890a0', '#c0fff8'], seed: 44 },
};

// ---- sphere normals for overlays (grid symbols follow the agent-sprites numpad convention) ----
const SYMS = [];
for (const [rows, z] of [[['789', '456', '123'], 1], [['qwe', 'asd', 'zxc'], 2]]) {
  rows.forEach((row, y) => [...row].forEach((s, x) => { const l = Math.hypot(x - 1, y - 1, z); SYMS.push([s, [(x - 1) / l, (y - 1) / l, z / l]]); }));
}
function sphereGrid(r, x0, y0, x1, y1) {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(SIZE - 1, Math.ceil(x1)); y1 = Math.min(SIZE - 1, Math.ceil(y1));
  const rows = [];
  for (let y = y0; y <= y1; y++) {
    let row = '';
    for (let x = x0; x <= x1; x++) {
      let nx = (x - C) / (r + 0.5), ny = (y - C) / (r + 0.5);
      const d = Math.hypot(nx, ny);
      if (d > 0.97) { nx *= 0.97 / d; ny *= 0.97 / d; }
      const n = [nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))];
      let best = SYMS[0], dot = -2;
      for (const s of SYMS) { const v = s[1][0] * n[0] + s[1][1] * n[1] + s[1][2] * n[2]; if (v > dot) { dot = v; best = s; } }
      row += best[0];
    }
    rows.push(row);
  }
  return { mode: 'grid', x: x0, y: y0, rows };
}
const R = Math.round;
const push = (p, type, name, color, params, surface) =>
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color, ...params, ...(surface ? { surface } : {}) });
const domeDisc = (p, name, c, r) => push(p, 'circle', name, c, { cx: C, cy: C, r, filled: true }, { normal: { mode: 'dome', depth: r } });
/** A filled circle on the sphere of radius sr that keeps the sphere's normals (optionally dithered). */
function overCirc(p, sr, name, c, cx, cy, r, pattern) {
  const pat = pattern ? { pattern, color2: '#00000000' } : {};
  push(p, 'circle', name, c, { cx: R(cx), cy: R(cy), r, filled: true, ...pat }, { normal: sphereGrid(sr, cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1) });
}

/**
 * One star frame. heat 0 = idle; flare frames use heat 3 (peak), 2, 1 (settling).
 * f picks the flicker variant.
 */
function star(p, s, f, heat) {
  const rnd = rng(s.seed * 100 + f * 7 + heat * 31);
  const { r, ramp, corona } = s;
  const reach = (d) => Math.min(31, R(d));
  const ext = s.ext * [1, 1.1, 1.25, 1.45][heat];
  // corona: sparse dithered glow (the disc stays readable against it), then rays that flicker per frame
  p.circ('corona_rim', C, C, reach(r + ext), corona[0], { pattern: 'sparse' });
  p.circ('corona_mid', C, C, reach(r + ext * 0.6), corona[1], { pattern: 'sparse' });
  p.circ('corona_in', C, C, r + 2, heat >= 2 ? corona[2] : corona[1], { pattern: 'checker' });
  const turn = rnd() * 0.4;
  for (let i = 0; i < s.rays; i++) {
    const a = turn + (i / s.rays) * 2 * Math.PI, long = i % 2 === 0;
    const len = (long ? ext * 0.8 : ext * 0.45) * (0.55 + rnd() * 0.6);
    const x0 = C + Math.cos(a) * (r + 1), y0 = C + Math.sin(a) * (r + 1);
    const x1 = C + Math.cos(a) * reach(r + 1 + len), y1 = C + Math.sin(a) * reach(r + 1 + len);
    p.line('ray', x0, y0, x1, y1, long ? (heat >= 2 ? corona[2] : corona[1]) : corona[0]);
  }
  // the flare's shock front: a bright ring at the peak that thins out as it travels
  if (heat === 3) p.ring('shock', C, C, reach(r + ext * 0.8), corona[2]);
  if (heat === 2) p.ring('shock', C, C, reach(r + ext * 0.95), corona[1]);
  // disc: limb, dithered step, face (nested dome), bright granules, hot core
  const k = (i) => ramp[Math.min(3, i + (heat >= 2 ? 1 : 0))]; // the flare lifts the disc a step
  domeDisc(p, 'limb', k(0), r);
  overCirc(p, r, 'limb_step', k(1), C, C, r - 1, 'checker');
  domeDisc(p, 'face', k(1), r - 2);
  const n = Math.max(3, R(r / 3));
  for (let i = 0; i < n; i++) {
    const a = rnd() * 2 * Math.PI, d = rnd() * (r - 4);
    overCirc(p, r, 'granule', k(2), C + Math.cos(a) * d, C + Math.sin(a) * d, Math.max(1, R(r / 8)), r > 10 ? 'checker' : null);
  }
  const core = Math.max(2, R(r * (0.42 + heat * 0.1)) + (heat ? 0 : [0, 1, 1, 0][f]));
  overCirc(p, r, 'core_glow', k(2), C, C, core + 1, 'checker');
  overCirc(p, r, 'core', k(3), C, C, core);
}

// ---- layout: per star idle 4 then flare 3 ----
const ORDER = [['sun', 'nebula'], ['sun', 'giant'], ['sun', 'binary'], ['companion', 'binary']];
const ops = newScene('orbit-sun', SIZE, SIZE, ORDER.length * 7);
const at = (i) => new P(ops, cellAt(i));
const tags = [];
let i = 0;
for (const [thing, world] of ORDER) {
  const s = STARS[thing === 'companion' ? 'companion' : world];
  for (let f = 0; f < 4; f++) star(at(i + f), s, f, 0);
  tags.push([`${thing}_idle_${world}`, [i, i + 1, i + 2, i + 3], 5]);
  i += 4;
  for (let f = 0; f < 3; f++) star(at(i + f), s, f, 3 - f);
  tags.push([`${thing}_flare_${world}`, [i, i + 1, i + 2], 12]);
  i += 3;
}
for (const [name, cells, fps] of tags) tag(ops, name, cells.map((c) => cellAt(c)), fps);
emit(ops);
