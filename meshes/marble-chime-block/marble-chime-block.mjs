// Marble Chime Run rotatable resonant chime block: metallic/emissive bar + central brass mount hub.
// Source of truth: `node meshes/marble-chime-block/marble-chime-block.mjs`
//
// Conventions: metres, +Y up, centered at [0, 0, 0] so rotating around Z tilts `/` or `\` on peg slots.
// Node names for Model need=[]: `chime_bar`, `mount_hub`.
//
// Usage: node meshes/marble-chime-block/marble-chime-block.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  barLength: 0.78,
  barHeight: 0.14,
  barDepth: 0.22,
  hubRadius: 0.11,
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

export function marbleChimeBlockOps(p = PARAMS) {
  return [
    {
      op: 'add',
      part: {
        name: 'chime_bar',
        geometry: { type: 'box', size: [p.barLength, p.barHeight, p.barDepth] },
        color: '#d8e6f2',
        position: [0, 0, 0],
        material: {
          name: 'ChimeMetal',
          metalness: 0.88,
          roughness: 0.2,
          emissive: '#6ad8ff',
          emissiveStrength: 0.65,
        },
      },
    },
    {
      op: 'add',
      part: {
        name: 'mount_hub',
        geometry: { type: 'cylinder', size: [p.hubRadius * 2, p.barDepth + 0.06, p.hubRadius * 2], segments: p.segments },
        color: '#c9a148',
        position: [0, 0, 0],
        rotationEuler: [90, 0, 0],
        material: { name: 'MountBrass', metalness: 0.85, roughness: 0.28 },
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'marble-chime-block');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(marbleChimeBlockOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'marble-chime-block',
      operations: 'ops.json',
      output: '../../live/public/models/marble-chime-block',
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
