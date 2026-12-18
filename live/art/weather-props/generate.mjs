// Weather Engine props, 32x48 cells anchored bottom centre: a windmill (four blade angles), wind chimes, a cottage
// with a window that lights, and one tree per world (oak, saguaro, pine) with a two-frame sway.
import { P, cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const ops = newScene('wprops', 32, 48, 14);
const C = {
  stone: '#8a8478', stoneLit: '#b8b0a0', stoneDark: '#4e4a44', roof: '#7a3a2a', roofLit: '#a8523a', sail: '#e8dcc0', sailShade: '#b3a68a',
  wood: '#5b3b22', woodLit: '#8a6038', glass: '#2a3248', lamp: '#ffd27a', lampHot: '#fff2c4', metal: '#9aa8b8', metalLit: '#dfe8f2',
  leaf: '#3d6e34', leafLit: '#5f9a44', leafDark: '#284a24', cactus: '#4f7a3a', cactusLit: '#79a456', pine: '#24443a', pineLit: '#3a6452', snow: '#eef4ff',
};
const draw = (p, type, name, color, params, normal) =>
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color, ...params, ...(normal ? { surface: { normal } } : {}) });
const bevel = { mode: 'bevel', width: 1, depth: 1 };
const dome = { mode: 'dome', depth: 1.4 };

function windmill(p, angle) {
  draw(p, 'polygon', 'tower', C.stone, { points: [[10, 47], [13, 16], [19, 16], [22, 47]], filled: true }, bevel);
  p.poly('tower_lit', [[11, 47], [13, 16], [15, 16], [14, 47]], C.stoneLit);
  p.rect('door', 15, 40, 3, 7, C.wood);
  p.rect('window', 15, 27, 2, 3, C.glass);
  draw(p, 'polygon', 'cap', C.roof, { points: [[11, 17], [16, 10], [21, 17]], filled: true }, bevel);
  const hx = 16, hy = 15;
  for (let k = 0; k < 4; k++) {
    const a = angle + (k * Math.PI) / 2;
    const ex = hx + Math.cos(a) * 14, ey = hy + Math.sin(a) * 14;
    const nx = -Math.sin(a) * 2.5, ny = Math.cos(a) * 2.5;
    p.line('spar', hx, hy, ex, ey, C.woodLit);
    p.poly('sail', [[hx + Math.cos(a) * 4, hy + Math.sin(a) * 4], [ex, ey], [ex + nx, ey + ny], [hx + Math.cos(a) * 4 + nx, hy + Math.sin(a) * 4 + ny]], k % 2 ? C.sail : C.sailShade);
  }
  p.rect('hub', hx - 1, hy - 1, 2, 2, C.woodLit);
}

function chimes(p, swing) {
  p.rect('bar', 8, 20, 16, 2, C.wood);
  p.line('hook', 16, 14, 16, 20, C.metal);
  [10, 13, 16, 19, 22].forEach((x, i) => {
    const len = [12, 16, 19, 15, 11][i];
    const dx = swing * ((i % 2) * 2 - 1);
    p.line('string', x, 22, x + dx, 24, C.metal);
    draw(p, 'rect', 'tube', C.metal, { x: x + dx - 1, y: 24, w: 2, h: len, filled: true }, bevel);
    p.rect('tube_lit', x + dx - 1, 24, 1, len, C.metalLit);
  });
  p.circ('striker', 16 + swing, 38, 2, C.woodLit);
}

function cottage(p, lit) {
  draw(p, 'rect', 'walls', C.stone, { x: 5, y: 28, w: 22, h: 19, filled: true }, bevel);
  p.rect('walls_lit', 5, 28, 4, 19, C.stoneLit);
  draw(p, 'polygon', 'roof', C.roof, { points: [[2, 29], [16, 16], [30, 29]], filled: true }, bevel);
  p.poly('roof_lit', [[2, 29], [16, 16], [16, 19], [6, 29]], C.roofLit);
  p.rect('chimney', 22, 17, 3, 8, C.stoneDark);
  p.rect('door', 19, 38, 4, 9, C.wood);
  p.rect('window', 9, 33, 6, 5, lit ? C.lamp : C.glass);
  if (lit) p.rect('window_core', 11, 34, 2, 3, C.lampHot);
  p.rect('mullion', 11, 33, 1, 5, C.wood);
}

function oak(p, sway) {
  p.rect('trunk', 14, 30, 4, 18, C.wood);
  p.rect('trunk_lit', 14, 30, 1, 18, C.woodLit);
  draw(p, 'ellipse', 'canopy', C.leaf, { cx: 16 + sway, cy: 20, rx: 11, ry: 10, filled: true }, dome);
  draw(p, 'ellipse', 'canopy_top', C.leafLit, { cx: 13 + sway, cy: 16, rx: 6, ry: 5, filled: true }, dome);
  p.ell('canopy_shade', 19 + sway, 25, 6, 3, C.leafDark, { pattern: 'checker' });
}

function saguaro(p, sway) {
  draw(p, 'rect', 'trunk', C.cactus, { x: 14, y: 12, w: 5, h: 36, filled: true }, bevel);
  p.rect('trunk_lit', 14, 12, 1, 36, C.cactusLit);
  draw(p, 'rect', 'arm_l', C.cactus, { x: 8 + sway, y: 22, w: 3, h: 11, filled: true }, bevel);
  p.rect('arm_l_join', 9 + sway, 31, 6 - sway, 3, C.cactus);
  draw(p, 'rect', 'arm_r', C.cactus, { x: 22, y: 18, w: 3, h: 9, filled: true }, bevel);
  p.rect('arm_r_join', 18, 26, 6, 3, C.cactus);
}

function pine(p, sway) {
  p.rect('trunk', 15, 36, 3, 12, C.wood);
  // Overlap the trunk and layer the boughs from the broad base up to the swaying tip.
  function tier(x, top, base, halfWidth) {
    draw(p, 'polygon', 'tier', C.pine, { points: [[x, top], [x - halfWidth, base], [x + halfWidth, base]], filled: true }, dome);
    p.line('snow', x - halfWidth + 2, base - 1, x, top + 1, C.snow);
  }
  tier(16, 21, 40, 12);
  tier(16, 11, 28, 9);
  tier(16 + sway, 2, 16, 6);
}

const at = (i) => new P(ops, cellAt(i));
[0, Math.PI / 8, Math.PI / 4, (3 * Math.PI) / 8].forEach((a, i) => windmill(at(i), a));
chimes(at(4), 0); chimes(at(5), 1);
cottage(at(6), false); cottage(at(7), true);
oak(at(8), 0); oak(at(9), 1);
saguaro(at(10), 0); saguaro(at(11), 1);
pine(at(12), 0); pine(at(13), 1);
tag(ops, 'windmill', [0, 1, 2, 3].map((i) => cellAt(i)), 8);
tag(ops, 'chimes', [cellAt(4), cellAt(5)], 6);
tag(ops, 'cottage', [cellAt(6)], 1);
tag(ops, 'cottage_lit', [cellAt(7)], 1);
tag(ops, 'oak', [cellAt(8), cellAt(9)], 2);
tag(ops, 'saguaro', [cellAt(10), cellAt(11)], 1);
tag(ops, 'pine', [cellAt(12), cellAt(13)], 2);
emit(ops);
