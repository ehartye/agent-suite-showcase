// Lighthouse Keeper ocean vessel: Blender-refined curved hull, deckhouse cabin, mast, and warm emissive running lights.
// Source of truth: `node meshes/lighthouse-ship/lighthouse-ship.mjs`
//
// Conventions: metres, +Y up, waterline at y = 0, bow pointing along +Z.
// Node names for Model need=[]: `hull`, `cabin`, `mast`, `running_light`.
//
// Usage: node meshes/lighthouse-ship/lighthouse-ship.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  hullLength: 3.4,
  hullBeam: 1.25,
  hullHeight: 0.72,
  mastHeight: 2.3,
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

const mat = (name, extra = {}) => ({ material: { name, metalness: 0, roughness: 0.65, ...extra } });

export function lighthouseShipOps(p = PARAMS) {
  const L = p.hullLength;
  const B = p.hullBeam / 2;
  const H = p.hullHeight;
  // Boat-shaped horizontal prism outline in metres [x, z], bow at +L/2, stern at -L/2.
  const hullOutline = [
    [0, L * 0.52],
    [B * 0.72, L * 0.24],
    [B, -L * 0.08],
    [B * 0.86, -L * 0.46],
    [-B * 0.86, -L * 0.46],
    [-B, -L * 0.08],
    [-B * 0.72, L * 0.24],
  ];

  return [
    // Blender-refined hull.
    {
      op: 'add',
      part: {
        name: 'hull',
        geometry: { type: 'prism', axis: 'y', outlineUnits: 'metres', outline: hullOutline, size: [1, H, 1], bevel: 0.06 },
        color: '#2b3b4e',
        position: [0, -0.14, 0],
        ...mat('ShipHull', { metalness: 0.2, roughness: 0.5 }),
      },
    },
    // Deck plank inset.
    {
      op: 'add',
      part: {
        name: 'deck',
        parent: 'hull',
        geometry: {
          type: 'prism',
          axis: 'y',
          outlineUnits: 'metres',
          outline: hullOutline.map(([x, z]) => [x * 0.86, z * 0.88]),
          size: [1, 0.08, 1],
        },
        color: '#8f6a45',
        position: [0, H - 0.02, 0],
        ...mat('ShipDeck', { roughness: 0.8 }),
      },
    },
    // Deckhouse cabin.
    {
      op: 'add',
      part: {
        name: 'cabin',
        geometry: { type: 'box', size: [0.84, 0.62, 1.15] },
        color: '#e6dfd2',
        position: [0, H + 0.16, -0.32],
        ...mat('ShipCabin', { roughness: 0.55 }),
      },
    },
    {
      op: 'add',
      part: {
        name: 'cabin_roof',
        parent: 'cabin',
        geometry: { type: 'box', size: [0.94, 0.09, 1.25] },
        color: '#9b3028',
        position: [0, 0.35, 0],
        ...mat('CabinRoof', { roughness: 0.5 }),
      },
    },
    {
      op: 'add',
      part: {
        name: 'funnel',
        parent: 'cabin',
        geometry: { type: 'cylinder', size: [0.24, 0.45, 0.24], segments: p.segments },
        color: '#c94132',
        position: [0, 0.58, -0.22],
        ...mat('Funnel', { metalness: 0.3, roughness: 0.45 }),
      },
    },
    // Mast + yardarm.
    {
      op: 'add',
      part: {
        name: 'mast',
        geometry: { type: 'cylinder', size: [0.1, p.mastHeight, 0.1], segments: 12 },
        color: '#5a4330',
        position: [0, H - 0.1 + p.mastHeight / 2, 0.58],
        ...mat('ShipWood', { roughness: 0.75 }),
      },
    },
    {
      op: 'add',
      part: {
        name: 'yardarm',
        parent: 'mast',
        geometry: { type: 'cylinder', size: [0.06, 1.05, 0.06], segments: 10 },
        color: '#5a4330',
        position: [0, p.mastHeight * 0.22, 0],
        rotationEuler: [0, 0, 90],
        ...mat('ShipWood', { roughness: 0.75 }),
      },
    },
    // Warm emissive running lights group (mast head, port red, starboard green).
    {
      op: 'add',
      part: { name: 'running_light', geometry: { type: 'group' }, position: [0, 0, 0] },
    },
    {
      op: 'add',
      part: {
        name: 'light_mast',
        parent: 'running_light',
        geometry: { type: 'sphere', size: [0.18, 0.18, 0.18], segments: 12 },
        color: '#fff0b8',
        position: [0, H - 0.1 + p.mastHeight + 0.06, 0.58],
        material: { name: 'MastLight', metalness: 0, roughness: 0.2, emissive: '#ffd26a', emissiveStrength: 5.5 },
      },
    },
    {
      op: 'add',
      part: {
        name: 'light_port',
        parent: 'running_light',
        geometry: { type: 'sphere', size: [0.13, 0.13, 0.13], segments: 10 },
        color: '#ff5252',
        position: [-0.46, H + 0.36, 0.22],
        material: { name: 'PortLight', metalness: 0, roughness: 0.2, emissive: '#ff3b3b', emissiveStrength: 4.5 },
      },
    },
    {
      op: 'add',
      part: {
        name: 'light_starboard',
        parent: 'running_light',
        geometry: { type: 'sphere', size: [0.13, 0.13, 0.13], segments: 10 },
        color: '#4cff88',
        position: [0.46, H + 0.36, 0.22],
        material: { name: 'StarboardLight', metalness: 0, roughness: 0.2, emissive: '#35ff7a', emissiveStrength: 4.5 },
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'lighthouse-ship');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(lighthouseShipOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'lighthouse-ship',
      operations: 'ops.json',
      output: '../../live/public/models/lighthouse-ship',
      refine: {
        subdivide: 1,
        only: ['hull'],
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
