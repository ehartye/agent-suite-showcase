// The Observatory: a vizard astronomer under an open dome; the slit is left open for vizard.
import { P, newScene, tag, emit, cellAt, wizard, pixie, rng } from '../../lib.mjs';

const W = 108, H = 192;
const ops = newScene('observatory', W, H, 24);
const C = {
  dome0: '#0b0e1c', dome1: '#121729', dome2: '#1a2036', rib: '#232a44', ribLit: '#39425e',
  shutter: '#1c2238', shutterLit: '#4a5478',
  brass: '#c99a4a', brassLit: '#f5d08a', brassDark: '#6a4a1f', tube: '#d8d4c8', tubeShade: '#8a8678', tubeDark: '#4a4840',
  wood: '#3a2418', woodLit: '#5c3a24', floor: '#120f16', rail: '#2a2236', paper: '#d8cfb4', ink: '#3a3040',
};
const SL = 38, SR = 70, SB = 96; // slit left, right, bottom

function dome(p, i) {
  p.vgrad('dome', 0, 0, W, 170, [C.dome0, C.dome1, C.dome2]);
  // ribs curving down the dome
  for (const x of [6, 22, 86, 102]) {
    p.pline('rib', [[x, 0], [x + (x < 54 ? -2 : 2), 60], [x + (x < 54 ? -6 : 6), 120], [x + (x < 54 ? -12 : 12), 170]], C.rib, 2);
    p.pline('rib_lit', [[x + 1, 0], [x + (x < 54 ? -1 : 3), 60]], C.ribLit);
  }
  for (const y of [40, 90, 140]) p.line('ring_beam', 0, y, W, y, C.rib);
  // shutter edges framing the slit, then the slit itself left open
  p.rect('shutter', SL - 6, 0, 6, SB + 4, C.shutter);
  p.rect('shutter', SR, 0, 6, SB + 4, C.shutter);
  p.rect('shutter_lit', SL - 1, 0, 1, SB + 4, C.shutterLit);
  p.rect('shutter_lit', SR, 0, 1, SB + 4, C.shutterLit);
  for (let y = 4; y < SB; y += 8) {
    p.px('rivet', SL - 4, y, C.shutterLit);
    p.px('rivet', SR + 3, y, C.shutterLit);
  }
  p.rect('slit_sill', SL - 6, SB, SR - SL + 12, 4, C.ribLit);
  p.rect('slit', SL, 0, SR - SL, SB, null, { erase: true });
  // star charts pinned to the walls
  for (const [x, y] of [[4, 104], [84, 110]]) {
    p.rect('chart', x, y, 18, 14, C.paper);
    p.rect('chart_edge', x, y, 18, 1, '#f3ead0');
    const r = rng(x);
    for (let k = 0; k < 7; k++) p.px('chart_star', x + 2 + r() * 14, y + 2 + r() * 10, C.ink);
    p.line('chart_line', x + 3, y + 9, x + 9, y + 4, C.ink);
    p.line('chart_line', x + 9, y + 4, x + 15, y + 8, C.ink);
  }
  // the telescope on its pier, aimed at the slit
  p.rect('pier', 46, 150, 14, 22, '#2a2a3a');
  p.rect('pier_lit', 46, 150, 3, 22, '#3a3a50');
  p.rect('mount', 44, 142, 18, 8, C.brassDark);
  p.rect('mount_lit', 44, 142, 18, 2, C.brass);
  p.poly('tube', [[42, 150], [52, 154], [80, 90], [70, 86]], C.tube);
  p.poly('tube_shade', [[47, 152], [52, 154], [80, 90], [75, 88]], C.tubeShade);
  p.poly('tube_cap', [[69, 85], [81, 90], [83, 85], [72, 80]], C.tubeDark);
  for (const t of [0.25, 0.55, 0.8]) {
    const x0 = 42 + (70 - 42) * t, y0 = 150 + (86 - 150) * t;
    p.line('tube_ring', x0, y0, x0 + 10, y0 + 4, C.brass);
  }
  p.rect('eyepiece', 38, 152, 5, 3, C.brassDark);
  p.px('eyepiece_glint', 38, 152, C.brassLit);
  // balcony floor and railing
  p.rect('floor', 0, 170, W, 22, C.floor);
  for (let x = 0; x < W; x += 9) p.rect('floor_board', x, 170, 1, 22, '#1a1520');
  p.rect('rail', 0, 160, W, 2, C.rail);
  for (let x = 2; x < W; x += 8) p.rect('rail_post', x, 160, 1, 10, C.rail);
  // a desk with an orrery whose planets turn
  p.rect('desk', 72, 156, 34, 4, C.woodLit);
  p.rect('desk_body', 74, 160, 30, 10, C.wood);
  p.rect('orrery_stem', 88, 140, 1, 16, C.brassDark);
  p.circ('orrery_sun', 88, 139, 2, '#f5b553');
  for (const [r, sp, c] of [[6, 1, '#7fe0c8'], [10, -0.5, '#e07a9b'], [14, 0.25, '#9aa6ff']]) {
    const a = (i / 8) * Math.PI * 2 * sp;
    p.mark('ellipse', 'orrery_orbit', '#3a2a1a', { cx: 88, cy: 139, rx: r, ry: Math.max(1, Math.round(r * 0.3)), filled: false });
    p.px('orrery_planet', 88 + Math.cos(a) * r, 139 + Math.sin(a) * r * 0.3, c);
  }
  p.rect('book', 96, 152, 8, 4, '#4a2a6b');
  p.rect('book_pages', 97, 152, 6, 1, C.paper);
  // a lamp on the desk
  p.rect('lamp_stem', 78, 148, 1, 8, C.brassDark);
  p.rect('lamp_shade', 75, 145, 7, 3, '#2f6a5a');
  p.px('lamp_bulb', 78, 148, i % 4 === 0 ? '#ffe6a8' : '#ffd08a');
}

for (let i = 0; i < 8; i++) {
  const cell = cellAt(i);
  ops.push({ command: 'clear', cell });
  dome(new P(ops, cell), i);
}
tag(ops, 'dome', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellAt(i)), 4);

// the night sky behind the slit (below the scene, which is screen-blended over it)
const skyCell = cellAt(8);
ops.push({ command: 'clear', cell: skyCell });
{
  const p = new P(ops, skyCell);
  p.vgrad('sky', SL, 0, SR - SL, SB, ['#050716', '#0a1030', '#141a48', '#2a2058']);
  p.stars('sky_star', SL, 0, SR - SL, SB, 40, 77, ['#ffffff', '#9aa6ff', '#c8c8f0', '#f5d08a']);
  p.rect('milky', SL + 10, 0, 8, SB, '#1a2050', { pattern: 'scatter' });
}
tag(ops, 'sky', [skyCell], 1);

// the astronomer at the eyepiece (side view), watching and pointing up at hits
const poses = [
  [9, { lift: 0 }],
  [10, { lift: 1 }],
  [11, { arms: 'up', lift: 1, orb: 2 }],
  [12, { arms: 'up', lift: 2, orb: 3, tilt: 1 }],
];
for (const [ci, pose] of poses) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  wizard(p, 30, 186, { view: 'side', staff: 'left', ...pose }, 2);
}
tag(ops, 'observe', [cellAt(9), cellAt(10)], 2);
tag(ops, 'discover', [cellAt(11), cellAt(12), cellAt(11)], 8);

// starlight falling from the slit (lighter)
for (const [ci, strong] of [[13, false], [14, true]]) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  const c = strong ? '#141c34' : '#0b1020';
  p.poly('starlight', [[SL, SB], [SR, SB], [SR + 20, 170], [SL - 14, 170]], c, { pattern: strong ? 'checker' : 'sparse' });
}
tag(ops, 'starlight', [cellAt(13)], 1);
tag(ops, 'shine', [cellAt(14)], 1);

// pixies drifting down out of the slit like slow meteors
const pr = rng(31);
const seeds = Array.from({ length: 6 }, () => ({ x: SL + 4 + pr() * (SR - SL - 8), ph: pr() * 8, c: ['#7fe0c8', '#f5b553', '#e07a9b'][Math.floor(pr() * 3)] }));
for (let k = 0; k < 8; k++) {
  const cell = cellAt(15 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  for (const s of seeds) {
    const t = (k + s.ph) % 8;
    pixie(p, s.x + (s.x < 54 ? -t * 2 : t * 2), SB - 6 + t * 7, s.c, t < 1.5);
  }
}
tag(ops, 'pixies', Array.from({ length: 8 }, (_, k) => cellAt(15 + k)), 6);

emit(ops);
