// The lighthouse: a static agent-meshes prop built from operations (no Blender, no workspace).
// This file is the source of truth. `node meshes/lighthouse/lighthouse.mjs` writes ops.json and build.json beside it
// and runs the agent-meshes build, which writes live/public/models/lighthouse/ (model.glb, verification.json and the
// build marker; the whole folder is committed, because CI has no agent-meshes runtime to rebuild it).
//
// Conventions for the games (m2 Lighthouse Keeper builds on them): metres, +Y up, the tower stands on the origin.
// Node names a game looks up: `lamp` (emissive lamp), `lantern-glass`, `tower`, and the empty `socket_beam` at the
// lamp's centre, the pivot a beam attaches to. The root node is `lighthouse`.
//
// Usage: node meshes/lighthouse/lighthouse.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

// Every dimension in one table, so a variant (or a determinism mutation) changes one number.
export const PARAMS = {
  towerHeight: 4.2, // m, top of the masonry
  baseRadius: 0.95,
  topRadius: 0.62,
  stripe: 0.7, // m, height of one red or white band
  lanternHeight: 0.9,
  segments: 32,
};
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--param') {
    const [k, v] = args[i + 1].split('=');
    if (!(k in PARAMS)) throw new Error(`unknown param ${k}`);
    PARAMS[k] = Number(v);
    i++;
  }
}

const mat = (name, extra = {}) => ({ material: { name, metalness: 0, roughness: 0.7, ...extra } });
const lathe = (name, profile, color, finish, extra = {}) => ({
  op: 'add',
  part: { name, geometry: { type: 'lathe', profileUnits: 'metres', profile, segments: PARAMS.segments, ...extra.geometry }, color, position: extra.position ?? [0, 0, 0], ...finish, ...(extra.pattern ? { pattern: extra.pattern } : {}) },
});

/** The tower's bands from the ground up: each a frustum of the same taper, alternately white and red. */
function towerBands(p) {
  const H = p.towerHeight;
  const radiusAt = (y) => p.baseRadius + (p.topRadius - p.baseRadius) * (y / H);
  const ops = [];
  const n = Math.max(1, Math.round(H / p.stripe));
  for (let i = 0; i < n; i++) {
    const y0 = (H * i) / n, y1 = (H * (i + 1)) / n;
    const red = i % 2 === 1;
    const profile = [[0, y0], [radiusAt(y0), y0], [radiusAt(y1), y1], [0, y1]];
    ops.push({
      op: 'add',
      part: {
        name: `tower-band-${i}`, parent: 'tower',
        geometry: { type: 'lathe', profileUnits: 'metres', profile, segments: p.segments, corners: [1, 2] },
        color: red ? '#b8322a' : '#f2efe6', ...mat(red ? 'TowerRed' : 'TowerWhite', { roughness: 0.6 }),
      },
    });
  }
  return ops;
}

export function lighthouseOps(p = PARAMS) {
  const H = p.towerHeight;
  const deck = H + 0.12;
  const lanternTop = deck + p.lanternHeight;
  return [
    // A rough rock the tower stands on, wider than the tower, its top flush with y = 0.
    lathe('rock', [[0, -0.9], [1.9, -0.9], [2.05, -0.55], [1.7, -0.2], [1.2, 0], [0, 0]], '#4a4640', mat('Rock', { roughness: 0.95 }), { geometry: { corners: [1, 2, 3] } }),
    // The tapered tower: a group of stacked bands, alternately white and red (separate parts, so the bands stay
    // crisp; a baked stripes pattern blurs across the few vertex rings of a long tapered face).
    { op: 'add', part: { name: 'tower', geometry: { type: 'group' }, position: [0, 0, 0] } },
    ...towerBands(p),
    // A dark door at the foot, facing +Z.
    { op: 'add', part: { name: 'door', geometry: { type: 'box', size: [0.42, 0.78, 0.12] }, color: '#2b2622', position: [0, 0.39, p.baseRadius * 0.94], ...mat('Door', { roughness: 0.8 }) } },
    // The gallery: a deck slab and a thin railing ring around the lantern room.
    { op: 'add', part: { name: 'gallery', geometry: { type: 'cylinder', size: [p.topRadius * 2 + 0.5, 0.14, p.topRadius * 2 + 0.5], segments: p.segments }, color: '#2f3336', position: [0, H + 0.05, 0], ...mat('Iron', { metalness: 0.7, roughness: 0.45 }) } },
    // A hollow ring: down the inner wall, across, up the outer wall and back across the top.
    lathe('railing', [[p.topRadius + 0.2, deck + 0.42], [p.topRadius + 0.2, deck], [p.topRadius + 0.25, deck], [p.topRadius + 0.25, deck + 0.42], [p.topRadius + 0.2, deck + 0.42]], '#2f3336', mat('Iron', { metalness: 0.7, roughness: 0.45 }), { geometry: { corners: [1, 2, 3] } }),
    // The lantern room: a glass drum, the lamp inside it, a red cap and a finial.
    { op: 'add', part: { name: 'lantern-glass', geometry: { type: 'cylinder', size: [p.topRadius * 1.5, p.lanternHeight, p.topRadius * 1.5], segments: p.segments }, color: '#dff2ff', position: [0, deck + p.lanternHeight / 2, 0], material: { name: 'Glass', metalness: 0, roughness: 0.05, opacity: 0.22, ior: 1.5, doubleSided: true } } },
    { op: 'add', part: { name: 'lamp', geometry: { type: 'sphere', size: [0.42, 0.42, 0.42], segments: 24 }, color: '#fff4c8', position: [0, deck + p.lanternHeight / 2, 0], material: { name: 'Lamp', metalness: 0, roughness: 0.3, emissive: '#ffd36a', emissiveStrength: 6 } } },
    { op: 'add', part: { name: 'roof', geometry: { type: 'cone', size: [p.topRadius * 1.75, 0.62, p.topRadius * 1.75], segments: p.segments }, color: '#8e2620', position: [0, lanternTop + 0.31, 0], ...mat('RoofPaint', { metalness: 0.3, roughness: 0.5 }) } },
    { op: 'add', part: { name: 'finial', geometry: { type: 'sphere', size: [0.14, 0.14, 0.14], segments: 12 }, color: '#2f3336', position: [0, lanternTop + 0.66, 0], ...mat('Iron', { metalness: 0.7, roughness: 0.45 }) } },
    // The beam pivot: an empty node at the lamp's centre.
    { op: 'add', part: { name: 'socket_beam', geometry: { type: 'group' }, position: [0, deck + p.lanternHeight / 2, 0] } },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'lighthouse');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(lighthouseOps(), null, 2) + '\n');
writeFileSync(join(HERE, 'build.json'), JSON.stringify({ version: 1, name: 'lighthouse', operations: 'ops.json', output: '../../live/public/models/lighthouse' }, null, 2) + '\n');
if (!args.includes('--write-only')) {
  // The agent-meshes CLI that its mesh-setup skill links onto PATH (0.51.0 built the committed GLB). Its PATH entry is
  // an npm shim (agent-meshes.cmd on Windows, which needs a shell), so run the shim's JS entry with this node instead,
  // with an argument array and no shell. AGENT_MESHES_CLI overrides the lookup.
  const entry = ['agent-meshes', 'scripts', 'agent-meshes.mjs'];
  const cli = process.env.AGENT_MESHES_CLI ??
    (process.env.PATH ?? '').split(delimiter).filter(Boolean)
      .flatMap((d) => [join(d, 'node_modules', ...entry), join(d, '..', 'lib', 'node_modules', ...entry)])
      .find((f) => existsSync(f));
  if (!cli) throw new Error('agent-meshes CLI not found on PATH: run the agent-meshes mesh-setup skill, or set AGENT_MESHES_CLI');
  const out = execFileSync(process.execPath, [cli, 'build', join(HERE, 'build.json'), '--no-preview'], { encoding: 'utf8' });
  process.stdout.write(out);
  console.error(`built ${OUT}`);
}
