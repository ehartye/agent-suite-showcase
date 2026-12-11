// Drive-In Double Feature: a desert drive-in at night; the movie screen is left open for vizard.
import { P, newScene, tag, emit, cellAt, wizard, pixie, rng } from '../../lib.mjs';

const W = 224, H = 96;
const ops = newScene('drivein', W, H, 24);
const C = {
  sky0: '#05071a', sky1: '#0b1030', sky2: '#16194a', sky3: '#2a1f5a', hill: '#0a0b20', hillLit: '#151838',
  ground: '#0b0b16', lot: '#11121f', line: '#1d1f33', frame: '#22223a', frameLit: '#3a3a5e', post: '#17172a',
  tail: '#7a1a24', tailHot: '#ff4a5a', chrome: '#8a8ab0', paint: '#3a7a8a', paintLit: '#5ab0b8', paintDark: '#1f4a55',
  booth: '#2a2236', boothLit: '#3e3450', neon: '#ff5fa2', neonCore: '#ffd1e6', amber: '#f5b553',
};
const SX = 34, SY = 8, SW = 96, SH = 44;

function car(p, x, y, w, h, body, tailCol) {
  p.poly('car_roof', [[x + w * 0.22, y], [x + w * 0.78, y], [x + w * 0.88, y + h * 0.45], [x + w * 0.12, y + h * 0.45]], body);
  p.rect('car_window', x + w * 0.25, y + 1, w * 0.5, h * 0.3, '#1a1f3a');
  p.rect('car_body', x, y + h * 0.42, w, h * 0.58, body);
  p.rect('car_bumper', x, y + h - 1, w, 1, '#2a2a40');
  p.rect('car_tail', x + 1, y + h * 0.55, 2, 1, tailCol);
  p.rect('car_tail', x + w - 3, y + h * 0.55, 2, 1, tailCol);
}

function lot(p, i) {
  p.vgrad('sky', 0, 0, W, 62, [C.sky0, C.sky1, C.sky2, C.sky3]);
  const r = rng(9);
  for (let k = 0; k < 70; k++) {
    const x = r() * W, y = r() * 50;
    const tw = (k * 7 + i) % 8 === 0;
    p.px('star', x, y, tw ? '#ffffff' : k % 3 ? '#8a90c8' : '#c8c8f0');
  }
  p.circ('moon', 196, 14, 6, '#f3e9d2');
  p.circ('moon_shade', 198, 12, 5, C.sky1);
  // hills and distant mesas
  p.poly('mesa', [[0, 60], [0, 50], [14, 48], [20, 52], [150, 54], [160, 46], [182, 46], [188, 54], [224, 56], [224, 62]], C.hill);
  p.line('mesa_lit', 160, 46, 182, 46, C.hillLit);
  // the screen: frame, lattice and posts; the picture area is left open
  p.rect('screen_frame', SX - 3, SY - 3, SW + 6, SH + 6, C.frame);
  p.rect('screen_frame_lit', SX - 3, SY - 3, SW + 6, 1, C.frameLit);
  p.rect('screen_hole', SX, SY, SW, SH, null, { erase: true });
  for (let x = SX + 6; x < SX + SW; x += 14) {
    p.rect('screen_post', x, SY + SH + 3, 3, 66 - (SY + SH + 3), C.post);
    p.line('screen_brace', x + 1, SY + SH + 3, x + 13, 64, C.post);
  }
  // ground, lot lines and speaker posts
  p.rect('ground', 0, 62, W, 34, C.ground);
  p.rect('lot', 0, 64, W, 32, C.lot, { pattern: 'scatter', c2: C.ground });
  for (let y = 70; y < 96; y += 9) p.rect('lot_line', 0, y, W, 1, C.line);
  for (const x of [20, 52, 84, 116, 148]) {
    p.rect('speaker_post', x, 64, 1, 7, '#2a2a40');
    p.rect('speaker', x - 1, 63, 3, 2, '#3a3a58');
  }
  // snack bar and projection booth
  p.rect('booth', 168, 44, 40, 22, C.booth);
  p.rect('booth_roof', 166, 42, 44, 3, C.boothLit);
  p.rect('booth_window', 172, 50, 10, 6, '#ffcf7a');
  p.rect('booth_window', 186, 50, 10, 6, '#ffcf7a');
  p.rect('booth_port', 170, 46, 3, 2, '#fff4d0');
  const lit = i % 8 !== 5;
  ['S', 'N', 'A', 'C', 'K'].forEach((_, k) => p.rect('snack_neon', 173 + k * 6, 39, 4, 2, lit ? C.neon : '#5a2347'));
  if (lit) p.rect('snack_neon_core', 173, 39, 28, 1, C.neonCore, { pattern: 'checker' });
  // rows of parked cars facing the screen
  const carCols = ['#3a2a4a', '#2a3a4a', '#4a3a2a', '#2a4a3a', '#4a2a3a'];
  for (let k = 0; k < 6; k++) car(p, 6 + k * 27, 64, 18, 8, carCols[k % 5], C.tail);
  for (let k = 0; k < 4; k++) car(p, 2 + k * 38, 76, 26, 12, carCols[(k + 2) % 5], C.tail);
}

for (let i = 0; i < 8; i++) {
  const cell = cellAt(i);
  ops.push({ command: 'clear', cell });
  lot(new P(ops, cell), i);
}
tag(ops, 'lot', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellAt(i)), 6);

// brake lights flaring on the kick (drawn over the cars)
const brake = cellAt(8);
ops.push({ command: 'clear', cell: brake });
{
  const p = new P(ops, brake);
  for (let k = 0; k < 6; k++) {
    const x = 6 + k * 27;
    p.rect('tail_hot', x + 1, 68, 2, 1, C.tailHot);
    p.rect('tail_hot', x + 15, 68, 2, 1, C.tailHot);
  }
  for (let k = 0; k < 4; k++) {
    const x = 2 + k * 38;
    p.rect('tail_hot', x + 1, 82, 2, 1, C.tailHot);
    p.rect('tail_hot', x + 23, 82, 2, 1, C.tailHot);
    p.rect('tail_glow', x - 1, 81, 6, 3, '#3a0a10', { pattern: 'sparse' });
    p.rect('tail_glow', x + 21, 81, 6, 3, '#3a0a10', { pattern: 'sparse' });
  }
}
tag(ops, 'parked', [cellAt(9)], 1);
tag(ops, 'brake', [brake], 1);

// the vizard in the back of a convertible, watching (10-11) and cheering (12-13)
const poses = [
  [10, { lift: 0 }],
  [11, { lift: 1 }],
  [12, { lift: 1, arms: 'up', orb: 2 }],
  [13, { lift: 2, arms: 'up', orb: 3, tilt: -2 }],
];
for (const [ci, pose] of poses) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  wizard(p, 188, 82, { view: 'back', staff: 'right', flip: true, ...pose }, 1);
}
tag(ops, 'watch', [cellAt(10), cellAt(11)], 2);
tag(ops, 'cheer', [cellAt(12), cellAt(13), cellAt(12)], 8);

// the convertible's rear, in front of the vizard
const conv = cellAt(14);
ops.push({ command: 'clear', cell: conv });
{
  const p = new P(ops, conv);
  p.poly('conv_fin', [[160, 80], [166, 74], [170, 80]], C.paintDark);
  p.poly('conv_fin', [[206, 80], [212, 74], [216, 80]], C.paintDark);
  p.rect('conv_body', 160, 80, 56, 12, C.paint);
  p.rect('conv_lit', 160, 80, 56, 2, C.paintLit);
  p.rect('conv_seat', 170, 76, 36, 5, '#e8dcc0');
  p.rect('conv_seat_lit', 170, 76, 36, 1, '#fff4d0');
  p.rect('conv_chrome', 160, 88, 56, 2, C.chrome);
  p.rect('conv_tail', 161, 83, 4, 3, C.tail);
  p.rect('conv_tail', 211, 83, 4, 3, C.tail);
  p.rect('conv_plate', 182, 86, 12, 3, '#f5b553');
  p.rect('conv_wheel', 164, 92, 8, 4, '#0a0a12');
  p.rect('conv_wheel', 204, 92, 8, 4, '#0a0a12');
}
tag(ops, 'convertible', [conv], 1);

// projector beam from the booth to the screen (lighter), flickering with dust
for (let k = 0; k < 4; k++) {
  const cell = cellAt(15 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  const c = k % 2 ? '#1a1a30' : '#15152a';
  p.poly('beam', [[171, 47], [SX + SW, SY], [SX + SW, SY + SH]], c, { pattern: 'sparse' });
  const r = rng(40 + k);
  for (let j = 0; j < 10; j++) {
    const t = r();
    const x = 171 + (SX + SW - 171) * t;
    const y = 47 + (SY + SH * r() - 47) * t;
    p.px('dust', x, y, '#3a3a5a');
  }
}
tag(ops, 'beam', [cellAt(15), cellAt(16), cellAt(17), cellAt(18)], 10);

// pixies dancing on the convertible's trunk
for (let k = 0; k < 4; k++) {
  const cell = cellAt(19 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  [[166, '#e07a9b'], [176, '#f5b553'], [200, '#7fe0c8'], [210, '#e07a9b']].forEach(([x, c], j) => {
    const hop = [0, 2, 3, 1][(k + j) % 4];
    pixie(p, x, 74 - hop, c, hop === 3);
  });
}
tag(ops, 'pixies', [19, 20, 21, 22].map((i) => cellAt(i)), 8);

emit(ops);
