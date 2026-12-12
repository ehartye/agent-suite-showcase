// Night Garden: four plants that grow through their tags (seed, sprout, bud, bloom) and sway while they sing,
// a seed packet for each, and a soil bed. 24x40 cells anchored bottom centre.
import { P, cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const ops = newScene('garden', 24, 40, 28);
const C = {
  stem: '#3c6e3a', stemLit: '#62a052', leaf: '#2e5a30', leafLit: '#4f8a44', soil: '#3a2618', soilLit: '#5c3e26', seed: '#c9a46a',
  bell: '#5a6ee0', bellLit: '#9aa8ff', bellDeep: '#3a3fa0', lily: '#eef0ff', lilyShade: '#b4bce0', lilyCore: '#ffd76a',
  cap: '#c8503a', capLit: '#f07a5a', capSpot: '#fff0e0', capGlow: '#7fe8d8', gill: '#e8d0b0', vine: '#2f6a50', star: '#ffe66a', starHot: '#fffbd0',
  paper: '#d8c49a', paperShade: '#a8946a', ink: '#3a2a1a',
};
const draw = (p, type, name, color, params, normal) =>
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color, ...params, ...(normal ? { surface: { normal } } : {}) });
const dome = { mode: 'dome', depth: 1.4 };
const bevel = { mode: 'bevel', width: 1, depth: 1 };

function mound(p) {
  draw(p, 'ellipse', 'mound', C.soil, { cx: 12, cy: 38, rx: 6, ry: 2, filled: true }, dome);
  p.rect('mound_lit', 8, 37, 6, 1, C.soilLit);
}
function stem(p, h, sway = 0) {
  p.line('stem', 12, 38, 12 + sway, 38 - h, C.stem);
  p.line('stem_lit', 13, 38, 13 + sway, 38 - h + 2, C.stemLit);
}
function leaves(p, y, s = 1) {
  draw(p, 'polygon', 'leaf_l', C.leaf, { points: [[12, y], [12 - 6 * s, y - 3], [12 - 2, y + 1]], filled: true }, bevel);
  draw(p, 'polygon', 'leaf_r', C.leafLit, { points: [[13, y - 2], [13 + 6 * s, y - 5], [14, y - 1]], filled: true }, bevel);
}

const STAGES = {
  seed(p) { mound(p); p.rect('seed', 11, 35, 2, 2, C.seed); },
  sprout(p) { mound(p); stem(p, 6); leaves(p, 33, 0.8); },
  bud(p, kind) {
    mound(p); stem(p, 18); leaves(p, 30);
    const c = { bell: C.bellDeep, lily: C.lilyShade, cap: C.cap, vine: C.vine }[kind];
    draw(p, 'ellipse', 'bud', c, { cx: 12, cy: 18, rx: 2, ry: 3, filled: true }, dome);
  },
};

function bloom(p, kind, sway) {
  mound(p);
  if (kind === 'bell') {
    stem(p, 28, sway); leaves(p, 30);
    p.line('arch', 12 + sway, 10, 18 + sway, 12, C.stem);
    for (const [x, y] of [[13, 14], [17, 17], [20, 21]]) {
      draw(p, 'polygon', 'bell', C.bell, { points: [[x - 2 + sway, y - 2], [x + 2 + sway, y - 2], [x + 3 + sway, y + 3], [x - 3 + sway, y + 3]], filled: true }, dome);
      p.px('bell_lit', x - 1 + sway, y - 1, C.bellLit);
      p.px('clapper', x + sway, y + 4, C.lilyCore);
    }
  } else if (kind === 'lily') {
    stem(p, 24, sway); leaves(p, 31); leaves(p, 24, 0.7);
    const x = 12 + sway;
    for (const [dx, dy] of [[-5, -1], [5, -1], [-3, -4], [3, -4], [0, -5]]) {
      draw(p, 'ellipse', 'petal', dy < -3 ? C.lily : C.lilyShade, { cx: x + dx, cy: 13 + dy, rx: 2, ry: 3, filled: true }, dome);
    }
    p.rect('stamen', x - 1, 8, 2, 4, C.lilyCore);
  } else if (kind === 'cap') {
    for (const [x, h, r] of [[7, 8, 4], [13, 14, 6], [19, 6, 3]]) {
      p.rect('cap_stem', x - 1 + (h > 10 ? sway : 0), 38 - h, 3, h, C.gill);
      draw(p, 'ellipse', 'cap', C.cap, { cx: x + (h > 10 ? sway : 0), cy: 38 - h, rx: r, ry: Math.max(2, r - 2), filled: true }, dome);
      p.px('spot', x - 1 + (h > 10 ? sway : 0), 37 - h, C.capSpot);
      p.rect('glow', x - r + 1 + (h > 10 ? sway : 0), 39 - h, r * 2 - 1, 1, C.capGlow);
    }
  } else {
    const pts = [];
    for (let y = 38; y > 6; y -= 2) pts.push([12 + Math.round(Math.sin(y / 4) * 4 + (sway * (38 - y)) / 30), y]);
    p.pline('vine', pts, C.vine);
    pts.filter((_, i) => i % 3 === 1).forEach(([x, y], i) => {
      p.px('star_c', x + (i % 2 ? 2 : -2), y, C.starHot);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.px('star', x + (i % 2 ? 2 : -2) + dx, y + dy, C.star);
    });
    leaves(p, 30, 0.7);
  }
}

function packet(p, kind) {
  draw(p, 'rect', 'packet', C.paper, { x: 4, y: 14, w: 16, h: 22, filled: true }, bevel);
  p.rect('packet_shade', 16, 14, 4, 22, C.paperShade);
  p.rect('fold', 4, 14, 16, 2, C.paperShade);
  const art = new P(p.ops, p.cell);
  const c = { bell: C.bell, lily: C.lily, cap: C.cap, vine: C.star }[kind];
  art.circ('emblem', 12, 25, 4, c);
  art.rect('label', 6, 32, 12, 2, C.ink, { pattern: 'sparse' });
}

const KINDS = ['bell', 'lily', 'cap', 'vine'];
const at = (i) => new P(ops, cellAt(i));
let cell = 0;
for (const kind of KINDS) {
  const first = cell;
  STAGES.seed(at(cell++));
  STAGES.sprout(at(cell++));
  STAGES.bud(at(cell++), kind);
  bloom(at(cell++), kind, 0);
  bloom(at(cell++), kind, 1);
  bloom(at(cell++), kind, -1);
  tag(ops, `${kind}_grow`, [first, first + 1, first + 2, first + 3].map((i) => cellAt(i)), 3);
  tag(ops, `${kind}_sway`, [first + 3, first + 4, first + 3, first + 5].map((i) => cellAt(i)), 4);
}
KINDS.forEach((kind) => {
  packet(at(cell), kind);
  tag(ops, `${kind}_packet`, [cellAt(cell)], 1);
  cell++;
});
emit(ops);
