// Lighthouse Keeper bay environment: stormy sea, rocky islets, 4 channel marker buoys, and searchlight beam cone.
// Source of truth: `node meshes/lighthouse-bay/lighthouse-bay.mjs` writes ops.json & build.json and runs agent-meshes build
// with Blender refine on `sea` and `rocks` for organic wave and islet silhouettes.
//
// Conventions: metres, +Y up, sea surface at y = 0.
// Node names for Model need=[]: `sea`, `rocks`, `marker_0`, `marker_1`, `marker_2`, `marker_3`, `beam_cone`.
// `beam_cone` has its pivot at [0, 0, 0] and extends along +Z so it can attach to `lighthouse`'s `socket_beam`.
//
// Usage: node meshes/lighthouse-bay/lighthouse-bay.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  seaRadius: 24.0,
  seaDepth: 0.6,
  laneSpacing: 3.2,
  markerZ: 9.0,
  beamLength: 16.0,
  beamRadius: 2.2,
  segments: 24,
};

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--param') {
    const [k, v] = args[i + 1].split('=');
    if (!(k in PARAMS)) throw new Error(`unknown param ${k}`);
    PARAMS[k] = Number(v);
    i++;
  }
}

const mat = (name, extra = {}) => ({ material: { name, metalness: 0, roughness: 0.75, ...extra } });

export function lighthouseBayOps(p = PARAMS) {
  const ops = [];

  // Stormy sea disc with subtle concentric wave ripples (refined in Blender with subtle noise displacement).
  const R = p.seaRadius;
  const seaProfile = [
    [0, -p.seaDepth],
    [R, -p.seaDepth],
    [R, -0.02],
    [R * 0.78, 0.04],
    [R * 0.56, -0.03],
    [R * 0.34, 0.03],
    [R * 0.16, -0.02],
    [0, 0.0],
  ];
  ops.push({
    op: 'add',
    part: {
      name: 'sea',
      geometry: { type: 'lathe', profileUnits: 'metres', profile: seaProfile, segments: p.segments },
      color: '#102438',
      position: [0, 0, 0],
      ...mat('StormySea', { metalness: 0.15, roughness: 0.38 }),
    },
  });

  // Rocky bay islets flanking the channel.
  ops.push({ op: 'add', part: { name: 'rocks', geometry: { type: 'group' }, position: [0, 0, 0] } });
  const islets = [
    { id: 'rock_w1', pos: [-9.5, 0, 5.5], r: 2.4, h: 1.8 },
    { id: 'rock_w2', pos: [-11.0, 0, 12.0], r: 3.1, h: 2.5 },
    { id: 'rock_e1', pos: [9.2, 0, 6.0], r: 2.2, h: 1.6 },
    { id: 'rock_e2', pos: [10.8, 0, 12.5], r: 3.0, h: 2.4 },
    { id: 'rock_far', pos: [0.0, 0, 19.5], r: 4.0, h: 1.4 },
  ];
  for (const r of islets) {
    const prof = [
      [0, -0.4],
      [r.r, -0.4],
      [r.r * 0.92, r.h * 0.35],
      [r.r * 0.58, r.h * 0.78],
      [r.r * 0.22, r.h],
      [0, r.h * 0.96],
    ];
    ops.push({
      op: 'add',
      part: {
        name: r.id,
        parent: 'rocks',
        geometry: { type: 'lathe', profileUnits: 'metres', profile: prof, segments: 12 },
        color: '#3c3e42',
        position: r.pos,
        ...mat('BayRock', { roughness: 0.92 }),
      },
    });
  }

  // 4 channel lane marker buoys (marker_0..marker_3) with emissive beacon tops.
  const buoyColors = ['#3ad1ff', '#5cffb0', '#ffd15c', '#ff6e6e'];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * p.laneSpacing;
    const name = `marker_${i}`;
    ops.push({
      op: 'add',
      part: { name, geometry: { type: 'group' }, position: [x, 0, p.markerZ] },
    });
    ops.push({
      op: 'add',
      part: {
        name: `${name}_float`,
        parent: name,
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [[0, -0.25], [0.42, -0.25], [0.48, 0.05], [0.34, 0.35], [0.18, 0.42], [0, 0.42]],
          segments: 16,
          corners: [1, 2, 4],
        },
        color: i % 2 === 0 ? '#c83e32' : '#e6dfd0',
        position: [0, 0, 0],
        ...mat(i % 2 === 0 ? 'BuoyRed' : 'BuoyWhite', { roughness: 0.55 }),
      },
    });
    ops.push({
      op: 'add',
      part: {
        name: `${name}_mast`,
        parent: name,
        geometry: { type: 'cylinder', size: [0.1, 0.65, 0.1], segments: 12 },
        color: '#2c3136',
        position: [0, 0.72, 0],
        ...mat('BuoyIron', { metalness: 0.7, roughness: 0.45 }),
      },
    });
    ops.push({
      op: 'add',
      part: {
        name: `${name}_lamp`,
        parent: name,
        geometry: { type: 'sphere', size: [0.24, 0.24, 0.24], segments: 16 },
        color: buoyColors[i],
        position: [0, 1.12, 0],
        material: { name: `MarkerLamp${i}`, metalness: 0, roughness: 0.2, emissive: buoyColors[i], emissiveStrength: 4.5 },
      },
    });
  }

  // Translucent lighthouse searchlight cone: pivot at [0, 0, 0], pointing along +Z.
  // Cone primitive has apex at +Y/2 and base at -Y/2; rotating -90 deg on X puts apex at -Z/2 and base at +Z/2.
  ops.push({
    op: 'add',
    part: { name: 'beam_cone', geometry: { type: 'group' }, position: [0, 0, 0] },
  });
  ops.push({
    op: 'add',
    part: {
      name: 'beam_cone_mesh',
      parent: 'beam_cone',
      geometry: { type: 'cone', size: [p.beamRadius * 2, p.beamLength, p.beamRadius * 2], segments: p.segments },
      color: '#ffe999',
      position: [0, 0, p.beamLength / 2],
      rotationEuler: [-90, 0, 0],
      material: {
        name: 'BeamGlass',
        metalness: 0,
        roughness: 0.1,
        opacity: 0.2,
        emissive: '#ffdf7a',
        emissiveStrength: 2.2,
        doubleSided: true,
      },
    },
  });

  return ops;
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'lighthouse-bay');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(lighthouseBayOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'lighthouse-bay',
      operations: 'ops.json',
      output: '../../live/public/models/lighthouse-bay',
      refine: {
        subdivide: 1,
        noise: 0.08,
        noiseScale: 1.4,
        only: ['sea', 'rock_w1', 'rock_w2', 'rock_e1', 'rock_e2', 'rock_far'],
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
