// Marble Chime Run glass/steel marble: inner metallic/emissive core + Blender-refined translucent glass shell.
// Source of truth: `node meshes/marble-chime-ball/marble-chime-ball.mjs`
//
// Conventions: metres, +Y up, centered at [0, 0, 0].
// Node names for Model need=[]: `marble_core`, `marble_shell`.
//
// Usage: node meshes/marble-chime-ball/marble-chime-ball.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  diameter: 0.34,
  coreRatio: 0.56,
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

export function marbleChimeBallOps(p = PARAMS) {
  const d = p.diameter;
  const c = d * p.coreRatio;
  return [
    {
      op: 'add',
      part: {
        name: 'marble_core',
        geometry: { type: 'sphere', size: [c, c, c], segments: p.segments },
        color: '#5ecbff',
        position: [0, 0, 0],
        material: {
          name: 'MarbleCore',
          metalness: 0.75,
          roughness: 0.18,
          emissive: '#38b6ff',
          emissiveStrength: 1.8,
        },
      },
    },
    {
      op: 'add',
      part: {
        name: 'marble_shell',
        geometry: { type: 'sphere', size: [d, d, d], segments: p.segments },
        color: '#e8f7ff',
        position: [0, 0, 0],
        material: {
          name: 'MarbleGlass',
          metalness: 0.05,
          roughness: 0.04,
          opacity: 0.3,
          ior: 1.5,
          doubleSided: true,
        },
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'marble-chime-ball');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(marbleChimeBallOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'marble-chime-ball',
      operations: 'ops.json',
      output: '../../live/public/models/marble-chime-ball',
      refine: {
        subdivide: 1,
        only: ['marble_core', 'marble_shell'],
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
