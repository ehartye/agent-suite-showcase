// The Crystal Ball: a fortune teller's tent; the ball is left open for vizard's wireframe.
import { P, newScene, tag, emit, cellAt, wizard, pixie, rng } from '../../lib.mjs';

const W = 192, H = 108;
const ops = newScene('crystal', W, H, 24);
const C = {
  tent0: '#1a0a1e', tent1: '#2a0f2e', tent2: '#3a1440', stripe: '#4a1a3a', stripeLit: '#6a2a4a',
  gold: '#d9a441', goldLit: '#ffd98a', goldDark: '#7a5418',
  cloth: '#3a0f24', clothLit: '#5a1a34', clothDark: '#240816', fringe: '#d9a441',
  card: '#f3e9d2', cardBack: '#2a2a6b', ink: '#141233',
};
const BX = 96, BY = 58, BR = 17;

function tent(p, i) {
  p.vgrad('tent', 0, 0, W, 80, [C.tent0, C.tent1, C.tent2]);
  // drapery radiating from the apex
  for (let k = -6; k <= 6; k++) {
    const x1 = BX + k * 18;
    p.poly('drape', [[BX + k * 2, 0], [BX + k * 2 + 3, 0], [x1 + 6, 80], [x1, 80]], k % 2 ? C.stripe : C.tent1);
    p.line('drape_fold', BX + k * 2 + 1, 0, x1 + 3, 80, k % 2 ? C.stripeLit : C.tent2);
  }
  // swag across the top
  for (let k = 0; k < 6; k++) {
    const x0 = k * 32;
    p.pline('swag', [[x0, 2], [x0 + 8, 8], [x0 + 16, 10], [x0 + 24, 8], [x0 + 32, 2]], C.gold);
    p.px('swag_bead', x0 + 16, 11, C.goldLit);
  }
  // hanging lanterns that sway
  for (const [x, len, ph] of [[26, 22, 0], [166, 18, 4], [58, 10, 2], [134, 12, 6]]) {
    const sway = Math.round(Math.sin(((i + ph) / 8) * Math.PI * 2) * 1.4);
    p.line('lantern_chain', x, 0, x + sway, len, C.goldDark);
    p.rect('lantern_cap', x + sway - 2, len, 5, 1, C.gold);
    p.rect('lantern_glass', x + sway - 2, len + 1, 5, 5, '#ff9f43');
    p.rect('lantern_core', x + sway - 1, len + 2, 3, 3, '#ffd98a');
    p.rect('lantern_cap', x + sway - 2, len + 6, 5, 1, C.gold);
  }
  // stars and moons pinned to the drapes
  const r = rng(3);
  for (let k = 0; k < 14; k++) {
    const x = r() * W, y = 14 + r() * 50;
    if (Math.abs(x - BX) < 30) continue;
    const tw = (k + i) % 5 === 0;
    p.px('charm', x, y, tw ? '#fff4d0' : C.gold);
    if (tw) {
      p.px('charm', x - 1, y, C.goldDark);
      p.px('charm', x + 1, y, C.goldDark);
    }
  }
  // table with a fringed cloth
  p.poly('table', [[30, 78], [162, 78], [176, 108], [16, 108]], C.cloth);
  p.poly('table_lit', [[30, 78], [162, 78], [164, 82], [28, 82]], C.clothLit);
  p.rect('cloth_band', 20, 92, 152, 2, C.gold);
  for (let x = 18; x < 176; x += 3) p.line('fringe', x, 104, x, 107, C.fringe);
  p.rect('cloth_shadow', 16, 100, 160, 4, C.clothDark, { pattern: 'checker', c2: C.cloth });
  // brass stand under the ball
  p.poly('stand', [[BX - 10, 80], [BX + 10, 80], [BX + 7, 72], [BX - 7, 72]], C.goldDark);
  p.poly('stand_lit', [[BX - 7, 72], [BX + 7, 72], [BX + 5, 70], [BX - 5, 70]], C.gold);
  p.rect('stand_foot', BX - 12, 80, 24, 2, C.gold);
  p.px('stand_glint', BX - 4, 71, C.goldLit);
  // candles
  for (const [x, ph] of [[46, 0], [146, 5]]) {
    p.rect('candle', x, 72, 3, 8, '#e8dcc0');
    p.rect('candle_drip', x, 72, 1, 3, '#fff4d0');
    const fl = [0, 1, 0, 0, -1, 0, 1, 0][(i + ph) % 8];
    p.rect('flame', x + 1, 68 - Math.max(0, fl), 1, 3, '#ffd08a');
    p.px('flame_hot', x + 1, 70, '#fff4d0');
  }
  // tarot cards laid face down (the flip tag turns them)
  for (const x of [60, 120]) {
    p.poly('card', [[x, 84], [x + 10, 84], [x + 12, 92], [x + 2, 92]], C.cardBack);
    p.px('card_star', x + 6, 88, C.gold);
  }
}

function ball(p) {
  // the ball's glass is a transparent hole; rim highlights sit on top of the vizard scene
  p.circ('ball_hole', BX, BY, BR, null, { erase: true });
  p.ring('ball_rim', BX, BY, BR, '#2a4a5a');
  p.ring('ball_rim', BX, BY, BR + 1, '#0e1a22');
}

for (let i = 0; i < 8; i++) {
  const cell = cellAt(i);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  tent(p, i);
  ball(p);
}
tag(ops, 'tent', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellAt(i)), 8);

// the vizard behind the table, hands hovering over the ball; the ball is cut out of him
const poses = [
  [8, { arms: 'spread', lift: 0 }],
  [9, { arms: 'spread', lift: 1 }],
  [10, { arms: 'up', lift: 1, orb: 2 }],
  [11, { arms: 'up', lift: 2, orb: 3 }],
];
for (const [ci, pose] of poses) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  wizard(p, BX, 68, { view: 'front', staff: 'left', ...pose }, 2);
  p.circ('ball_cut', BX, BY, BR + 1, null, { erase: true });
  // the table front hides the robe's hem
  p.rect('table_cut', 20, 78, 152, 30, null, { erase: true });
}
tag(ops, 'gaze', [cellAt(8), cellAt(9)], 3);
tag(ops, 'conjure', [cellAt(10), cellAt(11), cellAt(10)], 8);

// cards flipping face up (lighter glint) on hits
for (const [ci, k] of [[12, 0], [13, 1], [14, 2]]) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  for (const x of [60, 120]) {
    if (k === 0) {
      p.poly('card_edge', [[x + 4, 84], [x + 7, 84], [x + 9, 92], [x + 6, 92]], C.card);
    } else {
      p.poly('card_face', [[x, 84], [x + 10, 84], [x + 12, 92], [x + 2, 92]], C.card);
      p.circ('card_sun', x + 6, 88, 2, k === 2 ? '#e07a9b' : '#f5b553');
      p.px('card_eye', x + 6, 88, C.ink);
    }
  }
}
tag(ops, 'down', [cellAt(15)], 1);
tag(ops, 'flip', [cellAt(12), cellAt(13), cellAt(14), cellAt(14), cellAt(14)], 10);

// glow of the ball on the cloth and the teller (lighter): resting and flaring
for (const [ci, strong] of [[16, false], [17, true]]) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  const c = strong ? '#1f4a4a' : '#122a2e';
  p.ell('glow_cloth', BX, 84, strong ? 48 : 36, 6, c, { pattern: strong ? 'checker' : 'sparse' });
  p.circ('ball_cut', BX, BY, BR + 1, null, { erase: true });
}
tag(ops, 'aura', [cellAt(16)], 1);
tag(ops, 'flare', [cellAt(17)], 1);

// pixies orbiting the ball
for (let k = 0; k < 6; k++) {
  const cell = cellAt(18 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  for (let j = 0; j < 5; j++) {
    const a = ((k / 6) + j / 5) * Math.PI * 2;
    const x = BX + Math.cos(a) * (BR + 10);
    const y = BY + Math.sin(a) * (BR * 0.45) - 2;
    if (Math.sin(a) < -0.2 && Math.abs(Math.cos(a)) < 0.9) continue; // behind the ball
    pixie(p, x, y, ['#7fe0c8', '#e07a9b', '#f5b553'][j % 3], j === k % 5);
  }
}
tag(ops, 'pixies', Array.from({ length: 6 }, (_, k) => cellAt(18 + k)), 8);

emit(ops);
