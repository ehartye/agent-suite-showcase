// Jetpack Courier Walker: rigged, animated astronaut spacewalker with rounded suit limbs/torso, gold/glass visor, and twin-nozzle jetpack with emissive thruster plumes.
// Usage: node meshes/jetpack-courier-walker/jetpack-courier-walker.mjs [--write-only]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

function qAxis(ax, ay, az, deg) {
  const rad = (deg * Math.PI) / 180;
  const s = Math.sin(rad / 2);
  const c = Math.cos(rad / 2);
  const len = Math.hypot(ax, ay, az) || 1;
  return [+(ax / len * s).toFixed(6), +(ay / len * s).toFixed(6), +(az / len * s).toFixed(6), +c.toFixed(6)];
}
const Q0 = [0, 0, 0, 1];

const suitWhite = { material: { name: 'SuitWhite', metalness: 0.08, roughness: 0.42 } };
const suitAccent = { material: { name: 'SuitOrange', metalness: 0.12, roughness: 0.38 } };
const darkJoint = { material: { name: 'SuitJoint', metalness: 0.25, roughness: 0.62 } };
const packMetal = { material: { name: 'JetpackMetal', metalness: 0.72, roughness: 0.32 } };
const visorGold = { material: { name: 'VisorGold', metalness: 0.85, roughness: 0.08, opacity: 0.78, ior: 1.5, doubleSided: true } };
const plumeGlow = { material: { name: 'ThrusterPlume', metalness: 0, roughness: 0.15, emissive: '#38d9ff', emissiveStrength: 7.0, opacity: 0.82, doubleSided: true } };

// The shin pivot is 44 cm above the sole. Keep the cuff on the shin axis
// and stretch the toe and tread forward together along +Z.
function boot(side) {
  const anchor = `shin_${side}`;
  function layer(label, size, y, z, profile, color, finish) {
    const name = `${label}_${side}`;
    return [
      { op: 'add', part: {
        name, anchor, position: [0, y, z], color, ...finish,
        geometry: { type: 'lathe', segments: 24, size, profile },
      } },
      { op: 'bind', name, binding: { type: 'rigid', bone: anchor } },
    ];
  }
  return [
    ...layer('boot', [0.17, 0.11, 0.26], -0.36, 0.045, [
      [0, -0.5], [0.44, -0.5], [0.49, -0.41], [0.5, -0.26],
      [0.48, -0.04], [0.41, 0.18], [0.29, 0.38], [0.14, 0.47], [0, 0.5],
    ], '#e86a2c', suitAccent),
    ...layer('boot_cuff', [0.16, 0.12, 0.17], -0.335, 0, [
      [0, -0.5], [0.44, -0.5], [0.5, -0.31], [0.49, -0.1],
      [0.46, 0.22], [0.49, 0.32], [0.49, 0.42], [0.45, 0.5], [0, 0.5],
    ], '#e86a2c', suitAccent),
    ...layer('boot_sole', [0.174, 0.034, 0.264], -0.423, 0.045, [
      [0, -0.5], [0.38, -0.5], [0.46, -0.39], [0.5, -0.09],
      [0.5, 0.28], [0.47, 0.5], [0, 0.5],
    ], '#303644', darkJoint),
  ];
}

export function walkerOps() {
  return [
    // --- SKELETON (root-first) ---
    { op: 'bone.add', bone: { name: 'root', position: [0, 0, 0] } },
    { op: 'bone.add', bone: { name: 'hips', parent: 'root', position: [0, 0.88, 0] } },
    { op: 'bone.add', bone: { name: 'spine', parent: 'hips', position: [0, 0.20, 0] } },
    { op: 'bone.add', bone: { name: 'head', parent: 'spine', position: [0, 0.48, 0] } },
    { op: 'bone.add', bone: { name: 'arm_l', parent: 'spine', position: [-0.30, 0.38, 0] } },
    { op: 'bone.add', bone: { name: 'arm_r', parent: 'spine', position: [0.30, 0.38, 0] } },
    { op: 'bone.add', bone: { name: 'thigh_l', parent: 'hips', position: [-0.14, -0.06, 0] } },
    { op: 'bone.add', bone: { name: 'shin_l', parent: 'thigh_l', position: [0, -0.38, 0] } },
    { op: 'bone.add', bone: { name: 'thigh_r', parent: 'hips', position: [0.14, -0.06, 0] } },
    { op: 'bone.add', bone: { name: 'shin_r', parent: 'thigh_r', position: [0, -0.38, 0] } },

    // --- HIPS & TORSO ---
    {
      op: 'add',
      part: {
        name: 'suit_hips',
        anchor: 'hips',
        geometry: { type: 'sphere', size: [0.40, 0.28, 0.32], segments: 18 },
        color: '#e8edf2',
        position: [0, 0.02, 0],
        ...suitWhite,
      },
    },
    { op: 'bind', name: 'suit_hips', binding: { type: 'rigid', bone: 'hips' } },

    {
      op: 'add',
      part: {
        name: 'suit_torso',
        anchor: 'spine',
        geometry: { type: 'capsule', size: [0.44, 0.50, 0.36], segments: 20 },
        color: '#f0f4f8',
        position: [0, 0.22, 0],
        ...suitWhite,
      },
    },
    { op: 'bind', name: 'suit_torso', binding: { type: 'rigid', bone: 'spine' } },

    {
      op: 'add',
      part: {
        name: 'chest_pack',
        anchor: 'spine',
        geometry: { type: 'box', size: [0.22, 0.16, 0.08] },
        color: '#e86a2c',
        position: [0, 0.26, 0.19],
        ...suitAccent,
      },
    },
    { op: 'bind', name: 'chest_pack', binding: { type: 'rigid', bone: 'spine' } },

    // --- TWIN-NOZZLE JETPACK & PLUMES ---
    {
      op: 'add',
      part: {
        name: 'jetpack_body',
        anchor: 'spine',
        geometry: { type: 'box', size: [0.36, 0.42, 0.20] },
        color: '#c8d2dc',
        position: [0, 0.24, -0.24],
        ...packMetal,
      },
    },
    { op: 'bind', name: 'jetpack_body', binding: { type: 'rigid', bone: 'spine' } },

    {
      op: 'add',
      part: {
        name: 'nozzle_l',
        anchor: 'spine',
        geometry: { type: 'cone', size: [0.13, 0.16, 0.13], segments: 16 },
        color: '#424952',
        position: [-0.11, -0.02, -0.25],
        ...packMetal,
      },
    },
    { op: 'bind', name: 'nozzle_l', binding: { type: 'rigid', bone: 'spine' } },

    {
      op: 'add',
      part: {
        name: 'nozzle_r',
        anchor: 'spine',
        geometry: { type: 'cone', size: [0.13, 0.16, 0.13], segments: 16 },
        color: '#424952',
        position: [0.11, -0.02, -0.25],
        ...packMetal,
      },
    },
    { op: 'bind', name: 'nozzle_r', binding: { type: 'rigid', bone: 'spine' } },

    {
      op: 'add',
      part: {
        name: 'plume_l',
        anchor: 'spine',
        geometry: { type: 'cone', size: [0.11, 0.34, 0.11], segments: 14 },
        color: '#80ecff',
        position: [-0.11, -0.25, -0.25],
        rotationEuler: [180, 0, 0],
        ...plumeGlow,
      },
    },
    { op: 'bind', name: 'plume_l', binding: { type: 'rigid', bone: 'spine' } },

    {
      op: 'add',
      part: {
        name: 'plume_r',
        anchor: 'spine',
        geometry: { type: 'cone', size: [0.11, 0.34, 0.11], segments: 14 },
        color: '#80ecff',
        position: [0.11, -0.25, -0.25],
        rotationEuler: [180, 0, 0],
        ...plumeGlow,
      },
    },
    { op: 'bind', name: 'plume_r', binding: { type: 'rigid', bone: 'spine' } },

    // --- HELMET & GOLD VISOR ---
    {
      op: 'add',
      part: {
        name: 'helmet_shell',
        anchor: 'head',
        geometry: { type: 'sphere', size: [0.34, 0.34, 0.34], segments: 20 },
        color: '#f2f6fa',
        position: [0, 0.17, 0],
        ...suitWhite,
      },
    },
    { op: 'bind', name: 'helmet_shell', binding: { type: 'rigid', bone: 'head' } },

    {
      op: 'add',
      part: {
        name: 'helmet_visor',
        anchor: 'head',
        geometry: { type: 'sphere', size: [0.28, 0.22, 0.24], segments: 20 },
        color: '#f5b83d',
        position: [0, 0.17, 0.08],
        ...visorGold,
      },
    },
    { op: 'bind', name: 'helmet_visor', binding: { type: 'rigid', bone: 'head' } },

    // --- ARMS ---
    {
      op: 'add',
      part: {
        name: 'suit_arm_l',
        anchor: 'arm_l',
        geometry: { type: 'capsule', size: [0.14, 0.48, 0.14], segments: 16 },
        color: '#e8edf2',
        position: [0, -0.22, 0],
        ...suitWhite,
      },
    },
    { op: 'bind', name: 'suit_arm_l', binding: { type: 'rigid', bone: 'arm_l' } },

    {
      op: 'add',
      part: {
        name: 'glove_l',
        anchor: 'arm_l',
        geometry: { type: 'sphere', size: [0.12, 0.12, 0.14], segments: 12 },
        color: '#e86a2c',
        position: [0, -0.46, 0.02],
        ...suitAccent,
      },
    },
    { op: 'bind', name: 'glove_l', binding: { type: 'rigid', bone: 'arm_l' } },

    {
      op: 'add',
      part: {
        name: 'suit_arm_r',
        anchor: 'arm_r',
        geometry: { type: 'capsule', size: [0.14, 0.48, 0.14], segments: 16 },
        color: '#e8edf2',
        position: [0, -0.22, 0],
        ...suitWhite,
      },
    },
    { op: 'bind', name: 'suit_arm_r', binding: { type: 'rigid', bone: 'arm_r' } },

    {
      op: 'add',
      part: {
        name: 'glove_r',
        anchor: 'arm_r',
        geometry: { type: 'sphere', size: [0.12, 0.12, 0.14], segments: 12 },
        color: '#e86a2c',
        position: [0, -0.46, 0.02],
        ...suitAccent,
      },
    },
    { op: 'bind', name: 'glove_r', binding: { type: 'rigid', bone: 'arm_r' } },

    // --- LEGS & BOOTS ---
    {
      op: 'add',
      part: {
        name: 'suit_thigh_l',
        anchor: 'thigh_l',
        geometry: { type: 'capsule', size: [0.17, 0.40, 0.17], segments: 16 },
        color: '#e8edf2',
        position: [0, -0.19, 0],
        ...suitWhite,
      },
    },
    { op: 'bind', name: 'suit_thigh_l', binding: { type: 'rigid', bone: 'thigh_l' } },

    {
      op: 'add',
      part: {
        name: 'suit_shin_l',
        anchor: 'shin_l',
        geometry: { type: 'capsule', size: [0.15, 0.38, 0.15], segments: 16 },
        color: '#464d56',
        position: [0, -0.18, 0],
        ...darkJoint,
      },
    },
    { op: 'bind', name: 'suit_shin_l', binding: { type: 'rigid', bone: 'shin_l' } },

    ...boot('l'),

    {
      op: 'add',
      part: {
        name: 'suit_thigh_r',
        anchor: 'thigh_r',
        geometry: { type: 'capsule', size: [0.17, 0.40, 0.17], segments: 16 },
        color: '#e8edf2',
        position: [0, -0.19, 0],
        ...suitWhite,
      },
    },
    { op: 'bind', name: 'suit_thigh_r', binding: { type: 'rigid', bone: 'thigh_r' } },

    {
      op: 'add',
      part: {
        name: 'suit_shin_r',
        anchor: 'shin_r',
        geometry: { type: 'capsule', size: [0.15, 0.38, 0.15], segments: 16 },
        color: '#464d56',
        position: [0, -0.18, 0],
        ...darkJoint,
      },
    },
    { op: 'bind', name: 'suit_shin_r', binding: { type: 'rigid', bone: 'shin_r' } },

    ...boot('r'),

    // --- ANIMATION CLIPS ---
    // 1. float_idle (2.4s): gentle zero-g bob & limb drift
    {
      op: 'clip.set',
      clip: {
        name: 'float_idle',
        duration: 2.4,
        tracks: [
          {
            bone: 'hips',
            property: 'position',
            keys: [
              { time: 0.0, value: [0, 0, 0] },
              { time: 1.2, value: [0, 0.09, 0] },
              { time: 2.4, value: [0, 0, 0] },
            ],
          },
          {
            bone: 'spine',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, 4) },
              { time: 1.2, value: qAxis(1, 0, 0, -4) },
              { time: 2.4, value: qAxis(1, 0, 0, 4) },
            ],
          },
          {
            bone: 'arm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(0, 0, 1, -18) },
              { time: 1.2, value: qAxis(0, 0, 1, -30) },
              { time: 2.4, value: qAxis(0, 0, 1, -18) },
            ],
          },
          {
            bone: 'arm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(0, 0, 1, 18) },
              { time: 1.2, value: qAxis(0, 0, 1, 30) },
              { time: 2.4, value: qAxis(0, 0, 1, 18) },
            ],
          },
          {
            bone: 'thigh_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, -10) },
              { time: 1.2, value: qAxis(1, 0, 0, -22) },
              { time: 2.4, value: qAxis(1, 0, 0, -10) },
            ],
          },
          {
            bone: 'shin_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, 16) },
              { time: 1.2, value: qAxis(1, 0, 0, 28) },
              { time: 2.4, value: qAxis(1, 0, 0, 16) },
            ],
          },
          {
            bone: 'thigh_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, -18) },
              { time: 1.2, value: qAxis(1, 0, 0, -8) },
              { time: 2.4, value: qAxis(1, 0, 0, -18) },
            ],
          },
          {
            bone: 'shin_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(1, 0, 0, 24) },
              { time: 1.2, value: qAxis(1, 0, 0, 14) },
              { time: 2.4, value: qAxis(1, 0, 0, 24) },
            ],
          },
        ],
      },
    },

    // 2. thrust_hop (0.8s): jetpack burst pitch-forward & knee tuck
    {
      op: 'clip.set',
      clip: {
        name: 'thrust_hop',
        duration: 0.8,
        tracks: [
          {
            bone: 'hips',
            property: 'position',
            keys: [
              { time: 0.0, value: [0, 0, 0] },
              { time: 0.35, value: [0, 0.24, 0] },
              { time: 0.8, value: [0, 0, 0] },
            ],
          },
          {
            bone: 'spine',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, 18) },
              { time: 0.8, value: Q0 },
            ],
          },
          {
            bone: 'head',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, -14) },
              { time: 0.8, value: Q0 },
            ],
          },
          {
            bone: 'arm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(0, 0, 1, -15) },
              { time: 0.35, value: qAxis(1, 0, 0, 25) },
              { time: 0.8, value: qAxis(0, 0, 1, -15) },
            ],
          },
          {
            bone: 'arm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(0, 0, 1, 15) },
              { time: 0.35, value: qAxis(1, 0, 0, 25) },
              { time: 0.8, value: qAxis(0, 0, 1, 15) },
            ],
          },
          {
            bone: 'thigh_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, -45) },
              { time: 0.8, value: Q0 },
            ],
          },
          {
            bone: 'shin_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, 65) },
              { time: 0.8, value: Q0 },
            ],
          },
          {
            bone: 'thigh_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, -35) },
              { time: 0.8, value: Q0 },
            ],
          },
          {
            bone: 'shin_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, 55) },
              { time: 0.8, value: Q0 },
            ],
          },
        ],
      },
    },

    // 3. land_brace (0.7s): crouch absorb + arms out for balance
    {
      op: 'clip.set',
      clip: {
        name: 'land_brace',
        duration: 0.7,
        tracks: [
          {
            bone: 'hips',
            property: 'position',
            keys: [
              { time: 0.0, value: [0, 0, 0] },
              { time: 0.25, value: [0, -0.18, 0] },
              { time: 0.7, value: [0, 0, 0] },
            ],
          },
          {
            bone: 'spine',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(1, 0, 0, 22) },
              { time: 0.7, value: Q0 },
            ],
          },
          {
            bone: 'arm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(0, 0, 1, -55) },
              { time: 0.7, value: Q0 },
            ],
          },
          {
            bone: 'arm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(0, 0, 1, 55) },
              { time: 0.7, value: Q0 },
            ],
          },
          {
            bone: 'thigh_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(1, 0, 0, -52) },
              { time: 0.7, value: Q0 },
            ],
          },
          {
            bone: 'shin_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(1, 0, 0, 72) },
              { time: 0.7, value: Q0 },
            ],
          },
          {
            bone: 'thigh_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(1, 0, 0, -52) },
              { time: 0.7, value: Q0 },
            ],
          },
          {
            bone: 'shin_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.25, value: qAxis(1, 0, 0, 72) },
              { time: 0.7, value: Q0 },
            ],
          },
        ],
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'jetpack-courier-walker');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(walkerOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'jetpack-courier-walker',
      operations: 'ops.json',
      output: '../../live/public/models/jetpack-courier-walker',
      refine: { subdivide: 1, only: ['suit_torso', 'helmet_shell', 'helmet_visor'] },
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
