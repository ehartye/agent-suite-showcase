// Weather Engine's valley: three worlds (meadow, mesa, alpine), each one 320x72 cell. Every hill band is its own shape with a bevelled crest normal, so a lightning flash or the sun models the land.
import { P, cellAt, emit, newScene, tag } from '../../../scenes/lib.mjs';

const W = 320, H = 72;
const ops = newScene('valley', W, H, 3);
const surf = (p, name, color, points, normal) =>
  p.ops.push({ command: 'draw', type: 'polygon', cell: p.cell, name: `${name}_${p.n++}`, color, points: points.map((q) => q.map(Math.round)), filled: true, surface: { normal } });
const dome = (d) => ({ mode: 'bevel', width: 4, depth: d });

const WORLDS = [
  {
    name: 'meadow',
    back: (x) => 26 + 7 * Math.sin(x / 37) + 4 * Math.sin(x / 13 + 1),
    mid: (x) => 42 + 6 * Math.sin(x / 29 + 2) + 2 * Math.sin(x / 9),
    front: (x) => 58 + 3 * Math.sin(x / 23 + 4),
    c: { back: '#34523f', backLit: '#4a6e50', mid: '#467a3c', midLit: '#6a9c48', front: '#2f5229', frontLit: '#41702f', speck: '#e8d36a', speck2: '#d97aa0', path: '#9c8456' },
  },
  {
    name: 'mesa',
    back: (x) => (Math.sin(x / 31) > 0.25 ? 18 : Math.sin(x / 31) > -0.4 ? 34 : 30) + 1.5 * Math.sin(x / 5),
    mid: (x) => (Math.sin(x / 23 + 2) > 0.5 ? 34 : 46) + 1.5 * Math.sin(x / 7 + 1),
    front: (x) => 60 + 2 * Math.sin(x / 19 + 4),
    c: { back: '#6e3326', backLit: '#8f4630', mid: '#a4553a', midLit: '#c67446', front: '#c88d55', frontLit: '#e0a868', speck: '#7a5a3a', speck2: '#5c7a3a', path: '#e8c08a' },
  },
  {
    name: 'alpine',
    back: (x) => 22 + 12 * Math.abs(Math.sin(x / 26 + 0.5)) * -1 + 14 + 3 * Math.sin(x / 7),
    mid: (x) => 42 + 7 * Math.sin(x / 31 + 1) + 2 * Math.sin(x / 11),
    front: (x) => 59 + 3 * Math.sin(x / 21 + 3),
    c: { back: '#7d8fb0', backLit: '#a9bad6', mid: '#d6e1f2', midLit: '#f4f8ff', front: '#b7c6de', frontLit: '#dce6f5', speck: '#5d6f8c', speck2: '#8496b4', path: '#9fb0cc' },
  },
];

function band(p, x0, name, f, color, lit, depth) {
  const pts = [];
  for (let x = 0; x <= W; x += 2) pts.push([x, f(x0 + x)]);
  surf(p, name, color, [...pts, [W, H], [0, H]], dome(depth));
  // A lit rim along the crest, one pixel deep.
  p.pline(`${name}_rim`, pts, lit);
}

WORLDS.forEach((w, wi) => {
  {
    const half = 0;
    const p = new P(ops, cellAt(wi));
    const x0 = 0;
    band(p, x0, 'back', w.back, w.c.back, w.c.backLit, 1.4);
    band(p, x0, 'mid', w.mid, w.c.mid, w.c.midLit, 1.8);
    band(p, x0, 'front', w.front, w.c.front, w.c.frontLit, 1.0);
    // Texture: flowers, pebbles or snow crust scattered on the mid band, seeded per cell.
    let s = 17 + wi * 7 + half * 3;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(r() * W);
      const y = Math.floor(w.mid(x0 + x) + 3 + r() * (w.front(x0 + x) - w.mid(x0 + x) - 3));
      p.px('speck', x, y, r() < 0.6 ? w.c.speck : w.c.speck2);
    }
    if (wi === 0) {
      // A path winding down to the front.
      for (let y = 0; y < 14; y++) p.rect('path', 70 + Math.round(Math.sin(y / 3) * 3), 58 + y, 3 + (y >> 2), 1, w.c.path);
    }
  }
});
for (let wi = 0; wi < 3; wi++) tag(ops, WORLDS[wi].name, [cellAt(wi)], 1);
emit(ops);
