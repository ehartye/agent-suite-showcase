// Bell Foundry Rack: stone/iron foundry arch & hearth backdrop + 4 Blender-refined metallic bells, clappers, and emissive strike halos.
// Usage: node meshes/bell-foundry-rack/bell-foundry-rack.mjs [--write-only]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

const stone = { material: { name: 'FoundryStone', metalness: 0.05, roughness: 0.88 } };
const iron = { material: { name: 'WroughtIron', metalness: 0.8, roughness: 0.42 } };
const bellBronze = (i, color) => ({ material: { name: `BellBronze_${i}`, metalness: 0.88, roughness: 0.24 }, color });
const haloMat = (i, hex) => ({
  material: { name: `StrikeHalo_${i}`, metalness: 0, roughness: 0.2, emissive: hex, emissiveStrength: 4.5, opacity: 0.55, doubleSided: true },
  color: hex,
});

// Bell lathe profile (outer wall bottom-to-top, then closed crown) scaled by s
function bellProfile(s) {
  return [
    [0.0, 0.08 * s],
    [0.34 * s, 0.0],
    [0.36 * s, 0.04 * s],
    [0.29 * s, 0.14 * s],
    [0.24 * s, 0.34 * s],
    [0.21 * s, 0.52 * s],
    [0.14 * s, 0.62 * s],
    [0.08 * s, 0.68 * s],
    [0.0, 0.70 * s],
  ];
}

export function rackOps() {
  const ops = [
    // Stone plinth / hearth floor
    {
      op: 'add',
      part: {
        name: 'plinth',
        geometry: { type: 'box', size: [4.8, 0.32, 1.8] },
        color: '#3f3a36',
        position: [0, 0.16, 0],
        ...stone,
      },
    },
    // Foundry arch group
    { op: 'add', part: { name: 'arch', geometry: { type: 'group' }, position: [0, 0.32, 0] } },
    {
      op: 'add',
      part: {
        name: 'arch_pillar_l',
        parent: 'arch',
        geometry: { type: 'box', size: [0.42, 2.8, 0.48] },
        color: '#4a433d',
        position: [-2.05, 1.4, 0],
        ...stone,
      },
    },
    {
      op: 'add',
      part: {
        name: 'arch_pillar_r',
        parent: 'arch',
        geometry: { type: 'box', size: [0.42, 2.8, 0.48] },
        color: '#4a433d',
        position: [2.05, 1.4, 0],
        ...stone,
      },
    },
    {
      op: 'add',
      part: {
        name: 'arch_beam',
        parent: 'arch',
        geometry: { type: 'box', size: [4.6, 0.28, 0.40] },
        color: '#2c3035',
        position: [0, 2.84, 0],
        ...iron,
      },
    },
    {
      op: 'add',
      part: {
        name: 'arch_crown',
        parent: 'arch',
        geometry: { type: 'box', size: [4.9, 0.22, 0.54] },
        color: '#4a433d',
        position: [0, 3.06, 0],
        ...stone,
      },
    },
  ];

  // 4 graduated bells from left to right
  const bells = [
    { x: -1.35, scale: 1.15, color: '#c88c38', halo: '#ffb347' },
    { x: -0.45, scale: 1.00, color: '#d4a248', halo: '#ffda66' },
    { x: 0.45, scale: 0.88, color: '#c47b3b', halo: '#7ce8ff' },
    { x: 1.35, scale: 0.76, color: '#dbb05c', halo: '#b8ff7a' },
  ];

  bells.forEach((b, i) => {
    const beamY = 3.02;
    const bellTopY = beamY - 0.14;
    const bellBaseY = bellTopY - 0.70 * b.scale;

    // Iron hanger yoke connecting beam to bell crown
    ops.push({
      op: 'add',
      part: {
        name: `hanger_${i}`,
        geometry: { type: 'cylinder', size: [0.08, 0.22, 0.08], segments: 12 },
        color: '#2c3035',
        position: [b.x, beamY - 0.06, 0],
        ...iron,
      },
    });

    // Bell body
    ops.push({
      op: 'add',
      part: {
        name: `bell_${i}`,
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: bellProfile(b.scale),
          segments: 24,
        },
        position: [b.x, bellBaseY, 0],
        ...bellBronze(i, b.color),
      },
    });

    // Clapper hanging from bell crown inside bell (single lathe: ball + stem)
    ops.push({
      op: 'add',
      part: {
        name: `clapper_${i}`,
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [0.0, -0.04 * b.scale],
            [0.065 * b.scale, -0.02 * b.scale],
            [0.075 * b.scale, 0.03 * b.scale],
            [0.055 * b.scale, 0.08 * b.scale],
            [0.018 * b.scale, 0.11 * b.scale],
            [0.018 * b.scale, 0.70 * b.scale],
            [0.0, 0.71 * b.scale],
          ],
          segments: 14,
        },
        color: '#2c3035',
        position: [b.x, bellBaseY, 0],
        ...iron,
      },
    });

    // Emissive strike halo ring around the bell rim (touches bell rim)
    const rIn = 0.34 * b.scale;
    const rOut = 0.46 * b.scale;
    ops.push({
      op: 'add',
      part: {
        name: `halo_${i}`,
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [rIn, 0.0],
            [rOut, 0.0],
            [rOut, 0.04],
            [rIn, 0.04],
            [rIn, 0.0],
          ],
          segments: 24,
        },
        position: [b.x, bellBaseY + 0.01, 0],
        ...haloMat(i, b.halo),
      },
    });
  });

  return ops;
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'bell-foundry-rack');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(rackOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'bell-foundry-rack',
      operations: 'ops.json',
      output: '../../live/public/models/bell-foundry-rack',
      refine: { subdivide: 1, only: ['bell_0', 'bell_1', 'bell_2', 'bell_3'] },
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
