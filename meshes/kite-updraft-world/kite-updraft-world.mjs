// Kite Updraft valley world: Blender-refined hills/ridge backdrop + 4 sky-lane wind-sock towers.
// Source of truth: `node meshes/kite-updraft-world/kite-updraft-world.mjs`
//
// Conventions: metres, +Y up, valley floor at y = 0.
// Node names for Model need=[]: `hills`, `tower_0`, `tower_1`, `tower_2`, `tower_3`.
//
// Usage: node meshes/kite-updraft-world/kite-updraft-world.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  laneSpacing: 3.4,
  towerHeight: 4.2,
  towerZ: -4.0,
  segments: 16,
};

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--param') {
    const [k, v] = args[i + 1].split('=');
    if (!(k in PARAMS)) throw new Error(`unknown param ${k}`);
    PARAMS[k] = Number(v);
    i++;
  }
}

const mat = (name, extra = {}) => ({ material: { name, metalness: 0, roughness: 0.85, ...extra } });

export function kiteUpdraftWorldOps(p = PARAMS) {
  const ops = [];

  // Valley hills & ridge backdrop (Blender-refined).
  ops.push({ op: 'add', part: { name: 'hills', geometry: { type: 'group' }, position: [0, 0, 0] } });
  const mounds = [
    { id: 'hill_meadow', pos: [0, 0, 0], r: 22.0, h: 0.4, color: '#4d7a42', matName: 'Meadow' },
    { id: 'hill_west', pos: [-11.5, 0, -10.5], r: 9.5, h: 4.8, color: '#3f6b3a', matName: 'RidgeGreen' },
    { id: 'hill_center', pos: [0.5, 0, -14.0], r: 12.0, h: 6.2, color: '#345c34', matName: 'RidgeDeep' },
    { id: 'hill_east', pos: [12.0, 0, -10.0], r: 9.0, h: 4.4, color: '#3f6b3a', matName: 'RidgeGreen' },
  ];
  for (const m of mounds) {
    ops.push({
      op: 'add',
      part: {
        name: m.id,
        parent: 'hills',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [0, -0.5],
            [m.r, -0.5],
            [m.r * 0.92, m.h * 0.25],
            [m.r * 0.55, m.h * 0.72],
            [m.r * 0.18, m.h],
            [0, m.h],
          ],
          segments: p.segments,
        },
        color: m.color,
        position: m.pos,
        ...mat(m.matName),
      },
    });
  }

  // 4 sky-lane wind-sock towers (tower_0..tower_3).
  const sockColors = ['#ff6b4a', '#ffd24c', '#4ad8ff', '#a875ff'];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * p.laneSpacing;
    const tName = `tower_${i}`;
    ops.push({
      op: 'add',
      part: { name: tName, geometry: { type: 'group' }, position: [x, 0, p.towerZ] },
    });
    ops.push({
      op: 'add',
      part: {
        name: `${tName}_base`,
        parent: tName,
        geometry: { type: 'cylinder', size: [0.75, 0.35, 0.75], segments: 12 },
        color: '#6b6760',
        position: [0, 0.175, 0],
        ...mat('TowerStone', { roughness: 0.9 }),
      },
    });
    ops.push({
      op: 'add',
      part: {
        name: `${tName}_pole`,
        parent: tName,
        geometry: { type: 'cylinder', size: [0.12, p.towerHeight, 0.12], segments: 12 },
        color: '#d8dde2',
        position: [0, p.towerHeight / 2 + 0.2, 0],
        ...mat('TowerSteel', { metalness: 0.75, roughness: 0.35 }),
      },
    });
    // Wind-sock cone pointing along +X.
    ops.push({
      op: 'add',
      part: {
        name: `${tName}_sock`,
        parent: tName,
        geometry: { type: 'cone', size: [0.42, 1.35, 0.42], segments: 12 },
        color: sockColors[i],
        position: [0.68, p.towerHeight + 0.05, 0],
        rotationEuler: [0, 0, -90],
        material: { name: `WindSock${i}`, metalness: 0, roughness: 0.55, emissive: sockColors[i], emissiveStrength: 0.6 },
      },
    });
  }

  return ops;
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'kite-updraft-world');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(kiteUpdraftWorldOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'kite-updraft-world',
      operations: 'ops.json',
      output: '../../live/public/models/kite-updraft-world',
      refine: {
        subdivide: 1,
        noise: 0.12,
        noiseScale: 2.2,
        only: ['hill_west', 'hill_center', 'hill_east'],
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
