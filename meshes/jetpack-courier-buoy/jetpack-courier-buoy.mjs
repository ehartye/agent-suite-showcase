// Jetpack Courier Buoy: orbital beacon buoy (buoy_hull, solar_wings, landing_pad, beacon_lamp emissive).
// Usage: node meshes/jetpack-courier-buoy/jetpack-courier-buoy.mjs [--write-only]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

const hullMat = { material: { name: 'BuoyHull', metalness: 0.65, roughness: 0.35 } };
const padMat = { material: { name: 'LandingPad', metalness: 0.35, roughness: 0.65 } };
const solarMat = { material: { name: 'SolarArray', metalness: 0.78, roughness: 0.18 } };
const lampMat = { material: { name: 'BeaconLamp', metalness: 0.1, roughness: 0.15, emissive: '#3cf2ff', emissiveStrength: 6.5 } };

export function buoyOps() {
  return [
    // Turned orbital buoy hull
    {
      op: 'add',
      part: {
        name: 'buoy_hull',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [0.0, -0.55],
            [0.14, -0.52],
            [0.36, -0.24],
            [0.48, -0.06],
            [0.52, 0.0],
            [0.0, 0.0],
          ],
          segments: 24,
        },
        color: '#d8e0e8',
        position: [0, 0, 0],
        ...hullMat,
      },
    },
    // Top landing pad disc
    {
      op: 'add',
      part: {
        name: 'landing_pad',
        geometry: { type: 'cylinder', size: [1.28, 0.10, 1.28], segments: 24 },
        color: '#2e3640',
        position: [0, 0.04, 0],
        ...padMat,
      },
    },
    // Solar wings group + left/right panels
    { op: 'add', part: { name: 'solar_wings', geometry: { type: 'group' }, position: [0, -0.18, 0] } },
    {
      op: 'add',
      part: {
        name: 'solar_wing_l',
        parent: 'solar_wings',
        geometry: { type: 'box', size: [0.85, 0.04, 0.36] },
        color: '#1b3d7a',
        position: [-0.78, 0, 0],
        ...solarMat,
      },
    },
    {
      op: 'add',
      part: {
        name: 'solar_wing_r',
        parent: 'solar_wings',
        geometry: { type: 'box', size: [0.85, 0.04, 0.36] },
        color: '#1b3d7a',
        position: [0.78, 0, 0],
        ...solarMat,
      },
    },
    // Emissive beacon lamp ring around pad rim
    {
      op: 'add',
      part: {
        name: 'beacon_lamp',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [0.62, 0.01],
            [0.68, 0.01],
            [0.68, 0.08],
            [0.62, 0.08],
            [0.62, 0.01],
          ],
          segments: 24,
        },
        color: '#7ef8ff',
        position: [0, 0, 0],
        ...lampMat,
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'jetpack-courier-buoy');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(buoyOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'jetpack-courier-buoy',
      operations: 'ops.json',
      output: '../../live/public/models/jetpack-courier-buoy',
      refine: { subdivide: 1, only: ['buoy_hull'] },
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
  if (!cli) throw new Error('agent-meshes CLI not found on PATH');
  const out = execFileSync(process.execPath, [cli, 'build', join(HERE, 'build.json'), '--no-preview'], { encoding: 'utf8' });
  process.stdout.write(out);
  console.error(`built ${OUT}`);
}
