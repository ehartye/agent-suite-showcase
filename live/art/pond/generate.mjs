// Lantern Choir's pond props, one 32x48 cell each, anchored bottom centre. The world swap shows different props:
// harbor (posts, lighthouse, reeds), festival (bunting, paper boats), first snow (frosted reeds, capped posts).
import { P, cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const ops = newScene('pond', 32, 48, 12);
const C = {
  stem: '#3f5a2c', stemLit: '#6f8f3a', head: '#5c3218', headLit: '#8a4f24', leaf: '#2c4423',
  wood: '#5b3b22', woodLit: '#8a6038', woodDark: '#2e1d10', rope: '#c9b27a',
  stone: '#2a2f4a', stoneLit: '#45507a', stripe: '#b04a44', lamp: '#ffe6a0', lampHot: '#fffbe8',
  paper: '#efe6d2', paperShade: '#b8ae98', candle: '#ffd27a',
  red: '#d8433c', gold: '#f2b83b', teal: '#3fb6a8', cord: '#3a2a20', snow: '#eef4ff', snowShade: '#a9b8d8',
};
const bevel = { normal: { mode: 'bevel', width: 1, depth: 1 } };
const dome = { normal: { mode: 'dome', depth: 1.2 } };
const surf = (p, type, name, color, params, surface) =>
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color, ...params, ...(surface ? { surface } : {}) });

function reeds(p, lean, frost) {
  const stems = [[9, 14, -1], [15, 8, 0], [21, 12, 1], [26, 20, 1]];
  for (const [x, top, dir] of stems) {
    const tx = x + lean * dir + lean;
    surf(p, 'line', 'stem', C.stem, { x1: x, y1: 47, x2: tx, y2: top + 6 });
    surf(p, 'line', 'stem_lit', C.stemLit, { x1: x + 1, y1: 47, x2: tx + 1, y2: top + 12 });
    surf(p, 'ellipse', 'head', C.head, { cx: tx, cy: top + 3, rx: 1, ry: 3, filled: true }, dome);
    p.px('head_lit', tx, top + 1, C.headLit);
    if (frost) {
      p.px('frost', tx, top, C.snow);
      p.px('frost', tx - 1, top + 1, C.snowShade);
    }
  }
  p.poly('leaf', [[5, 47], [3 + lean, 30], [8, 47]], frost ? C.snowShade : C.leaf);
  p.poly('leaf', [[24, 47], [30 + lean, 33], [27, 47]], frost ? C.snowShade : C.leaf);
  if (frost) p.rect('snow_bank', 2, 45, 28, 3, C.snow);
}

function post(p, capped) {
  surf(p, 'rect', 'pile', C.wood, { x: 12, y: 18, w: 8, h: 30, filled: true }, bevel);
  p.rect('pile_lit', 13, 18, 2, 30, C.woodLit);
  p.rect('pile_dark', 18, 18, 2, 30, C.woodDark);
  for (const y of [26, 29]) p.rect('rope', 11, y, 10, 1, C.rope);
  p.rect('waterline', 11, 40, 10, 1, C.woodDark, { pattern: 'checker' });
  if (capped) {
    surf(p, 'ellipse', 'snow_cap', C.snow, { cx: 16, cy: 18, rx: 5, ry: 2, filled: true }, dome);
    p.rect('snow_drip', 13, 19, 1, 2, C.snowShade);
  } else {
    p.rect('top', 12, 17, 8, 1, C.woodLit);
  }
}

function lighthouse(p, lit) {
  p.poly('tower', [[11, 47], [13, 14], [19, 14], [21, 47]], C.stone);
  surf(p, 'polygon', 'tower_lit', C.stoneLit, { points: [[12, 47], [13, 14], [15, 14], [14, 47]], filled: true }, bevel);
  for (const y of [22, 32, 42]) p.rect('stripe', 12, y, 9, 3, C.stripe, { pattern: 'checker', c2: C.stone });
  p.rect('gallery', 10, 12, 12, 2, C.stone);
  p.rect('lamp_room', 13, 6, 6, 6, lit ? C.lamp : C.stoneLit);
  if (lit) p.rect('lamp_core', 15, 7, 2, 4, C.lampHot);
  p.poly('roof', [[12, 6], [16, 1], [20, 6]], C.stone);
}

function boat(p, flame) {
  p.poly('hull', [[4, 38], [28, 38], [23, 45], [9, 45]], C.paper);
  surf(p, 'polygon', 'hull_shade', C.paperShade, { points: [[16, 38], [28, 38], [23, 45], [16, 45]], filled: true }, bevel);
  p.poly('sail', [[16, 24], [16, 38], [8, 38]], C.paper);
  p.poly('sail_shade', [[16, 26], [16, 38], [22, 38]], C.paperShade);
  p.rect('candle', 19, 31 + flame, 2, 7 - flame, C.paper);
  p.rect('flame', 19, 29 + flame, 2, 2, C.candle);
  p.px('flame_tip', 20, 28 + flame, C.paper);
}

function bunting(p, flutter) {
  p.pline('cord', [[0, 4], [8, 8], [16, 10], [24, 8], [32, 4]], C.cord);
  const flags = [[4, 6, C.red], [12, 9, C.gold], [20, 9, C.teal], [28, 6, C.red]];
  flags.forEach(([x, y, c], i) => {
    const f = (i + flutter) % 2;
    surf(p, 'polygon', 'flag', c, { points: [[x - 3, y], [x + 3, y], [x + f, y + 8]], filled: true }, bevel);
  });
}

const cells = [];
const at = (i) => new P(ops, cellAt(i));
reeds(at(0), 0, false); reeds(at(1), 1, false);
reeds(at(2), 0, true); reeds(at(3), 1, true);
post(at(4), false); post(at(5), true);
lighthouse(at(6), false); lighthouse(at(7), true);
boat(at(8), 0); boat(at(9), 1);
bunting(at(10), 0); bunting(at(11), 1);
tag(ops, 'reeds', [cellAt(0), cellAt(1)], 2);
tag(ops, 'reeds_frost', [cellAt(2), cellAt(3)], 2);
tag(ops, 'post', [cellAt(4)], 1);
tag(ops, 'post_snow', [cellAt(5)], 1);
tag(ops, 'lighthouse', [cellAt(6), cellAt(7)], 1);
tag(ops, 'boat', [cellAt(8), cellAt(9)], 3);
tag(ops, 'bunting', [cellAt(10), cellAt(11)], 3);
void cells;
emit(ops);
