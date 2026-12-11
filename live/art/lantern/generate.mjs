// A paper lantern spirit for Lantern Choir: idle (a slow sway) and sing (the paper glows as it sings).
// Normal maps: the paper body is a dome, the brass caps are bevelled, so lights in the scene model them.
import { cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const W = 24, H = 32;
const ops = newScene('lantern', W, H, 8);
const C = {
  brass: '#a8742c', brassLit: '#e0b060', brassDark: '#5c3a14',
  paper: '#c84a2c', paperLit: '#f07a4a', paperDim: '#8a2c1c',
  ink: '#3a1410', glow: '#ffd98a', glowHot: '#fff4d0', cord: '#5c3a14',
};
const dome = { normal: { mode: 'dome', depth: 0.9 } };
const bevel = { normal: { mode: 'bevel', depth: 0.6 } };

function lantern(cell, sway, lit) {
  let n = 0;
  const d = (type, name, color, params, surface) =>
    ops.push({ command: 'draw', type, cell, name: `${name}_${n++}`, color, ...params, ...(surface ? { surface } : {}) });
  const cx = 12 + sway;
  d('line', 'cord', C.cord, { x1: 12, y1: 0, x2: cx, y2: 4 });
  d('rect', 'cap_top', C.brass, { x: cx - 5, y: 4, w: 11, h: 3, filled: true }, bevel);
  d('rect', 'cap_top_lit', C.brassLit, { x: cx - 4, y: 4, w: 9, h: 1, filled: true });
  d('ellipse', 'paper', lit ? C.paperLit : C.paper, { cx, cy: 15, rx: 9, ry: 8, filled: true }, dome);
  if (lit) d('ellipse', 'paper_glow', C.glow, { cx, cy: 15, rx: 5, ry: 5, filled: true, pattern: 'checker', color2: '#00000000' }, dome);
  for (const k of [-6, -2, 2, 6]) d('line', 'rib', lit ? C.paper : C.paperDim, { x1: cx + k * 0.6, y1: 8, x2: cx + k, y2: 15 });
  for (const k of [-6, -2, 2, 6]) d('line', 'rib', lit ? C.paper : C.paperDim, { x1: cx + k, y1: 15, x2: cx + k * 0.6, y2: 22 });
  d('rect', 'band', C.ink, { x: cx - 8, y: 14, w: 17, h: 1, filled: true, pattern: 'sparse', color2: '#00000000' });
  if (lit) d('rect', 'core', C.glowHot, { x: cx - 1, y: 13, w: 3, h: 4, filled: true });
  // A face: sleepy eyes while idle; open eyes and a round mouth when it sings.
  if (lit) {
    d('rect', 'eye_l', C.ink, { x: cx - 4, y: 11, w: 1, h: 2, filled: true });
    d('rect', 'eye_r', C.ink, { x: cx + 4, y: 11, w: 1, h: 2, filled: true });
    d('ellipse', 'mouth', C.ink, { cx, cy: 18, rx: 1, ry: 1 + (sway !== 0 ? 1 : 0), filled: true });
  } else {
    d('line', 'eye_l', C.ink, { x1: cx - 5, y1: 12, x2: cx - 3, y2: 12 });
    d('line', 'eye_r', C.ink, { x1: cx + 3, y1: 12, x2: cx + 5, y2: 12 });
    d('line', 'smile', C.ink, { x1: cx - 1, y1: 18, x2: cx + 1, y2: 18 });
  }
  d('rect', 'cap_bottom', C.brass, { x: cx - 4, y: 23, w: 9, h: 2, filled: true }, bevel);
  d('rect', 'cap_bottom_shade', C.brassDark, { x: cx - 4, y: 24, w: 9, h: 1, filled: true });
  d('line', 'tassel', C.brassLit, { x1: cx, y1: 25, x2: cx + sway, y2: 31 });
}

const swayOf = [0, 1, 0, -1];
for (let i = 0; i < 4; i++) lantern(cellAt(i), swayOf[i], false);
for (let i = 0; i < 4; i++) lantern(cellAt(4 + i), swayOf[i], true);
tag(ops, 'idle', [0, 1, 2, 3].map((i) => cellAt(i)), 4);
tag(ops, 'sing', [4, 5, 6, 7].map((i) => cellAt(i)), 8);
emit(ops);
