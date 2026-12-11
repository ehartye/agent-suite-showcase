// Arcade After Hours: the last player in a closed arcade. The cabinet screen is left open for vizard.
import { P, newScene, tag, emit, cellAt, wizard, pixie, rng } from '../../lib.mjs';

const W = 192, H = 108;
const ops = newScene('arcade', W, H, 23);
const C = {
  wall0: '#0b0820', wall1: '#140e30', wall2: '#1d1442',
  floor: '#120c26', carpet: '#2a1b55',
  body: '#221838', bodySide: '#160f28', bodyLit: '#35265c', trimPink: '#ff5fa2', trimAmber: '#f5b553',
  bezel: '#0a0714', panel: '#3a2a66', panelLit: '#54408f', glass: '#0f2b3a',
  neon: '#ff5fa2', neonCore: '#ffd1e6', neonDim: '#5a2347', teal: '#7fe0c8', tealDim: '#1f5a57',
};

// 3x5 pixel letters for the marquee
const FONT = {
  V: ['101', '101', '101', '010', '010'], I: ['111', '010', '010', '010', '111'], Z: ['111', '001', '010', '100', '111'],
  A: ['010', '101', '111', '101', '101'], R: ['110', '101', '110', '101', '101'], D: ['110', '101', '101', '101', '110'],
};
function text(p, str, x, y, c) {
  for (const ch of str) {
    FONT[ch].forEach((row, j) => [...row].forEach((b, i) => b === '1' && p.px('marquee_letter', x + i, y + j, c)));
    x += 4;
  }
}

function sideCabinet(p, x0, flip, screenCol, i) {
  const f = (dx) => (flip ? x0 - dx : x0 + dx);
  p.poly('side_cab', [[f(0), 24], [f(40), 30], [f(40), 104], [f(0), 108]], C.bodySide);
  p.poly('side_cab_face', [[f(4), 28], [f(36), 33], [f(36), 62], [f(4), 60]], C.bezel);
  p.poly('side_screen', [[f(7), 32], [f(33), 36], [f(33), 58], [f(7), 57]], '#0c1630');
  // a small game on the screen: invaders that step each frame
  const r = rng(7 + (flip ? 3 : 0));
  for (let k = 0; k < 6; k++) {
    const ix = 10 + (k % 3) * 7 + ((i >> 1) % 2) * 2;
    const iy = 38 + Math.floor(k / 3) * 5;
    p.rect('side_invader', f(ix + (flip ? 3 : 0)), iy, 3, 2, screenCol);
    p.px('side_invader_leg', f(ix + (flip ? 3 : 0)) + (i % 2), iy + 2, screenCol);
  }
  p.rect('side_ship', f(18 + Math.round(4 * Math.sin(i / 1.3)) + (flip ? 3 : 0)), 53, 3, 2, '#f5b553');
  p.poly('side_marquee', [[f(2), 22], [f(38), 27], [f(38), 32], [f(2), 27]], flip ? '#3a1f5e' : '#1f3a5e');
  p.poly('side_panel', [[f(2), 64], [f(40), 66], [f(40), 72], [f(2), 70]], C.panel);
  p.px('side_button', f(26), 67, '#ff5fa2');
  p.px('side_button', f(30), 68, '#7fe0c8');
  p.line('side_trim', f(0), 24, f(0), 108, flip ? C.trimPink : C.trimAmber);
  void r;
}

function room(p, i) {
  p.vgrad('wall', 0, 0, W, 86, [C.wall0, C.wall1, C.wall2]);
  // neon sign on the back wall: a star and a bolt, flickering on frames 3 and 6
  const lit = i !== 3 && i !== 6;
  const nc = lit ? C.neon : C.neonDim;
  p.pline('neon_star', [[160, 4], [162, 9], [167, 9], [163, 12], [165, 17], [160, 14], [155, 17], [157, 12], [153, 9], [158, 9], [160, 4]], nc);
  if (lit) p.px('neon_core', 160, 10, C.neonCore);
  const bolt = i === 5 ? C.tealDim : C.teal;
  p.pline('neon_bolt', [[24, 4], [20, 11], [25, 11], [21, 18]], bolt);
  // floor and carpet
  p.rect('floor', 0, 86, W, 22, C.floor);
  p.rect('carpet', 0, 86, W, 22, C.carpet, { pattern: 'scatter', c2: '#3b2a7a' });
  p.rect('carpet_confetti', 0, 88, W, 20, C.floor, { pattern: 'sparse', c2: '#120c26' });
  const r = rng(11);
  for (let k = 0; k < 26; k++) p.px('carpet_star', r() * W, 88 + r() * 20, ['#ff5fa2', '#7fe0c8', '#f5b553'][k % 3]);
  sideCabinet(p, 4, false, '#ff5fa2', i);
  sideCabinet(p, 188, true, '#7fe0c8', i);

  // main cabinet
  p.rect('cab_side_l', 58, 6, 6, 102, C.bodySide);
  p.rect('cab_side_r', 128, 6, 6, 102, C.bodySide);
  p.line('cab_stripe', 60, 20, 60, 108, C.trimPink);
  p.line('cab_stripe', 62, 30, 62, 108, C.trimAmber);
  p.line('cab_stripe', 131, 20, 131, 108, C.trimPink);
  p.line('cab_stripe', 129, 30, 129, 108, C.trimAmber);
  p.rect('cab_face', 64, 6, 64, 102, C.body);
  // marquee
  p.rect('marquee', 64, 6, 64, 12, '#ff9f43');
  p.rect('marquee_band', 64, 12, 64, 6, '#ff5fa2', { pattern: 'checker', c2: '#ff9f43' });
  p.rect('marquee_edge', 64, 17, 64, 1, '#ffd1e6');
  text(p, 'VIZARD', 85, 8, '#2a0f3d');
  // bezel and screen opening (left transparent for the vizard scene)
  p.rect('bezel', 66, 20, 60, 42, C.bezel);
  p.rect('bezel_lit', 66, 20, 60, 1, C.bodyLit);
  p.erase('screen_hole', [[73, 24], [119, 24], [120, 25], [120, 56], [119, 57], [73, 57], [72, 56], [72, 25]]);
  // glass glare on the bezel corners
  p.px('glare', 74, 25, '#3b5a77');
  p.px('glare', 75, 25, '#3b5a77');
  p.px('glare', 74, 26, '#3b5a77');
  // control panel
  p.poly('panel', [[60, 66], [132, 66], [128, 62], [64, 62]], C.panelLit);
  p.rect('panel_front', 60, 66, 72, 6, C.panel);
  p.rect('panel_edge', 60, 66, 72, 1, '#6c54b0');
  p.rect('joy_base', 76, 63, 4, 2, '#0a0714');
  p.rect('joy_stick', 77, 60, 2, 3, '#9a9ab8');
  p.circ('joy_ball', 78, 59, 2, '#e04a4a');
  p.px('joy_hot', 77, 58, '#ffb0b0');
  [[100, '#ff5fa2'], [106, '#7fe0c8'], [112, '#f5b553']].forEach(([bx, c]) => {
    p.rect('button', bx, 63, 3, 2, c);
    p.px('button_hot', bx, 63, '#ffffff');
  });
  // coin door
  p.rect('coin_door', 84, 80, 24, 18, '#1a1230');
  p.rect('coin_slot', 89, 84, 4, 6, '#2a0f0f');
  p.rect('coin_slot', 99, 84, 4, 6, '#2a0f0f');
  p.rect('coin_lamp', 90, 85, 2, 4, i % 4 < 2 ? '#ff9f43' : '#c96a1f');
  p.rect('coin_lamp', 100, 85, 2, 4, i % 4 < 2 ? '#c96a1f' : '#ff9f43');
  p.rect('cab_kick', 64, 104, 64, 4, '#0a0714');
}

// cells 0-7: room loop
for (let i = 0; i < 8; i++) {
  const cell = cellAt(i);
  ops.push({ command: 'clear', cell });
  room(new P(ops, cell), i);
}
tag(ops, 'room', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellAt(i)), 8);

// cells 8-9 idle, 10-12 hit: the vizard from behind, playing
const poses = [
  [8, { lift: 0 }],
  [9, { lift: 1 }],
  [10, { lift: 2, tilt: -2, orb: 2 }],
  [11, { lift: 3, tilt: -3, orb: 3 }],
  [12, { lift: 1, tilt: -1, orb: 2 }],
];
for (const [ci, pose] of poses) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  p.ell('wiz_shadow', 96, 106, 14, 2, '#0a0714', { pattern: 'checker' });
  wizard(p, 96, 107, { view: 'back', arms: 'forward', staff: 'right', flip: true, ...pose }, 2);
}
tag(ops, 'idle', [cellAt(8), cellAt(9)], 4);
tag(ops, 'hit', [cellAt(10), cellAt(11), cellAt(12)], 12);

// cells 13-14: screen light spill (drawn with a "lighter" blend)
for (const [ci, strong] of [[13, false], [14, true]]) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  const c = strong ? '#24304a' : '#141a2a';
  p.poly('spill_panel', [[64, 62], [128, 62], [132, 72], [60, 72]], c, { pattern: strong ? 'checker' : 'sparse' });
  p.poly('spill_floor', [[56, 96], [136, 96], [150, 108], [42, 108]], c, { pattern: 'sparse' });
  p.rect('spill_bezel', 66, 58, 60, 3, c, { pattern: 'checker' });
}
tag(ops, 'spill', [cellAt(13)], 1);
tag(ops, 'flare', [cellAt(14)], 1);

// cells 15-22: pixies leaking out of the screen
const pr = rng(23);
const seeds = Array.from({ length: 7 }, () => ({ x: 74 + pr() * 46, ph: pr() * 8, c: ['#ff5fa2', '#7fe0c8', '#f5b553'][Math.floor(pr() * 3)] }));
for (let k = 0; k < 8; k++) {
  const cell = cellAt(15 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  for (const s of seeds) {
    const t = (k + s.ph) % 8;
    const y = 54 - t * 6;
    const x = s.x + Math.sin((t + s.ph) * 1.1) * 4 + (s.x < 96 ? -t * 2 : t * 2);
    if (y > 2) pixie(p, x, y, s.c, t < 2);
  }
}
tag(ops, 'pixies', Array.from({ length: 8 }, (_, k) => cellAt(15 + k)), 8);

emit(ops);
