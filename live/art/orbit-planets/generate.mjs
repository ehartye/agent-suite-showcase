// Orbit Song's four planets, 32x32 cells, every body centred on (16, 16). One planet per band part, told apart by
// silhouette as well as colour, because each world recolours everything:
//   drift (pad)        a soft banded gas giant, the largest (r 12) with a drifting storm spot
//   pulse (rhythm)     a ringed planet (r 8) whose tilted ring crosses the whole cell
//   core (bass)        a dense, lumpy, cratered rock (r ~10) whose cracks glow when it plays
//   beacon (lead/bell) a small icy planet (r 7) with a polar cap and a beacon light on top
// Per role and world (nebula, giant, binary): <role>_idle_<world> (2 frames) and <role>_pulse_<world> (3 frames:
// the peak first, then a decay, so a retrigger reads as a flash). Cell 0 is drift_idle_nebula frame 0.
// The bodies are limb-darkened but not lit from a fixed side: the stage's sun light gives direction through the
// normals. Discs carry a dome normal and anything painted on them carries the same sphere as explicit grid
// normals, so details do not flatten the dome.
import { P, cellAt, emit, newScene, rng, tag } from '../../../scenes/lib.mjs';

const WORLDS = ['nebula', 'giant', 'binary'];
const ROLES = ['drift', 'pulse', 'core', 'beacon'];
// Role ramps per world, dark to light: [deep, dark, mid, light, hot]. Same table as orbit-bits.
const PAL = {
  nebula: {
    drift: ['#1e1840', '#3a3070', '#6a5cc0', '#9a8ce8', '#d8d0ff'],
    pulse: ['#0a2a40', '#14507a', '#2a90c8', '#5cc8f0', '#c8f4ff'],
    core: ['#0a0e28', '#1c2a5c', '#34468a', '#5468aa', '#90a4d8'],
    beacon: ['#4a6a9a', '#7aa0d0', '#b0d4f8', '#dcefff', '#f0faff'],
    ring: ['#4a58a8', '#a8b8ff'], spot: '#40f0ff', hot: '#80f8ff',
  },
  giant: {
    drift: ['#401808', '#7a3010', '#c85a20', '#f09040', '#ffd090'],
    pulse: ['#3a0810', '#701420', '#b8303a', '#e86050', '#ffb0a0'],
    core: ['#1e0604', '#4a160a', '#7a2a14', '#a8481e', '#d87a40'],
    beacon: ['#7a3a40', '#b06068', '#e89aa0', '#ffc8c0', '#fff0e8'],
    ring: ['#a85a20', '#ffc060'], spot: '#ffe040', hot: '#ffb020',
  },
  binary: {
    drift: ['#06302a', '#0e5a4a', '#1fa088', '#50d8b0', '#c0fff0'],
    pulse: ['#3a2a04', '#7a5a0a', '#d0a020', '#f8d850', '#fff8c0'],
    core: ['#140814', '#40183e', '#682a60', '#924a84', '#c890b8'],
    beacon: ['#8a7a40', '#c8b46a', '#f0e0a0', '#fff6d0', '#fffbe8'],
    ring: ['#1a9a90', '#60f0e0'], spot: '#30ffd8', hot: '#ffe040',
  },
};

// ---- sphere normals for overlays (grid symbols follow the agent-sprites numpad convention) ----
const SIZE = 32, C = 16;
const SYMS = [];
for (const [rows, z] of [[['789', '456', '123'], 1], [['qwe', 'asd', 'zxc'], 2]]) {
  rows.forEach((row, y) => [...row].forEach((s, x) => { const l = Math.hypot(x - 1, y - 1, z); SYMS.push([s, [(x - 1) / l, (y - 1) / l, z / l]]); }));
}
function sphereGrid(cx, cy, r, x0, y0, x1, y1) {
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(SIZE - 1, Math.ceil(x1)); y1 = Math.min(SIZE - 1, Math.ceil(y1));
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
const R = Math.round;
const push = (p, type, name, color, params, surface) =>
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color, ...params, ...(surface ? { surface } : {}) });
/** A filled shape with a dome normal (depth = radius, so the dome is a hemisphere). */
function dome(p, type, name, c, params, r) {
  push(p, type, name, c, { ...params, filled: true }, { normal: { mode: 'dome', depth: r } });
}
function bbox(type, q) {
  if (type === 'circle') return [q.cx - q.r, q.cy - q.r, q.cx + q.r, q.cy + q.r];
  if (type === 'ellipse') return [q.cx - q.rx, q.cy - q.ry, q.cx + q.rx, q.cy + q.ry];
  if (type === 'rect') return [q.x, q.y, q.x + q.w - 1, q.y + q.h - 1];
  if (type === 'line') return [Math.min(q.x1, q.x2), Math.min(q.y1, q.y2), Math.max(q.x1, q.x2), Math.max(q.y1, q.y2)];
  const xs = q.points.map((v) => v[0]), ys = q.points.map((v) => v[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
/** Paint over a sphere [cx, cy, r] and keep its normals. o: { pattern } dithers against what is underneath. */
function over(p, sphere, type, name, c, params, o) {
  const [x0, y0, x1, y1] = bbox(type, params);
  const fill = type === 'polyline' || type === 'line' ? {} : { filled: true };
  const pat = o?.pattern ? { pattern: o.pattern, color2: '#00000000' } : {};
  push(p, type, name, c, { ...params, ...fill, ...pat }, { normal: sphereGrid(sphere[0], sphere[1], sphere[2], x0 - 1, y0 - 1, x1 + 1, y1 + 1) });
}
/** Points of a horizontal band of a disc (rows y0..y1 relative to the centre), following the limb. */
function band(cx, cy, r, y0, y1) {
  const left = [], right = [];
  for (let y = y0; y <= y1; y++) {
    const half = Math.sqrt(Math.max(0, (r + 0.4) ** 2 - y * y));
    left.push([R(cx - half), cy + y]);
    right.push([R(cx + half), cy + y]);
  }
  return [...right, ...left.reverse()].map((v) => [R(v[0]), R(v[1])]);
}
/** Limb-darkened sphere: dark rim, dithered step, mid face. Returns the sphere descriptor for overlays. */
function sphere(p, r, ramp, lift = 0) {
  const s = [C, C, r], k = (i) => ramp[Math.min(4, i + lift)];
  dome(p, 'circle', 'disc', k(1), { cx: C, cy: C, r }, r);
  over(p, s, 'circle', 'limb', k(2), { cx: C, cy: C, r: r - 1 }, { pattern: 'checker' });
  // the face is its own (smooth) dome: a nested hemisphere stays close to the sphere and avoids grid facets
  dome(p, 'circle', 'face', k(2), { cx: C, cy: C, r: r - 2 }, r - 2);
  return s;
}
/** Rim flash outside the disc (does not touch the disc's normals). */
function rimFlash(p, r, c, k) {
  if (k === 0) { p.ring('rim', C, C, r + 1, c); p.circ('rim_glow', C, C, r + 2, c, { pattern: 'sparse' }); }
  else if (k === 1) p.circ('rim_glow', C, C, r + 1, c, { pattern: 'checker' });
  else p.circ('rim_glow', C, C, r + 1, c, { pattern: 'sparse' });
}

// ---- drift: banded gas giant ----
function drift(p, ramp, f, pulse) {
  const k = pulse ? [2, 1, 0][f] : 0; // lift: ramp steps brighter on the pulse peak
  const r = pulse && f === 0 ? 13 : 12;
  if (pulse) rimFlash(p, r, ramp[4], f);
  const s = sphere(p, r, ramp, pulse ? Math.min(1, k) : 0);
  const c = (i) => ramp[Math.min(4, i + k)];
  const scale = r / 12;
  for (const [a, b, tone, pat] of [[-9, -8, 1, null], [-5, -3, 3, 'checker'], [-1, 0, 1, null], [3, 5, 3, null], [8, 9, 1, 'checker']]) {
    over(p, s, 'polygon', 'band', c(tone), { points: band(C, C, r - 1, R(a * scale), R(b * scale)) }, pat ? { pattern: pat } : null);
  }
  const sx = C + 4 - (pulse ? 0 : f), sy = C + 4;
  over(p, s, 'ellipse', 'storm', c(4), { cx: sx, cy: sy, rx: 3, ry: 1 });
  over(p, s, 'rect', 'storm_eye', c(2), { x: sx - 1, y: sy, w: 2, h: 1 });
}

// ---- pulse: ringed planet ----
const TILT = -0.32;
function ringPts(rx, ry, from, to) {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = from + ((to - from) * i) / 16, x = Math.cos(t) * rx, y = Math.sin(t) * ry;
    pts.push([R(C + x * Math.cos(TILT) - y * Math.sin(TILT)), R(C + x * Math.sin(TILT) + y * Math.cos(TILT))]);
  }
  return pts;
}
function ringArc(p, name, rx, ry, c, back, width) {
  // back half (behind the disc) is the far side: angles PI..2PI; front half 0..PI
  // A surfaced draw must be one primitive, so a two-pixel ring is two one-pixel polylines (a brush width is not).
  const pts = back ? ringPts(rx, ry, Math.PI, 2 * Math.PI) : ringPts(rx, ry, 0, Math.PI);
  for (let k = 0; k < width; k++) push(p, 'polyline', name, c, { points: pts.map(([x, y]) => [x, y + k]) }, { normal: { mode: 'bevel', width: 1, depth: 1 } });
}
function ringed(p, ramp, ring, f, pulse) {
  const k = pulse ? [2, 1, 0][f] : 0;
  const r = pulse && f === 0 ? 9 : 8;
  const outer = pulse ? [15, 14, 14][f] : 14, inner = outer - 3;
  const rc = pulse && f < 2 ? ring[1] : ring[0], rc2 = pulse && f === 0 ? ramp[4] : ring[1];
  ringArc(p, 'ring_back', outer, 4, rc, true, 2);
  ringArc(p, 'ring_back_in', inner, 3, rc2, true, 1);
  if (pulse) rimFlash(p, r, ramp[4], f);
  const s = sphere(p, r, ramp, Math.min(1, k));
  const c = (i) => ramp[Math.min(4, i + k)];
  over(p, s, 'polygon', 'band', c(3), { points: band(C, C, r - 1, -3, -2) }, { pattern: 'checker' });
  over(p, s, 'polygon', 'band', c(1), { points: band(C, C, r - 1, 2, 3) });
  // the ring's shadow on the disc, just below where the front of the ring crosses
  over(p, s, 'polygon', 'ring_shadow', c(0), { points: ringPts(outer - 1, 2, 0.35, Math.PI - 0.35).map(([x, y]) => [x, y + 1]) }, { pattern: 'checker' });
  ringArc(p, 'ring_front', outer, 4, rc, false, 2);
  ringArc(p, 'ring_front_in', inner, 3, rc2, false, 1);
  if (pulse && f === 0) for (const [x, y] of ringPts(outer, 4, 0, 2 * Math.PI).filter((_, i) => i % 4 === 0)) p.px('ring_spark', x, y, ramp[4]);
}

// ---- core: dense cratered rock ----
const ROCK = (() => {
  const r = rng(77), pts = [];
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 2 * Math.PI, rad = 10 + (r() - 0.5) * 2.4; pts.push([Math.cos(a) * rad, Math.sin(a) * rad]); }
  return pts;
})();
const CRATERS = [[-5, -2, 2], [2, -6, 1], [3, 1, 2], [-2, 6, 1], [6, 5, 1], [-6, 4, 1]];
const CRACKS = [[[-7, -1], [-3, 0], [0, -3], [3, -6]], [[0, -3], [2, 1], [6, 2]], [[2, 1], [1, 4], [-2, 8]], [[-3, 0], [-5, 4]]];
function core(p, ramp, hot, f, pulse) {
  const k = pulse ? [1, 1, 0][f] : 0, swell = pulse && f === 0 ? 1.1 : 1;
  if (pulse) rimFlash(p, 10, pulse && f === 0 ? hot : ramp[3], f);
  const pts = ROCK.map(([x, y]) => [R(C + x * swell), R(C + y * swell)]);
  const c = (i) => ramp[Math.min(4, i + k)];
  dome(p, 'polygon', 'rock', c(1), { points: pts }, 10);
  const s = [C, C, 10];
  over(p, s, 'polygon', 'rock_face', c(2), { points: ROCK.map(([x, y]) => [R(C + x * 0.72), R(C + y * 0.72)]) }, { pattern: 'checker' });
  const turn = pulse ? 0 : f; // the idle turns the craters by a pixel
  for (const [dx, dy, cr] of CRATERS) {
    const x = C + dx - turn, y = C + dy;
    over(p, s, 'circle', 'crater', c(0), { cx: x, cy: y, r: cr });
    over(p, s, 'rect', 'crater_rim', c(3), { x: x - cr, y: y + cr, w: cr * 2, h: 1 });
  }
  if (pulse) {
    const glow = f === 0 ? hot : f === 1 ? ramp[4] : ramp[3];
    for (const line of CRACKS) over(p, s, 'polyline', 'crack', glow, { points: line.map(([x, y]) => [C + x, C + y]) });
    if (f === 0) for (const line of CRACKS) over(p, s, 'circle', 'crack_node', ramp[4], { cx: C + line[0][0], cy: C + line[0][1], r: 1 });
  }
}

// ---- beacon: small icy planet with a polar cap and a light on top ----
function beacon(p, ramp, spot, f, pulse) {
  const r = 7, by = C - r - 1; // beacon light sits on the north pole
  if (pulse) {
    const len = [6, 4, 2][f];
    p.circ('beam_glow', C, by, [5, 4, 2][f], spot, { pattern: f === 0 ? 'checker' : 'sparse' });
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]]) p.line('beam', C + dx * 2, by + dy * 2, C + dx * (2 + len), by + dy * (2 + len), f === 2 ? ramp[3] : ramp[4]);
    rimFlash(p, r, f === 0 ? spot : ramp[3], f);
  } else if (f === 0) {
    p.circ('beam_glow', C, by, 2, spot, { pattern: 'sparse' });
  }
  const s = sphere(p, r, ramp, pulse ? [2, 1, 0][f] : 0);
  over(p, s, 'ellipse', 'cap', ramp[4], { cx: C, cy: C - 5, rx: 4, ry: 2 });
  over(p, s, 'polygon', 'ice_crack', ramp[1], { points: [[C - 4, C + 1], [C - 1, C + 2], [C + 3, C]] });
  over(p, s, 'rect', 'ice_glint', ramp[3], { x: C + 2, y: C + 3, w: 2, h: 1 });
  // the light itself: a bright pixel pair on the pole, steady on the pulse, blinking on the idle
  const lit = pulse || f === 0;
  push(p, 'rect', 'beacon', lit ? spot : ramp[2], { x: C - 1, y: by, w: 2, h: 2, filled: true }, { normal: { mode: 'dome', depth: 1 } });
  if (lit) p.px('beacon_hot', C, by, '#ffffff');
}

// ---- layout: per world, per role: idle 2 then pulse 3 (20 cells per world) ----
const ops = newScene('orbit-planets', SIZE, SIZE, 60);
const at = (i) => new P(ops, cellAt(i));
const tags = [];
let i = 0;
for (const w of WORLDS) {
  const pal = PAL[w];
  for (const role of ROLES) {
    const draw = (cell, f, pulse) => {
      if (role === 'drift') drift(cell, pal.drift, f, pulse);
      else if (role === 'pulse') ringed(cell, pal.pulse, pal.ring, f, pulse);
      else if (role === 'core') core(cell, pal.core, pal.hot, f, pulse);
      else beacon(cell, pal.beacon, pal.spot, f, pulse);
    };
    for (let f = 0; f < 2; f++) draw(at(i + f), f, false);
    tags.push([`${role}_idle_${w}`, [i, i + 1], 4]);
    i += 2;
    for (let f = 0; f < 3; f++) draw(at(i + f), f, true);
    tags.push([`${role}_pulse_${w}`, [i, i + 1, i + 2], 16]);
    i += 3;
  }
}
for (const [name, cells, fps] of tags) tag(ops, name, cells.map((c) => cellAt(c)), fps);
emit(ops);
