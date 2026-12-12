// Clockwork Orchestra's music-box drum: a brass cylinder on its axle with a steel comb beneath. The visitor's pins
// are drawn on top of it at run time. Two frames: the cylinder's engraving shifts by one step as it turns.
import { P, cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const W = 256, H = 64;
const ops = newScene('pindrum', W, H, 2);
const C = { brass: '#b88a2e', brassLit: '#f0cd78', brassDark: '#6e4c14', steel: '#8c98a8', steelLit: '#dfe6ee', steelDark: '#4a5462', wood: '#4a2e1a', woodLit: '#7a4e2c', engrave: '#8a6420' };
const draw = (p, type, name, color, params, normal) =>
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color, ...params, ...(normal ? { surface: { normal } } : {}) });

function drum(p, phase) {
  draw(p, 'rect', 'plinth', C.wood, { x: 0, y: 50, w: W, h: 14, filled: true }, { mode: 'bevel', width: 2, depth: 1 });
  p.rect('plinth_lit', 0, 50, W, 1, C.woodLit);
  p.rect('axle', 2, 24, W - 4, 3, C.steelDark);
  draw(p, 'rect', 'cylinder', C.brass, { x: 12, y: 6, w: W - 24, h: 40, filled: true }, { mode: 'grid', x: 12, y: 6, rows: ['8888888888888888', '8888888888888888', '5555555555555555', '5555555555555555', '2222222222222222'] });
  p.rect('cylinder_hi', 12, 10, W - 24, 2, C.brassLit);
  p.rect('cylinder_lo', 12, 42, W - 24, 4, C.brassDark);
  for (let x = 16 + phase * 7; x < W - 14; x += 14) p.rect('engrave', x, 7, 1, 38, C.engrave, { pattern: 'sparse' });
  for (const x of [6, W - 12]) draw(p, 'rect', 'cap', C.brassDark, { x, y: 3, w: 6, h: 46, filled: true }, { mode: 'bevel', width: 2, depth: 1 });
  // The comb: a row of steel teeth under the cylinder.
  draw(p, 'rect', 'comb_back', C.steelDark, { x: 20, y: 46, w: W - 40, h: 4, filled: true }, { mode: 'bevel', width: 1, depth: 1 });
  for (let x = 22; x < W - 22; x += 3) p.rect('tooth', x, 44, 2, 3, x % 2 ? C.steelLit : C.steel);
}
drum(new P(ops, cellAt(0)), 0);
drum(new P(ops, cellAt(1)), 1);
tag(ops, 'turn', [cellAt(0), cellAt(1)], 4);
emit(ops);
