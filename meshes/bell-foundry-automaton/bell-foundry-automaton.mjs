// Bell Foundry Automaton: rigged, animated brass & iron clockwork bell-ringer.
// Usage: node meshes/bell-foundry-automaton/bell-foundry-automaton.mjs [--write-only]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

// Quaternion helper from axis-angle (degrees)
function qAxis(ax, ay, az, deg) {
  const rad = (deg * Math.PI) / 180;
  const s = Math.sin(rad / 2);
  const c = Math.cos(rad / 2);
  const len = Math.hypot(ax, ay, az) || 1;
  return [+(ax / len * s).toFixed(6), +(ay / len * s).toFixed(6), +(az / len * s).toFixed(6), +c.toFixed(6)];
}
const Q0 = [0, 0, 0, 1];

const brass = { material: { name: 'Brass', metalness: 0.85, roughness: 0.28 } };
const darkIron = { material: { name: 'DarkIron', metalness: 0.78, roughness: 0.45 } };
const copper = { material: { name: 'Copper', metalness: 0.82, roughness: 0.34 } };
const wood = { material: { name: 'MalletWood', metalness: 0.05, roughness: 0.72 } };
const glowHeart = { material: { name: 'ClockworkGlow', metalness: 0.1, roughness: 0.2, emissive: '#ff9d2e', emissiveStrength: 5.0 } };
const glowEye = { material: { name: 'EyeGlow', metalness: 0.1, roughness: 0.15, emissive: '#5ce6ff', emissiveStrength: 6.0 } };

export function automatonOps() {
  return [
    // --- SKELETON (root-first, positions relative to parent bone) ---
    { op: 'bone.add', bone: { name: 'root', position: [0, 0, 0] } },
    { op: 'bone.add', bone: { name: 'pelvis', parent: 'root', position: [0, 0.72, 0] } },
    { op: 'bone.add', bone: { name: 'torso', parent: 'pelvis', position: [0, 0.24, 0] } },
    { op: 'bone.add', bone: { name: 'head', parent: 'torso', position: [0, 0.54, 0] } },
    { op: 'bone.add', bone: { name: 'upper_arm_l', parent: 'torso', position: [-0.36, 0.40, 0] } },
    { op: 'bone.add', bone: { name: 'forearm_l', parent: 'upper_arm_l', position: [0, -0.34, 0] } },
    { op: 'bone.add', bone: { name: 'upper_arm_r', parent: 'torso', position: [0.36, 0.40, 0] } },
    { op: 'bone.add', bone: { name: 'forearm_r', parent: 'upper_arm_r', position: [0, -0.34, 0] } },

    // --- BASE / PEDESTAL LEGS (bound to root / pelvis) ---
    {
      op: 'add',
      part: {
        name: 'pedestal_base',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [[0, 0], [0.34, 0], [0.32, 0.08], [0.22, 0.16], [0.16, 0.56], [0.20, 0.68], [0, 0.68]],
          segments: 24,
          corners: [1, 2],
        },
        color: '#34383d',
        position: [0, 0, 0],
        ...darkIron,
      },
    },
    { op: 'bind', name: 'pedestal_base', binding: { type: 'rigid', bone: 'root' } },

    {
      op: 'add',
      part: {
        name: 'pelvis_drum',
        anchor: 'pelvis',
        geometry: { type: 'cylinder', size: [0.42, 0.22, 0.36], segments: 20 },
        color: '#b8863b',
        position: [0, 0.06, 0],
        ...brass,
      },
    },
    { op: 'bind', name: 'pelvis_drum', binding: { type: 'rigid', bone: 'pelvis' } },

    // --- TORSO & CLOCKWORK HEART ---
    {
      op: 'add',
      part: {
        name: 'torso_shell',
        anchor: 'torso',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [[0, 0], [0.20, 0], [0.28, 0.18], [0.30, 0.38], [0.24, 0.50], [0, 0.52]],
          segments: 24,
        },
        color: '#c99744',
        position: [0, 0, 0],
        ...brass,
      },
    },
    { op: 'bind', name: 'torso_shell', binding: { type: 'rigid', bone: 'torso' } },

    {
      op: 'add',
      part: {
        name: 'chest_gear',
        anchor: 'torso',
        geometry: { type: 'cylinder', size: [0.24, 0.06, 0.24], segments: 16 },
        color: '#b8683a',
        position: [0, 0.28, 0.26],
        rotationEuler: [90, 0, 0],
        ...copper,
      },
    },
    { op: 'bind', name: 'chest_gear', binding: { type: 'rigid', bone: 'torso' } },

    {
      op: 'add',
      part: {
        name: 'clockwork_heart',
        anchor: 'torso',
        geometry: { type: 'sphere', size: [0.14, 0.14, 0.12], segments: 16 },
        color: '#ffd080',
        position: [0, 0.28, 0.29],
        ...glowHeart,
      },
    },
    { op: 'bind', name: 'clockwork_heart', binding: { type: 'rigid', bone: 'torso' } },

    {
      op: 'add',
      part: {
        name: 'shoulder_pauldron_l',
        anchor: 'torso',
        geometry: { type: 'sphere', size: [0.20, 0.18, 0.20], segments: 16 },
        color: '#3a3f46',
        position: [-0.34, 0.42, 0],
        ...darkIron,
      },
    },
    { op: 'bind', name: 'shoulder_pauldron_l', binding: { type: 'rigid', bone: 'torso' } },

    {
      op: 'add',
      part: {
        name: 'shoulder_pauldron_r',
        anchor: 'torso',
        geometry: { type: 'sphere', size: [0.20, 0.18, 0.20], segments: 16 },
        color: '#3a3f46',
        position: [0.34, 0.42, 0],
        ...darkIron,
      },
    },
    { op: 'bind', name: 'shoulder_pauldron_r', binding: { type: 'rigid', bone: 'torso' } },

    // --- HEAD & EYES ---
    {
      op: 'add',
      part: {
        name: 'head_dome',
        anchor: 'head',
        geometry: { type: 'sphere', size: [0.28, 0.30, 0.28], segments: 20 },
        color: '#cfa04e',
        position: [0, 0.16, 0],
        ...brass,
      },
    },
    { op: 'bind', name: 'head_dome', binding: { type: 'rigid', bone: 'head' } },

    {
      op: 'add',
      part: {
        name: 'head_crest',
        anchor: 'head',
        geometry: { type: 'box', size: [0.05, 0.14, 0.24] },
        color: '#b8683a',
        position: [0, 0.33, -0.01],
        ...copper,
      },
    },
    { op: 'bind', name: 'head_crest', binding: { type: 'rigid', bone: 'head' } },

    {
      op: 'add',
      part: {
        name: 'eye_l',
        anchor: 'head',
        geometry: { type: 'sphere', size: [0.06, 0.06, 0.05], segments: 12 },
        color: '#b8f6ff',
        position: [-0.07, 0.18, 0.12],
        ...glowEye,
      },
    },
    { op: 'bind', name: 'eye_l', binding: { type: 'rigid', bone: 'head' } },

    {
      op: 'add',
      part: {
        name: 'eye_r',
        anchor: 'head',
        geometry: { type: 'sphere', size: [0.06, 0.06, 0.05], segments: 12 },
        color: '#b8f6ff',
        position: [0.07, 0.18, 0.12],
        ...glowEye,
      },
    },
    { op: 'bind', name: 'eye_r', binding: { type: 'rigid', bone: 'head' } },

    // --- LEFT ARM & MALLET ---
    {
      op: 'add',
      part: {
        name: 'arm_upper_l',
        anchor: 'upper_arm_l',
        geometry: { type: 'capsule', size: [0.11, 0.34, 0.11], segments: 16 },
        color: '#c99744',
        position: [0, -0.17, 0],
        ...brass,
      },
    },
    { op: 'bind', name: 'arm_upper_l', binding: { type: 'rigid', bone: 'upper_arm_l' } },

    {
      op: 'add',
      part: {
        name: 'arm_lower_l',
        anchor: 'forearm_l',
        geometry: { type: 'capsule', size: [0.095, 0.30, 0.095], segments: 16 },
        color: '#3a3f46',
        position: [0, -0.14, 0.04],
        rotationEuler: [-15, 0, 0],
        ...darkIron,
      },
    },
    { op: 'bind', name: 'arm_lower_l', binding: { type: 'rigid', bone: 'forearm_l' } },

    {
      op: 'add',
      part: {
        name: 'mallet_shaft_l',
        anchor: 'forearm_l',
        geometry: { type: 'cylinder', size: [0.03, 0.42, 0.03], segments: 12 },
        color: '#5a3922',
        position: [0, -0.28, 0.24],
        rotationEuler: [78, 0, 0],
        ...wood,
      },
    },
    { op: 'bind', name: 'mallet_shaft_l', binding: { type: 'rigid', bone: 'forearm_l' } },

    {
      op: 'add',
      part: {
        name: 'mallet_head_l',
        anchor: 'forearm_l',
        geometry: { type: 'cylinder', size: [0.11, 0.16, 0.11], segments: 16 },
        color: '#d4a34a',
        position: [0, -0.32, 0.44],
        rotationEuler: [0, 0, 90],
        ...brass,
      },
    },
    { op: 'bind', name: 'mallet_head_l', binding: { type: 'rigid', bone: 'forearm_l' } },

    // --- RIGHT ARM & MALLET ---
    {
      op: 'add',
      part: {
        name: 'arm_upper_r',
        anchor: 'upper_arm_r',
        geometry: { type: 'capsule', size: [0.11, 0.34, 0.11], segments: 16 },
        color: '#c99744',
        position: [0, -0.17, 0],
        ...brass,
      },
    },
    { op: 'bind', name: 'arm_upper_r', binding: { type: 'rigid', bone: 'upper_arm_r' } },

    {
      op: 'add',
      part: {
        name: 'arm_lower_r',
        anchor: 'forearm_r',
        geometry: { type: 'capsule', size: [0.095, 0.30, 0.095], segments: 16 },
        color: '#3a3f46',
        position: [0, -0.14, 0.04],
        rotationEuler: [-15, 0, 0],
        ...darkIron,
      },
    },
    { op: 'bind', name: 'arm_lower_r', binding: { type: 'rigid', bone: 'forearm_r' } },

    {
      op: 'add',
      part: {
        name: 'mallet_shaft_r',
        anchor: 'forearm_r',
        geometry: { type: 'cylinder', size: [0.03, 0.42, 0.03], segments: 12 },
        color: '#5a3922',
        position: [0, -0.28, 0.24],
        rotationEuler: [78, 0, 0],
        ...wood,
      },
    },
    { op: 'bind', name: 'mallet_shaft_r', binding: { type: 'rigid', bone: 'forearm_r' } },

    {
      op: 'add',
      part: {
        name: 'mallet_head_r',
        anchor: 'forearm_r',
        geometry: { type: 'cylinder', size: [0.11, 0.16, 0.11], segments: 16 },
        color: '#d4a34a',
        position: [0, -0.32, 0.44],
        rotationEuler: [0, 0, 90],
        ...brass,
      },
    },
    { op: 'bind', name: 'mallet_head_r', binding: { type: 'rigid', bone: 'forearm_r' } },

    // --- ANIMATION CLIPS ---
    // 1. idle (2.0s): clockwork breathing bob, subtle torso sway, head look
    {
      op: 'clip.set',
      clip: {
        name: 'idle',
        duration: 2.0,
        tracks: [
          {
            bone: 'pelvis',
            property: 'position',
            keys: [
              { time: 0.0, value: [0, 0, 0] },
              { time: 1.0, value: [0, 0.025, 0] },
              { time: 2.0, value: [0, 0, 0] },
            ],
          },
          {
            bone: 'torso',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.5, value: qAxis(0, 1, 0, 5) },
              { time: 1.5, value: qAxis(0, 1, 0, -5) },
              { time: 2.0, value: Q0 },
            ],
          },
          {
            bone: 'head',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.6, value: qAxis(0, 1, 0, -8) },
              { time: 1.4, value: qAxis(0, 1, 0, 8) },
              { time: 2.0, value: Q0 },
            ],
          },
          {
            bone: 'upper_arm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, -10) },
              { time: 1.0, value: qAxis(1, 0, 0, -18) },
              { time: 2.0, value: qAxis(1, 0, 0, -10) },
            ],
          },
          {
            bone: 'upper_arm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, -10) },
              { time: 1.0, value: qAxis(1, 0, 0, -18) },
              { time: 2.0, value: qAxis(1, 0, 0, -10) },
            ],
          },
        ],
      },
    },

    // 2. strike_left (0.6s): left mallet windup, sharp forward strike, recover
    {
      op: 'clip.set',
      clip: {
        name: 'strike_left',
        duration: 0.6,
        tracks: [
          {
            bone: 'torso',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.15, value: qAxis(0, 1, 0, -14) },
              { time: 0.30, value: qAxis(0, 1, 0, 16) },
              { time: 0.6, value: Q0 },
            ],
          },
          {
            bone: 'upper_arm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, -10) },
              { time: 0.15, value: qAxis(1, 0, 0, -95) },
              { time: 0.30, value: qAxis(1, 0, 0, -25) },
              { time: 0.6, value: qAxis(1, 0, 0, -10) },
            ],
          },
          {
            bone: 'forearm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.15, value: qAxis(1, 0, 0, -40) },
              { time: 0.30, value: qAxis(1, 0, 0, 20) },
              { time: 0.6, value: Q0 },
            ],
          },
          {
            bone: 'head',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(0, 1, 0, 12) },
              { time: 0.6, value: Q0 },
            ],
          },
        ],
      },
    },

    // 3. strike_right (0.6s): right mallet windup, sharp forward strike, recover
    {
      op: 'clip.set',
      clip: {
        name: 'strike_right',
        duration: 0.6,
        tracks: [
          {
            bone: 'torso',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.15, value: qAxis(0, 1, 0, 14) },
              { time: 0.30, value: qAxis(0, 1, 0, -16) },
              { time: 0.6, value: Q0 },
            ],
          },
          {
            bone: 'upper_arm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, -10) },
              { time: 0.15, value: qAxis(1, 0, 0, -95) },
              { time: 0.30, value: qAxis(1, 0, 0, -25) },
              { time: 0.6, value: qAxis(1, 0, 0, -10) },
            ],
          },
          {
            bone: 'forearm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.15, value: qAxis(1, 0, 0, -40) },
              { time: 0.30, value: qAxis(1, 0, 0, 20) },
              { time: 0.6, value: Q0 },
            ],
          },
          {
            bone: 'head',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(0, 1, 0, -12) },
              { time: 0.6, value: Q0 },
            ],
          },
        ],
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'bell-foundry-automaton');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(automatonOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'bell-foundry-automaton',
      operations: 'ops.json',
      output: '../../live/public/models/bell-foundry-automaton',
      refine: { subdivide: 1, only: ['torso_shell', 'head_dome'] },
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
