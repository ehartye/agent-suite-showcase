// Orbit Song's small bits, 16x16 cells, every body centred on (8, 8) except the comet (head at (12, 8)).
// Per world (nebula, giant, binary):
//   moon_<role>_dim_<world> (1 frame) and moon_<role>_lit_<world> (3 frames, glow ring peaks first, then settles)
//   for the four planet roles (drift, pulse, core, beacon), coloured like their planet;
//   comet_fly_<world> (4 frames; head points RIGHT (+x), tail streams left), trail_fade_<world> (3 frames, a puff
//   that fades) and spark_burst_<world> (4 frames, a burst when a comet sings past a planet).
// Cell 0 is moon_drift_dim_nebula. Discs carry sphere normals: a dome on the disc and explicit grid normals
// (the same sphere) on anything painted over it, so details do not flatten the dome.
import { P, cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const WORLDS = ['nebula', 'giant', 'binary'];
const ROLES = ['drift', 'pulse', 'core', 'beacon'];
// Role ramps per world, dark to light: [deep, dark, mid, light, hot]. Same table as orbit-planets.
const PAL = {
  nebula: {
    drift: ['#1e1840', '#3a3070', '#6a5cc0', '#9a8ce8', '#d8d0ff'],
    pulse: ['#0a2a40', '#14507a', '#2a90c8', '#5cc8f0', '#c8f4ff'],
    core: ['#0a0e28', '#1c2a5c', '#34468a', '#5468aa', '#90a4d8'],
    beacon: ['#4a6a9a', '#7aa0d0', '#b0d4f8', '#dcefff', '#f0faff'],
    comet: { tail: '#2a2a90', tailLit: '#3060e0', mid: '#60d0ff', head: '#d8fcff', spark: '#a0f0ff', sparkHot: '#f0ffff' },
  },
  giant: {
    drift: ['#401808', '#7a3010', '#c85a20', '#f09040', '#ffd090'],
    pulse: ['#3a0810', '#701420', '#b8303a', '#e86050', '#ffb0a0'],
    core: ['#1e0604', '#4a160a', '#7a2a14', '#a8481e', '#d87a40'],
    beacon: ['#7a3a40', '#b06068', '#e89aa0', '#ffc8c0', '#fff0e8'],
    comet: { tail: '#801010', tailLit: '#e04a10', mid: '#ffb040', head: '#fff0c0', spark: '#ffc040', sparkHot: '#fff4d0' },
  },
  binary: {
    drift: ['#06302a', '#0e5a4a', '#1fa088', '#50d8b0', '#c0fff0'],
    pulse: ['#3a2a04', '#7a5a0a', '#d0a020', '#f8d850', '#fff8c0'],
    core: ['#140814', '#40183e', '#682a60', '#924a84', '#c890b8'],
    beacon: ['#8a7a40', '#c8b46a', '#f0e0a0', '#fff6d0', '#fffbe8'],
    comet: { tail: '#106060', tailLit: '#30d0c0', mid: '#ffe060', head: '#fffff0', spark: '#40f0d0', sparkHot: '#ffffe0' },
  },
};

// ---- sphere normals for overlays (grid symbols follow the agent-sprites numpad convention) ----
const SYMS = [];
for (const [rows, z] of [[['789', '456', '123'], 1], [['qwe', 'asd', 'zxc'], 2]]) {
  rows.forEach((row, y) => [...row].forEach((s, x) => { const l = Math.hypot(x - 1, y - 1, z); SYMS.push([s, [(x - 1) / l, (y - 1) / l, z / l]]); }));
}
function sphereGrid(cx, cy, r, x0, y0, x1, y1, size) {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(size - 1, Math.ceil(x1)); y1 = Math.min(size - 1, Math.ceil(y1));
  const rows = [];
  for (let y = y0; y <= y1; y++) {
    let row = '';
    for (let x = x0; x <= x1; x++) {
      let nx = (x - cx) / (r + 0.5), ny = (y - cy) / (r + 0.5);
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
const SIZE = 16;
const R = Math.round;
/** A disc with a dome normal. */
function disc(p, name, cx, cy, r, c) {
  p.ops.push({ command: 'draw', type: 'circle', cell: p.cell, name: `${name}_${p.n++}`, color: c, cx, cy, r, filled: true, surface: { normal: { mode: 'dome', depth: Math.max(1.5, r) } } });
}
/** Paint over a sphere (cx, cy, r) and keep its normals: the overlay carries the sphere as explicit grid normals. */
function over(p, sphere, type, name, c, params) {
  const [cx, cy, r] = sphere;
  let xs, ys;
  if (type === 'circle') { xs = [params.cx - params.r, params.cx + params.r]; ys = [params.cy - params.r, params.cy + params.r]; }
  else if (type === 'rect') { xs = [params.x, params.x + params.w - 1]; ys = [params.y, params.y + params.h - 1]; }
  else { const pts = params.points; xs = pts.map((q) => q[0]); ys = pts.map((q) => q[1]); }
  const normal = sphereGrid(cx, cy, r, Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1, SIZE);
  const fill = type === 'polyline' ? {} : { filled: true };
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color: c, ...params, ...fill, surface: { normal } });
}

// ---- moons ----
function moonBody(p, ramp, lit) {
  const s = [8, 8, 3];
  // Limb-darkened but unlit from any fixed side: the stage's sun light gives the direction through the normals.
  disc(p, 'moon', 8, 8, 3, lit ? ramp[2] : ramp[1]);
  // unlit: the face is a dither of the next step up, so the dark moon still reads against space
  over(p, s, 'circle', 'moon_face', lit ? ramp[3] : ramp[2], lit ? { cx: 8, cy: 8, r: 2 } : { cx: 8, cy: 8, r: 2, pattern: 'checker', color2: '#00000000' });
  over(p, s, 'rect', 'moon_spot', lit ? ramp[4] : ramp[2], { x: 7, y: 8, w: 2, h: 1 });
}
function moonDim(p, ramp) {
  moonBody(p, ramp, false);
}
function moonLit(p, ramp, k) {
  // k = 0 peak (bright ring far out), 1 ring closing in, 2 steady lit glow
  if (k === 0) {
    p.circ('halo', 8, 8, 7, ramp[3], { pattern: 'sparse' });
    p.ring('ring', 8, 8, 6, ramp[4]);
    p.circ('halo_in', 8, 8, 5, ramp[3], { pattern: 'checker' });
  } else if (k === 1) {
    p.ring('ring', 8, 8, 5, ramp[3]);
    p.circ('halo_in', 8, 8, 4, ramp[2], { pattern: 'checker' });
  } else {
    p.circ('halo', 8, 8, 5, ramp[2], { pattern: 'sparse' });
  }
  moonBody(p, ramp, true);
  if (k === 0) over(p, [8, 8, 3], 'rect', 'moon_flash', ramp[4], { x: 7, y: 7, w: 2, h: 2 });
}

// ---- comet: head at (12, 8), tail to the left ----
function comet(p, c, k) {
  const wob = [0, 1, 0, -1][k], len = [0, 1, 2, 1][k];
  p.poly('tail_out', [[11, 5], [Math.max(0, 1 - len), 7 + wob], [Math.max(0, 1 - len), 9 + wob], [11, 11]], c.tail, { pattern: 'checker' });
  p.poly('tail_in', [[11, 6], [4 - len, 8 + wob], [11, 10]], c.tailLit);
  p.pline('tail_core', [[11, 8], [7, 8], [5 - len, 8 + (wob > 0 ? 1 : 0)]], c.mid);
  const sp = [[2 + k, 6 + wob], [5 - k, 10 - wob], [1 + (k % 2) * 3, 8 + wob]];
  for (const [x, y] of sp) p.px('spark', x, y, c.mid);
  p.circ('coma', 12, 8, 3, c.tailLit, { pattern: 'sparse' });
  disc(p, 'head', 12, 8, 2, c.mid);
  over(p, [12, 8, 2], 'rect', 'head_hot', c.head, { x: 12, y: 7, w: 2, h: 2 });
}
function trail(p, c, k) {
  if (k === 0) {
    p.circ('puff', 8, 8, 3, c.tailLit, { pattern: 'checker' });
    p.circ('puff_core', 8, 8, 1, c.mid);
  } else if (k === 1) {
    p.circ('puff', 8, 8, 3, c.tailLit, { pattern: 'sparse' });
    p.px('puff_core', 8, 8, c.tailLit);
  } else {
    for (const [x, y] of [[6, 7], [9, 9], [8, 6], [10, 8]]) p.px('mote', x, y, c.tail);
  }
}
function spark(p, c, k) {
  const dirs8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  if (k === 0) {
    p.circ('flash', 8, 8, 3, c.spark, { pattern: 'checker' });
    disc(p, 'flash_core', 8, 8, 1, c.sparkHot);
    for (const [dx, dy] of dirs8.filter((_, i) => i % 2 === 0)) p.line('ray', 8 + dx * 2, 8 + dy * 2, 8 + dx * 4, 8 + dy * 4, c.sparkHot);
  } else if (k === 1) {
    p.px('core', 8, 8, c.sparkHot);
    dirs8.forEach(([dx, dy], i) => { const a = i % 2 ? 2 : 3, b = i % 2 ? 4 : 6; p.line('ray', 8 + dx * a, 8 + dy * a, 8 + dx * b, 8 + dy * b, i % 2 ? c.spark : c.sparkHot); });
  } else if (k === 2) {
    dirs8.forEach(([dx, dy], i) => { const a = i % 2 ? 4 : 5, b = i % 2 ? 5 : 7; p.line('ray', 8 + dx * a, 8 + dy * a, 8 + dx * b, 8 + dy * b, c.spark); });
  } else {
    dirs8.forEach(([dx, dy], i) => { const r = i % 2 ? 5 : 7; p.px('ember', R(8 + dx * r), R(8 + dy * r), i % 2 ? c.tail : c.spark); });
  }
}

// ---- layout: per world 16 moon cells then comet 4, trail 3, spark 4 (27 cells) ----
const PER_WORLD = 27;
const ops = newScene('orbit-bits', SIZE, SIZE, PER_WORLD * WORLDS.length);
const at = (i) => new P(ops, cellAt(i));
const tags = [];
WORLDS.forEach((w, wi) => {
  const pal = PAL[w];
  let i = wi * PER_WORLD;
  for (const role of ROLES) {
    moonDim(at(i), pal[role]);
    tags.push([`moon_${role}_dim_${w}`, [i], 1]);
    i += 1;
    for (let k = 0; k < 3; k++) moonLit(at(i + k), pal[role], k);
    tags.push([`moon_${role}_lit_${w}`, [i, i + 1, i + 2], 14]);
    i += 3;
  }
  for (let k = 0; k < 4; k++) comet(at(i + k), pal.comet, k);
  tags.push([`comet_fly_${w}`, [i, i + 1, i + 2, i + 3], 12]);
  i += 4;
  for (let k = 0; k < 3; k++) trail(at(i + k), pal.comet, k);
  tags.push([`trail_fade_${w}`, [i, i + 1, i + 2], 10]);
  i += 3;
  for (let k = 0; k < 4; k++) spark(at(i + k), pal.comet, k);
  tags.push([`spark_burst_${w}`, [i, i + 1, i + 2, i + 3], 14]);
});
for (const [name, cells, fps] of tags) tag(ops, name, cells.map((i) => cellAt(i)), fps);
emit(ops);
