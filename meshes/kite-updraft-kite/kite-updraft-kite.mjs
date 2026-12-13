// Kite Updraft diamond paper kite: Blender-refined bowed sail with festive vertex-color pattern,
// crossed bamboo spars, bridle knot, and 5 articulated ribbon tail bows (tail_0..tail_4).
// Source of truth: `node meshes/kite-updraft-kite/kite-updraft-kite.mjs`
//
// Conventions: metres, +Y up, centered near [0, 0, 0], sail facing +Z.
// Node names for Model need=[]: `sail`, `spars`, `bridle`, `tail_0`, `tail_1`, `tail_2`, `tail_3`, `tail_4`.
//
// Usage: node meshes/kite-updraft-kite/kite-updraft-kite.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  sailWidth: 1.35,
  sailHeight: 1.75,
  tailSpacing: 0.42,
  segments: 12,
};

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--param') {
    const [k, v] = args[i + 1].split('=');
    if (!(k in PARAMS)) throw new Error(`unknown param ${k}`);
    PARAMS[k] = Number(v);
    i++;
  }
}

const mat = (name, extra = {}) => ({ material: { name, metalness: 0, roughness: 0.6, ...extra } });

export function kiteUpdraftKiteOps(p = PARAMS) {
  const W = p.sailWidth / 2;
  const H = p.sailHeight;
  const ops = [];

  // Diamond kite sail (extruded prism along Y then rotated into XY plane, Blender-refined for bowed paper feel).
  const diamondOutline = [
    [0, H * 0.56],
    [W, H * 0.14],
    [0, -H * 0.44],
    [-W, H * 0.14],
  ];
  ops.push({
    op: 'add',
    part: {
      name: 'sail',
      geometry: { type: 'prism', axis: 'y', outlineUnits: 'metres', outline: diamondOutline, size: [1, 0.04, 1], bevel: 0.01 },
      color: '#e8483c',
      position: [0, 0, 0],
      rotationEuler: [-90, 0, 0],
      pattern: { type: 'stripes', color: '#ffd24c', size: 0.25 },
      ...mat('KitePaper', { roughness: 0.72 }),
    },
  });

  // Crossed bamboo spars.
  ops.push({ op: 'add', part: { name: 'spars', geometry: { type: 'group' }, position: [0, 0, -0.03] } });
  ops.push({
    op: 'add',
    part: {
      name: 'spar_spine',
      parent: 'spars',
      geometry: { type: 'cylinder', size: [0.035, H * 0.98, 0.035], segments: 10 },
      color: '#c9a66b',
      position: [0, H * 0.06, 0],
      ...mat('Bamboo', { roughness: 0.65 }),
    },
  });
  ops.push({
    op: 'add',
    part: {
      name: 'spar_cross',
      parent: 'spars',
      geometry: { type: 'cylinder', size: [0.032, p.sailWidth * 0.96, 0.032], segments: 10 },
      color: '#c9a66b',
      position: [0, H * 0.14, 0],
      rotationEuler: [0, 0, 90],
      ...mat('Bamboo', { roughness: 0.65 }),
    },
  });

  // Bridle knot at the spar crossing.
  ops.push({
    op: 'add',
    part: {
      name: 'bridle',
      geometry: { type: 'sphere', size: [0.08, 0.08, 0.08], segments: p.segments },
      color: '#f5efe0',
      position: [0, H * 0.14, 0.02],
      ...mat('BridleCord', { roughness: 0.85 }),
    },
  });

  // 5 articulated ribbon tail bows (tail_0..tail_4) as separate named child nodes so the view can sway them.
  const bowColors = ['#ffd24c', '#4ad8ff', '#ff6e9c', '#5cffb0', '#ff9b4c'];
  for (let i = 0; i < 5; i++) {
    const tName = `tail_${i}`;
    const y = -H * 0.42 - (i + 1) * p.tailSpacing;
    ops.push({
      op: 'add',
      part: { name: tName, geometry: { type: 'group' }, position: [0, y, 0] },
    });
    // Cord segment connecting up toward the previous node.
    ops.push({
      op: 'add',
      part: {
        name: `${tName}_cord`,
        parent: tName,
        geometry: { type: 'cylinder', size: [0.016, p.tailSpacing, 0.016], segments: 8 },
        color: '#f0ead8',
        position: [0, p.tailSpacing / 2, 0],
        ...mat('BridleCord', { roughness: 0.85 }),
      },
    });
    // Ribbon bow left & right wings.
    ops.push({
      op: 'add',
      part: {
        name: `${tName}_bow_l`,
        parent: tName,
        geometry: { type: 'cone', size: [0.14, 0.22, 0.06], segments: 8 },
        color: bowColors[i],
        position: [-0.1, 0, 0],
        rotationEuler: [0, 0, -90],
        ...mat(`Ribbon${i}`, { roughness: 0.55 }),
      },
    });
    ops.push({
      op: 'add',
      part: {
        name: `${tName}_bow_r`,
        parent: tName,
        geometry: { type: 'cone', size: [0.14, 0.22, 0.06], segments: 8 },
        color: bowColors[i],
        position: [0.1, 0, 0],
        rotationEuler: [0, 0, 90],
        ...mat(`Ribbon${i}`, { roughness: 0.55 }),
      },
    });
  }

  return ops;
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'kite-updraft-kite');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(kiteUpdraftKiteOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'kite-updraft-kite',
      operations: 'ops.json',
      output: '../../live/public/models/kite-updraft-kite',
      refine: {
        subdivide: 1,
        only: ['sail'],
      },
    },
    null,
    2,
  ) + '\n',
);

if (!args.includes('--write-only')) {
  const entry = ['agent-meshes', 'scripts', 'agent-meshes.mjs'];
  const cli =
    process.env.AGENT_MESHES_CLI ??
    (process.env.PATH ?? '')
      .split(delimiter)
      .filter(Boolean)
      .flatMap((d) => [join(d, 'node_modules', ...entry), join(d, '..', 'lib', 'node_modules', ...entry)])
      .find((f) => existsSync(f));
  if (!cli) throw new Error('agent-meshes CLI not found on PATH: run mesh-setup or set AGENT_MESHES_CLI');
  const out = execFileSync(process.execPath, [cli, 'build', join(HERE, 'build.json'), '--no-preview'], { encoding: 'utf8' });
  process.stdout.write(out);
  console.error(`built ${OUT}`);
}
