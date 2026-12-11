// The Rose Window: an organist at night; the window's glass is left open for vizard.
import { P, newScene, tag, emit, cellAt, wizard, pixie, rng } from '../../lib.mjs';

const W = 144, H = 144;
const ops = newScene('rose', W, H, 25);
const C = {
  stone0: '#0d0b14', stone1: '#17131f', stone2: '#221c2c', stoneLit: '#3a3046', stoneHi: '#5a4a62',
  lead: '#1a1520', tracery: '#4a3f55', traceryLit: '#7a6a7e',
  wood: '#3a2418', woodLit: '#5c3a24', woodDark: '#22140d', brass: '#c99a4a', brassLit: '#f5d08a', brassDark: '#7a5a2a',
  flame: '#ffd08a', flameHot: '#fff4d0', wax: '#e8dcc0',
};
const CX = 72, CY = 50, RO = 40;

function window(p) {
  // the glass: a circular opening with tracery drawn over it
  p.circ('window_hole', CX, CY, RO - 2, null, { erase: true });
  p.ring('window_frame', CX, CY, RO, C.tracery);
  p.ring('window_frame', CX, CY, RO - 1, C.lead);
  p.ring('window_frame', CX, CY, RO + 1, C.stoneLit);
  p.ring('window_frame', CX, CY, RO + 2, C.stoneHi);
  // twelve spokes and petal arcs
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2 - Math.PI / 2;
    p.line('spoke', CX + Math.cos(a) * 9, CY + Math.sin(a) * 9, CX + Math.cos(a) * (RO - 2), CY + Math.sin(a) * (RO - 2), C.tracery, 2);
    const b = a + Math.PI / 12;
    p.ring('petal', CX + Math.cos(b) * 30, CY + Math.sin(b) * 30, 6, C.tracery);
  }
  p.ring('inner_ring', CX, CY, 20, C.tracery);
  p.ring('inner_ring', CX, CY, 21, C.lead);
  p.ring('hub', CX, CY, 8, C.tracery);
  p.ring('hub', CX, CY, 9, C.traceryLit);
  p.circ('hub_boss', CX, CY, 3, C.tracery);
  p.px('hub_boss_lit', CX - 1, CY - 1, C.traceryLit);
}

function room(p, i) {
  p.vgrad('nave', 0, 0, W, 112, [C.stone0, C.stone1, C.stone2]);
  // gothic arch surround with masonry
  p.poly('arch', [[18, 112], [18, 40], [30, 14], [CX, 2], [114, 14], [126, 40], [126, 112]], C.stone1);
  for (let y = 6; y < 112; y += 7) {
    const off = (y / 7) % 2 ? 0 : 5;
    for (let x = 18 + off; x < 126; x += 10) p.rect('ashlar', x, y, 9, 1, C.stone0);
  }
  p.pline('arch_rib', [[18, 112], [18, 40], [30, 14], [CX, 2], [114, 14], [126, 40], [126, 112]], C.stoneLit, 2);
  p.pline('arch_rib_hi', [[20, 112], [20, 41], [31, 16], [CX, 5], [112, 16], [124, 41], [124, 112]], C.stone2);
  window(p);
  // columns
  for (const x of [6, 132]) {
    p.rect('column', x, 0, 8, 112, C.stone2);
    p.rect('column_lit', x + 1, 0, 2, 112, C.stoneLit);
    p.rect('column_capital', x - 1, 30, 10, 3, C.stoneLit);
  }
  // organ pipes flanking the lower window
  const pipes = (x0, dir) => {
    for (let k = 0; k < 7; k++) {
      const x = x0 + dir * k * 4;
      const top = 70 + Math.abs(k - 3) * 4;
      p.rect('pipe', x, top, 3, 112 - top, C.brassDark);
      p.rect('pipe_lit', x, top, 1, 112 - top, C.brass);
      p.rect('pipe_mouth', x, top + 8, 3, 1, C.woodDark);
      p.px('pipe_glint', x, top + 2, C.brassLit);
    }
  };
  pipes(24, 1);
  pipes(117, -1);
  // floor and pews
  p.rect('floor', 0, 112, W, 32, '#120e18');
  for (let y = 116; y < 144; y += 6) p.rect('floor_joint', 0, y, W, 1, '#1b1524');
  for (const [y, h] of [[126, 6], [136, 8]]) {
    p.rect('pew_l', 0, y, 50, h, C.woodDark);
    p.rect('pew_l_lit', 0, y, 50, 1, C.woodLit);
    p.rect('pew_r', 94, y, 50, h, C.woodDark);
    p.rect('pew_r_lit', 94, y, 50, 1, C.woodLit);
  }
  // candle stands with flickering flames
  for (const [x, ph] of [[40, 0], [104, 3]]) {
    p.rect('candle_stand', x, 102, 2, 22, C.brassDark);
    p.rect('candle_foot', x - 3, 123, 8, 2, C.brassDark);
    p.rect('candle_cup', x - 2, 101, 6, 2, C.brass);
    p.rect('candle', x, 95, 2, 6, C.wax);
    const fl = [0, 1, 0, -1, 0, 1, 1, 0][(i + ph) % 8];
    p.px('flame', x + (fl > 0 ? 1 : 0), 93 - Math.max(0, fl), C.flame);
    p.px('flame', x, 94, C.flame);
    p.px('flame', x + 1, 94, C.flameHot);
  }
}

for (let i = 0; i < 8; i++) {
  const cell = cellAt(i);
  ops.push({ command: 'clear', cell });
  room(new P(ops, cell), i);
}
tag(ops, 'room', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellAt(i)), 6);

// organ console, drawn in front of the organist
const front = cellAt(8);
ops.push({ command: 'clear', cell: front });
{
  const p = new P(ops, front);
  p.rect('console', 52, 108, 40, 18, C.wood);
  p.rect('console_top', 50, 104, 44, 4, C.woodLit);
  p.rect('console_keys', 54, 106, 36, 2, '#e8dcc0');
  for (let x = 55; x < 90; x += 3) p.px('console_black_key', x, 106, '#1a1218');
  p.rect('console_panel', 56, 112, 32, 10, C.woodDark);
  for (let k = 0; k < 6; k++) p.circ('stop_knob', 59 + k * 5, 116, 1, ['#e8dcc0', '#c94a4a'][k % 2]);
  p.rect('bench', 60, 128, 24, 3, C.woodLit);
  p.rect('bench_leg', 62, 131, 2, 8, C.woodDark);
  p.rect('bench_leg', 80, 131, 2, 8, C.woodDark);
}
tag(ops, 'front', [front], 1);

// organist: the vizard from behind, playing (9-10) and swelling with both arms (11-13)
const poses = [
  [9, { lift: 0, arms: 'forward' }],
  [10, { lift: 1, arms: 'forward', tilt: 1 }],
  [11, { lift: 1, arms: 'up', orb: 2 }],
  [12, { lift: 2, arms: 'up', orb: 3, tilt: -1 }],
  [13, { lift: 1, arms: 'up', orb: 2 }],
];
for (const [ci, pose] of poses) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  wizard(p, 72, 124, { view: 'back', staff: 'right', flip: true, ...pose }, 2);
}
tag(ops, 'play', [cellAt(9), cellAt(10)], 4);
tag(ops, 'swell', [cellAt(11), cellAt(12), cellAt(13), cellAt(12)], 6);

// light shafts from the window (lighter blend): calm and bright
for (const [ci, strong] of [[14, false], [15, true]]) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  const c = strong ? '#3a2a40' : '#1e1626';
  p.poly('shaft', [[CX - 30, 76], [CX - 18, 84], [CX - 44, 144], [CX - 70, 144]], c, { pattern: 'sparse' });
  p.poly('shaft', [[CX + 30, 76], [CX + 18, 84], [CX + 44, 144], [CX + 70, 144]], c, { pattern: 'sparse' });
  p.poly('shaft', [[CX - 10, 90], [CX + 10, 90], [CX + 22, 144], [CX - 22, 144]], c, { pattern: strong ? 'checker' : 'sparse' });
}
tag(ops, 'shafts', [cellAt(14)], 1);
tag(ops, 'shine', [cellAt(15)], 1);

// pixies drifting down the shafts like dust
const pr = rng(5);
const seeds = Array.from({ length: 9 }, () => ({ x: 20 + pr() * 104, y: 70 + pr() * 60, ph: pr() * 8, c: ['#f5b553', '#7fe0c8', '#e07a9b'][Math.floor(pr() * 3)] }));
for (let k = 0; k < 8; k++) {
  const cell = cellAt(16 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  for (const s of seeds) {
    const t = (k + s.ph) % 8;
    pixie(p, s.x + Math.sin((t / 8) * Math.PI * 2) * 3, s.y + t * 1.5, s.c, t < 1.5);
  }
}
tag(ops, 'pixies', Array.from({ length: 8 }, (_, k) => cellAt(16 + k)), 6);

// stained glass behind the vizard light (drawn below the scene, which is screen-blended over it)
const glassCell = cellAt(24);
ops.push({ command: 'clear', cell: glassCell });
{
  const p = new P(ops, glassCell);
  const jewels = ['#4a1030', '#122a5a', '#4a2a0e', '#1e3a2a', '#3a1a4a', '#0e3a4a'];
  for (let k = 0; k < 24; k++) {
    const a0 = (k / 24) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((k + 1) / 24) * Math.PI * 2 - Math.PI / 2;
    const r0 = k % 2 ? 20 : 8;
    p.poly('pane', [[CX + Math.cos(a0) * r0, CY + Math.sin(a0) * r0], [CX + Math.cos(a0) * RO, CY + Math.sin(a0) * RO], [CX + Math.cos(a1) * RO, CY + Math.sin(a1) * RO], [CX + Math.cos(a1) * r0, CY + Math.sin(a1) * r0]], jewels[k % jewels.length], { pattern: 'scatter', c2: jewels[(k + 2) % jewels.length] });
  }
  p.circ('pane_inner', CX, CY, 20, '#5a3a10', { pattern: 'checker', c2: '#3a1030' });
  p.circ('pane_hub', CX, CY, 8, '#7a5a1a');
}
tag(ops, 'glass', [glassCell], 1);

emit(ops);
