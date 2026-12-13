// Starlane Pilot Ring: standard pulsing starlane gate ring + accented gold flare ring + corridor pylon marker.
// Usage: node meshes/starlane-pilot-ring/starlane-pilot-ring.mjs [--write-only]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

const frameMetal = { material: { name: 'GateAlloy', metalness: 0.78, roughness: 0.30 } };
const goldMetal = { material: { name: 'AccentGold', metalness: 0.88, roughness: 0.22 } };
const cyanGlow = { material: { name: 'RingGlow', metalness: 0, roughness: 0.15, emissive: '#38e8ff', emissiveStrength: 6.0 } };
const goldGlow = { material: { name: 'AccentGlow', metalness: 0, roughness: 0.15, emissive: '#ffbf38', emissiveStrength: 7.0 } };

// Ring lathe around Y, then rotated 90 deg around X so the gate opens along Z
function ringProfile(rIn, rOut, halfDepth) {
  return [
    [rIn, -halfDepth],
    [rOut, -halfDepth],
    [rOut, halfDepth],
    [rIn, halfDepth],
    [rIn, -halfDepth],
  ];
}

export function ringOps() {
  return [
    // Standard starlane gate ring (outer frame + inner emissive glow)
    {
      op: 'add',
      part: {
        name: 'ring_frame',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: ringProfile(1.65, 1.92, 0.14),
          segments: 32,
        },
        color: '#4e5b6e',
        position: [0, 0, 0],
        rotationEuler: [90, 0, 0],
        ...frameMetal,
      },
    },
    {
      op: 'add',
      part: {
        name: 'ring_glow',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: ringProfile(1.56, 1.66, 0.08),
          segments: 32,
        },
        color: '#8af4ff',
        position: [0, 0, 0],
        rotationEuler: [90, 0, 0],
        ...cyanGlow,
      },
    },

    // Accented double/gold flare ring (outer gold frame + 4 fins + gold glow)
    {
      op: 'add',
      part: {
        name: 'accent_frame',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: ringProfile(1.92, 2.16, 0.10),
          segments: 32,
        },
        color: '#d9a438',
        position: [0, 0, 0],
        rotationEuler: [90, 0, 0],
        ...goldMetal,
      },
    },
    {
      op: 'add',
      part: {
        name: 'accent_glow',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: ringProfile(2.15, 2.24, 0.05),
          segments: 32,
        },
        color: '#ffe07a',
        position: [0, 0, 0],
        rotationEuler: [90, 0, 0],
        ...goldGlow,
      },
    },
    { op: 'add', part: { name: 'accent_fins', geometry: { type: 'group' }, position: [0, 0, 0] } },
    {
      op: 'add',
      part: {
        name: 'accent_fin_top',
        parent: 'accent_fins',
        geometry: { type: 'box', size: [0.18, 0.52, 0.20] },
        color: '#d9a438',
        position: [0, 2.38, 0],
        ...goldMetal,
      },
    },
    {
      op: 'add',
      part: {
        name: 'accent_fin_bottom',
        parent: 'accent_fins',
        geometry: { type: 'box', size: [0.18, 0.52, 0.20] },
        color: '#d9a438',
        position: [0, -2.38, 0],
        ...goldMetal,
      },
    },
    {
      op: 'add',
      part: {
        name: 'accent_fin_left',
        parent: 'accent_fins',
        geometry: { type: 'box', size: [0.52, 0.18, 0.20] },
        color: '#d9a438',
        position: [-2.38, 0, 0],
        ...goldMetal,
      },
    },
    {
      op: 'add',
      part: {
        name: 'accent_fin_right',
        parent: 'accent_fins',
        geometry: { type: 'box', size: [0.52, 0.18, 0.20] },
        color: '#d9a438',
        position: [2.38, 0, 0],
        ...goldMetal,
      },
    },

    // Starlane corridor marker pylon (attached below ring)
    {
      op: 'add',
      part: {
        name: 'pylon',
        geometry: { type: 'cylinder', size: [0.24, 0.90, 0.24], segments: 12 },
        color: '#3c4654',
        position: [0, -2.95, 0],
        ...frameMetal,
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'starlane-pilot-ring');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(ringOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'starlane-pilot-ring',
      operations: 'ops.json',
      output: '../../live/public/models/starlane-pilot-ring',
      refine: { subdivide: 1, only: ['ring_frame', 'accent_frame'] },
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
