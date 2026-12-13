// Jetpack Courier Planet: Blender-refined banded gas giant with vertex-color bands, tilted ring disc, and orbital backdrop markers.
// Usage: node meshes/jetpack-courier-planet/jetpack-courier-planet.mjs [--write-only]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export function planetOps() {
  return [
    // Banded gas giant sphere with vertex-color stripes
    {
      op: 'add',
      part: {
        name: 'planet',
        geometry: { type: 'sphere', size: [4.0, 3.7, 4.0], segments: 28 },
        color: '#d98a4e',
        position: [0, 0, 0],
        pattern: { type: 'stripes', color: '#7d4428', size: 0.42, axis: 'y' },
        material: { name: 'GasGiant', metalness: 0.05, roughness: 0.78 },
      },
    },
    // Tilted planetary ring disc (hollow lathe)
    {
      op: 'add',
      part: {
        name: 'planet_ring',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [2.45, -0.02],
            [3.85, -0.02],
            [3.85, 0.02],
            [2.45, 0.02],
            [2.45, -0.02],
          ],
          segments: 48,
        },
        color: '#e6c89c',
        position: [0, 0, 0],
        rotationEuler: [22, 0, -14],
        material: { name: 'PlanetRing', metalness: 0.1, roughness: 0.55, opacity: 0.72, doubleSided: true },
      },
    },
    // Orbital backdrop markers (small moonlets / beacons)
    {
      op: 'add',
      part: {
        name: 'orbital_marker_0',
        geometry: { type: 'sphere', size: [0.42, 0.42, 0.42], segments: 14 },
        color: '#9fb4c7',
        position: [-3.4, 1.3, 0.6],
        material: { name: 'Moonlet', metalness: 0.15, roughness: 0.85 },
      },
    },
    {
      op: 'add',
      part: {
        name: 'orbital_marker_1',
        geometry: { type: 'sphere', size: [0.26, 0.26, 0.26], segments: 14 },
        color: '#ffd280',
        position: [3.2, -1.1, -0.8],
        material: { name: 'OrbitalBeacon', metalness: 0.2, roughness: 0.3, emissive: '#ffaa40', emissiveStrength: 3.5 },
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'jetpack-courier-planet');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(planetOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'jetpack-courier-planet',
      operations: 'ops.json',
      output: '../../live/public/models/jetpack-courier-planet',
      refine: { subdivide: 1, only: ['planet'] },
      verify: { allowDetached: ['planet', 'planet_ring', 'orbital_marker_0', 'orbital_marker_1'] },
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
