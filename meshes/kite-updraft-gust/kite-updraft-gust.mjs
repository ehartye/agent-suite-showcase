// Kite Updraft pulsing wind gust ring: Blender-refined translucent outer ring + emissive inner spiral core.
// Source of truth: `node meshes/kite-updraft-gust/kite-updraft-gust.mjs`
//
// Conventions: metres, +Y up, centered at [0, 0, 0], ready to clone per incoming beat gust.
// Node names for Model need=[]: `gust_outer`, `gust_inner`.
//
// Usage: node meshes/kite-updraft-gust/kite-updraft-gust.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  outerRadius: 1.1,
  innerRadius: 0.68,
  ringHeight: 0.34,
  segments: 20,
};

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--param') {
    const [k, v] = args[i + 1].split('=');
    if (!(k in PARAMS)) throw new Error(`unknown param ${k}`);
    PARAMS[k] = Number(v);
    i++;
  }
}

function torusProfile(majorR, minorR, steps = 10) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2 - Math.PI / 2;
    pts.push([majorR + Math.cos(a) * minorR, Math.sin(a) * minorR]);
  }
  return pts;
}

export function kiteUpdraftGustOps(p = PARAMS) {
  return [
    {
      op: 'add',
      part: {
        name: 'gust_outer',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: torusProfile(p.outerRadius, p.ringHeight * 0.42, 10),
          segments: p.segments,
        },
        color: '#c8f4ff',
        position: [0, 0, 0],
        material: {
          name: 'GustOuter',
          metalness: 0,
          roughness: 0.15,
          opacity: 0.32,
          emissive: '#7be8ff',
          emissiveStrength: 1.4,
          doubleSided: true,
        },
      },
    },
    {
      op: 'add',
      part: {
        name: 'gust_inner',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: torusProfile(p.innerRadius, p.ringHeight * 0.24, 10),
          segments: p.segments,
        },
        color: '#ffffff',
        position: [0, 0, 0],
        material: {
          name: 'GustInner',
          metalness: 0,
          roughness: 0.1,
          emissive: '#9ef2ff',
          emissiveStrength: 4.5,
        },
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'kite-updraft-gust');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(kiteUpdraftGustOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'kite-updraft-gust',
      operations: 'ops.json',
      output: '../../live/public/models/kite-updraft-gust',
      refine: {
        subdivide: 1,
        only: ['gust_outer', 'gust_inner'],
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
