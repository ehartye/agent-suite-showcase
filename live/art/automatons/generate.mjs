// Clockwork Orchestra's four tin automatons (32x40 cells, anchored bottom centre), each with idle (a wind-up bob)
// and play (the action on its own notes): a drummer, a tuba player, a toy-piano player and a horn player.
import { P, cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const ops = newScene('automatons', 32, 40, 16);
const C = {
  skin: '#f1c9a0', cheek: '#e8848a', eye: '#2a1a14', base: '#3a2a1e', baseLit: '#6b4e33', key: '#d9b04a', keyLit: '#f7dc8a',
  gold: '#e0b54a', goldLit: '#fff0a8', brass: '#c9962f', brassLit: '#f4d27a', brassDark: '#7a5418', white: '#f4f0e6', ink: '#1e1a22',
  wood: '#7a4a2a', woodLit: '#a8703f', drumRed: '#c23b3b', plume: '#f4f0e6',
};
const COATS = { drum: ['#b8352f', '#e0614a'], tuba: ['#2f5fb8', '#4f86e0'], keys: ['#2f8a5a', '#4fb47c'], horn: ['#6a3fa0', '#9466cc'] };
const draw = (p, type, name, color, params, normal) =>
  p.ops.push({ command: 'draw', type, cell: p.cell, name: `${name}_${p.n++}`, color, ...params, ...(normal ? { surface: { normal } } : {}) });
const dome = { mode: 'dome', depth: 1.3 };
const bevel = { mode: 'bevel', width: 1, depth: 1 };

function body(p, who, bob) {
  const [coat, coatLit] = COATS[who];
  const y = bob;
  draw(p, 'ellipse', 'base', C.base, { cx: 16, cy: 37, rx: 10, ry: 3, filled: true }, bevel);
  p.rect('base_lit', 7, 35, 18, 1, C.baseLit);
  // Wind-up key on the back (left side), turning between frames.
  p.rect('key_shaft', 5, 26 + y, 4, 1, C.key);
  if (bob) p.rect('key_bow', 2, 23 + y, 2, 7, C.keyLit);
  else p.rect('key_bow', 1, 25 + y, 4, 3, C.keyLit);
  draw(p, 'rect', 'coat', coat, { x: 10, y: 20 + y, w: 12, h: 15 - y, filled: true }, dome);
  p.rect('coat_lit', 11, 21 + y, 2, 13 - y, coatLit);
  for (const by of [23, 27, 31]) p.px('button', 16, by + y, C.gold);
  p.rect('belt', 10, 29 + y, 12, 1, C.ink);
  draw(p, 'circle', 'head', C.skin, { cx: 16, cy: 14 + y, r: 5, filled: true }, dome);
  p.px('eye_l', 14, 13 + y, C.eye);
  p.px('eye_r', 18, 13 + y, C.eye);
  p.px('cheek_l', 13, 15 + y, C.cheek);
  p.px('cheek_r', 19, 15 + y, C.cheek);
  return y;
}

function drummer(p, bob, hit) {
  const y = body(p, 'drum', bob);
  draw(p, 'rect', 'shako', C.ink, { x: 12, y: 3 + y, w: 8, h: 7, filled: true }, bevel);
  p.rect('shako_band', 12, 8 + y, 8, 1, C.gold);
  p.rect('plume', 15, 0 + y, 2, 4, C.plume);
  draw(p, 'ellipse', 'drum', C.drumRed, { cx: 16, cy: 31, rx: 8, ry: 4, filled: true }, dome);
  p.ell('drum_head', 16, 28, 8, 2, C.white);
  p.line('drum_rope', 9, 30, 23, 33, C.gold);
  const sy = hit ? 27 : 18;
  p.line('stick_l', 11, 24 + y, 9 + (hit ? 4 : 0), sy, C.woodLit);
  p.line('stick_r', 21, 24 + y, 23 - (hit ? 4 : 0), sy, C.woodLit);
}

function tuba(p, bob, blow) {
  const y = body(p, 'tuba', bob);
  draw(p, 'ellipse', 'cap', COATS.tuba[0], { cx: 16, cy: 9 + y, rx: 6, ry: 2, filled: true }, bevel);
  p.rect('visor', 16, 10 + y, 6, 1, C.ink);
  if (blow) { p.px('puff_l', 12, 15 + y, C.cheek); p.px('puff_r', 20, 15 + y, C.cheek); }
  draw(p, 'circle', 'coil', C.brass, { cx: 15, cy: 27, r: 6, filled: true }, dome);
  p.circ('coil_hole', 15, 27, 3, C.brassDark);
  p.rect('pipe', 19, 13, 3, 12, C.brass);
  draw(p, 'ellipse', 'bell', blow ? C.brassLit : C.brass, { cx: 24, cy: 9 - (blow ? 1 : 0), rx: 6, ry: 4, filled: true }, dome);
  p.ell('bell_mouth', 24, 8 - (blow ? 1 : 0), 4, 2, C.brassDark);
}

function pianist(p, bob, press) {
  const y = body(p, 'keys', bob);
  draw(p, 'polygon', 'hat', C.ink, { points: [[11, 10 + y], [16, 3 + y], [21, 10 + y]], filled: true }, bevel);
  p.px('pompom', 16, 2 + y, C.gold);
  draw(p, 'rect', 'piano', C.wood, { x: 5, y: 28, w: 22, h: 9, filled: true }, bevel);
  p.rect('piano_lit', 5, 28, 22, 1, C.woodLit);
  p.rect('keys_white', 6, 29, 20, 3, C.white);
  for (let k = 7; k < 26; k += 3) p.px('key_black', k, 29, C.ink);
  const hy = press ? 29 : 25;
  p.line('arm_l', 11, 22 + y, 10, hy, COATS.keys[1]);
  p.line('arm_r', 21, 22 + y, 22, hy, COATS.keys[1]);
}

function hornist(p, bob, blow) {
  const y = body(p, 'horn', bob);
  draw(p, 'rect', 'cap', C.ink, { x: 11, y: 7 + y, w: 10, h: 3, filled: true }, bevel);
  p.rect('cap_band', 11, 9 + y, 10, 1, C.gold);
  const tilt = blow ? -2 : 0;
  p.line('horn_pipe', 19, 15 + y, 27, 13 + y + tilt, C.brassLit);
  draw(p, 'polygon', 'horn_bell', blow ? C.goldLit : C.brass, { points: [[26, 13 + y + tilt], [31, 9 + y + tilt], [31, 18 + y + tilt]], filled: true }, bevel);
  p.line('arm', 20, 22 + y, 24, 15 + y + tilt, COATS.horn[1]);
  if (blow) p.px('note', 30, 6 + y, C.goldLit);
}

const at = (i) => new P(ops, cellAt(i));
const who = [drummer, tuba, pianist, hornist];
const names = ['drum', 'bass', 'keys', 'horn'];
who.forEach((fn, w) => {
  fn(at(w * 4 + 0), 0, false);
  fn(at(w * 4 + 1), 1, false);
  fn(at(w * 4 + 2), 0, true);
  fn(at(w * 4 + 3), 1, true);
  tag(ops, `${names[w]}_idle`, [cellAt(w * 4), cellAt(w * 4 + 1)], 3);
  tag(ops, `${names[w]}_play`, [cellAt(w * 4 + 2), cellAt(w * 4 + 3)], 12);
});
emit(ops);
