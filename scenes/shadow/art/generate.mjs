// The Shadow Theatre: a caravanserai courtyard at night; the lit cloth is left open for vizard's shadows.
import { P, newScene, tag, emit, cellAt, wizard, pixie, rng } from '../../lib.mjs';

const W = 192, H = 108;
const ops = newScene('shadow', W, H, 24);
const C = {
  sky0: '#070615', sky1: '#120c26', wall: '#2a1a1e', wallLit: '#3e2628', wallDark: '#1a1014', arch: '#120a0e',
  sand: '#5a3a24', frame: '#4a2a14', frameLit: '#7a4a22', frameDark: '#2a160a',
  rug: '#5a1a24', rugLit: '#7a2a2e', rugGold: '#c98a3a', crowd: '#0c0709', crowdRim: '#3a2018',
};
const X0 = 56, Y0 = 14, CW = 80, CH = 50;

function courtyard(p, i) {
  p.vgrad('sky', 0, 0, W, 24, [C.sky0, C.sky1]);
  p.stars('star', 0, 0, W, 16, 30, 12 + (i % 2), ['#f3e9d2', '#c8a8f0', '#f5b553']);
  // arcade of pointed arches
  p.rect('wall', 0, 16, W, 64, C.wall);
  for (let k = 0; k < 7; k++) {
    const x = 4 + k * 28;
    p.poly('arch', [[x, 70], [x, 40], [x + 4, 32], [x + 10, 28], [x + 16, 32], [x + 20, 40], [x + 20, 70]], C.arch);
    p.pline('arch_rim', [[x - 1, 70], [x - 1, 40], [x + 3, 31], [x + 10, 27], [x + 17, 31], [x + 21, 40], [x + 21, 70]], C.wallLit);
    p.rect('pillar_cap', x + 21, 38, 6, 2, C.wallLit);
  }
  p.rect('cornice', 0, 16, W, 3, C.wallLit);
  p.rect('cornice_shadow', 0, 19, W, 1, C.wallDark);
  // the screen frame; the cloth area is left open
  p.rect('frame', X0 - 5, Y0 - 5, CW + 10, CH + 10, C.frame);
  p.rect('frame_lit', X0 - 5, Y0 - 5, CW + 10, 1, C.frameLit);
  for (let x = X0 - 3; x < X0 + CW + 3; x += 6) {
    p.px('frame_carving', x, Y0 - 3, C.frameLit);
    p.px('frame_carving', x + 3, Y0 + CH + 2, C.frameLit);
  }
  p.poly('frame_crest', [[X0 + CW / 2 - 10, Y0 - 5], [X0 + CW / 2, Y0 - 11], [X0 + CW / 2 + 10, Y0 - 5]], C.frame);
  p.px('frame_crest_gem', X0 + CW / 2, Y0 - 8, '#7fe0c8');
  p.rect('cloth_hole', X0, Y0, CW, CH, null, { erase: true });
  p.rect('frame_leg', X0 - 4, Y0 + CH + 5, 3, 16, C.frameDark);
  p.rect('frame_leg', X0 + CW + 1, Y0 + CH + 5, 3, 16, C.frameDark);
  // ground and rugs
  p.rect('ground', 0, 80, W, 28, C.sand);
  p.rect('ground_dark', 0, 80, W, 28, '#3a2416', { pattern: 'scatter' });
  p.poly('rug', [[20, 84], [172, 84], [186, 108], [6, 108]], C.rug);
  p.poly('rug_border', [[24, 86], [168, 86], [170, 88], [22, 88]], C.rugGold);
  for (let x = 30; x < 166; x += 10) p.px('rug_motif', x, 94, C.rugGold);
  // lantern strings with coloured glass, swaying
  const cols = ['#f5b553', '#e07a9b', '#7fe0c8', '#f5b553', '#c98aff'];
  for (const [xa, xb, ya, sag, ph] of [[0, 56, 20, 10, 0], [136, 192, 20, 10, 3]]) {
    const pts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      pts.push([xa + (xb - xa) * t, ya + Math.sin(t * Math.PI) * sag]);
    }
    p.pline('lantern_string', pts, '#5a3a24');
    for (let k = 1; k < 8; k += 2) {
      const [x, y] = pts[k];
      const sway = Math.round(Math.sin(((i + ph + k) / 8) * Math.PI * 2));
      p.rect('lantern', x - 1 + sway, y + 1, 3, 4, cols[(k + ph) % cols.length]);
      p.px('lantern_core', x + sway, y + 2, '#fff4d0');
    }
  }
}

for (let i = 0; i < 8; i++) {
  const cell = cellAt(i);
  ops.push({ command: 'clear', cell });
  courtyard(new P(ops, cell), i);
}
tag(ops, 'courtyard', [0, 1, 2, 3, 4, 5, 6, 7].map((i) => cellAt(i)), 4);

// the lit cloth behind the vizard scene (multiplied over it): a lamp hot spot fading to the edges
const cloth = cellAt(8);
ops.push({ command: 'clear', cell: cloth });
{
  const p = new P(ops, cloth);
  p.rect('cloth', X0, Y0, CW, CH, '#a8642a');
  p.ell('cloth_warm', X0 + CW / 2, Y0 + CH / 2, CW * 0.48, CH * 0.5, '#d08a3a');
  p.ell('cloth_warm', X0 + CW / 2, Y0 + CH / 2, CW * 0.36, CH * 0.38, '#e8a850', { pattern: 'checker', c2: '#d08a3a' });
  p.ell('cloth_hot', X0 + CW / 2, Y0 + CH / 2, CW * 0.28, CH * 0.3, '#f7c870');
  p.ell('cloth_core', X0 + CW / 2, Y0 + CH / 2, CW * 0.16, CH * 0.18, '#ffe0a0');
}
tag(ops, 'cloth', [cloth], 1);

// audience silhouettes in front, nodding on the beat
for (let k = 0; k < 2; k++) {
  const cell = cellAt(9 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  const r = rng(4);
  for (let j = 0; j < 9; j++) {
    const x = 10 + j * 20 + r() * 6;
    if (x > 52 && x < 70) continue; // leave room for the vizard
    const nod = (j + k) % 3 === 0 ? 1 : 0;
    const big = j % 2 === 0;
    const hy = (big ? 92 : 96) + nod;
    p.ell('crowd_shoulders', x, 108, big ? 9 : 7, big ? 9 : 7, C.crowd);
    p.circ('crowd_head', x, hy, big ? 4 : 3, C.crowd);
    p.px('crowd_rim', x - 2, hy - (big ? 3 : 2), C.crowdRim);
    if (j % 3 === 1) p.poly('crowd_turban', [[x - 4, hy - 2], [x, hy - 6], [x + 4, hy - 2]], C.crowd);
  }
}
tag(ops, 'audience', [cellAt(9), cellAt(10)], 2);

// the vizard telling the tale beside the screen: gesturing (11-12), casting (13-14)
const poses = [
  [11, { arms: 'spread', lift: 0 }],
  [12, { arms: 'spread', lift: 1 }],
  [13, { arms: 'up', lift: 1, orb: 2 }],
  [14, { arms: 'up', lift: 2, orb: 3, tilt: 1 }],
];
for (const [ci, pose] of poses) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  wizard(new P(ops, cell), 36, 90, { view: 'front', staff: 'left', ...pose }, 2);
}
tag(ops, 'tell', [cellAt(11), cellAt(12)], 2);
tag(ops, 'cast', [cellAt(13), cellAt(14), cellAt(13)], 8);

// lantern glow (lighter): soft and flaring
for (const [ci, strong] of [[15, false], [16, true]]) {
  const cell = cellAt(ci);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  const c = strong ? '#3a2410' : '#1e1208';
  p.ell('cloth_spill', X0 + CW / 2, 84, CW * 0.7, 8, c, { pattern: strong ? 'checker' : 'sparse' });
  p.rect('frame_glow', X0 - 8, Y0 - 8, CW + 16, CH + 16, c, { pattern: 'sparse' });
  p.rect('cloth_cut', X0 - 5, Y0 - 5, CW + 10, CH + 10, null, { erase: true });
}
tag(ops, 'glow', [cellAt(15)], 1);
tag(ops, 'flare', [cellAt(16)], 1);

// pixies like fireflies over the courtyard
const pr = rng(17);
const seeds = Array.from({ length: 8 }, () => ({ x: 6 + pr() * 180, y: 26 + pr() * 46, ph: pr() * 8, c: ['#f5b553', '#7fe0c8', '#e07a9b'][Math.floor(pr() * 3)] }));
for (let k = 0; k < 7; k++) {
  const cell = cellAt(17 + k);
  ops.push({ command: 'clear', cell });
  const p = new P(ops, cell);
  for (const s of seeds) {
    if (s.x > X0 - 6 && s.x < X0 + CW + 6 && s.y < Y0 + CH + 6) continue;
    const a = ((k + s.ph) / 7) * Math.PI * 2;
    pixie(p, s.x + Math.cos(a) * 3, s.y + Math.sin(a * 2) * 2, s.c, Math.sin(a) > 0.7);
  }
}
tag(ops, 'pixies', Array.from({ length: 7 }, (_, k) => cellAt(17 + k)), 6);

emit(ops);
