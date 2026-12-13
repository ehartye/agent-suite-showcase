// Starlane Pilot Ship: sleek Blender-refined starfighter with visible rigged pilot seated in the cockpit + 3 keyframed clips (fly_idle, bank_turn, barrel_roll).
// Usage: node meshes/starlane-pilot-ship/starlane-pilot-ship.mjs [--write-only]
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

const hullWhite = { material: { name: 'HullWhite', metalness: 0.45, roughness: 0.28 } };
const hullTrim = { material: { name: 'HullCobalt', metalness: 0.55, roughness: 0.32 } };
const darkMetal = { material: { name: 'DarkAlloy', metalness: 0.78, roughness: 0.40 } };
const engineGlow = { material: { name: 'EngineGlow', metalness: 0, roughness: 0.15, emissive: '#ff6a2e', emissiveStrength: 7.5 } };
const canopyGlass = { material: { name: 'CanopyGlass', metalness: 0.05, roughness: 0.06, opacity: 0.24, ior: 1.5, doubleSided: true } };
const pilotSuit = { material: { name: 'PilotSuit', metalness: 0.1, roughness: 0.55 } };
const pilotHelmet = { material: { name: 'PilotHelmet', metalness: 0.35, roughness: 0.22 } };
const pilotVisor = { material: { name: 'PilotVisor', metalness: 0.9, roughness: 0.08 } };

export function shipOps() {
  return [
    // --- SKELETON (root-first) ---
    { op: 'bone.add', bone: { name: 'root', position: [0, 0, 0] } },
    { op: 'bone.add', bone: { name: 'ship_body', parent: 'root', position: [0, 0.45, 0] } },
    { op: 'bone.add', bone: { name: 'pilot_spine', parent: 'ship_body', position: [0, 0.06, 0.05] } },
    { op: 'bone.add', bone: { name: 'pilot_head', parent: 'pilot_spine', position: [0, 0.28, 0] } },
    { op: 'bone.add', bone: { name: 'pilot_arm_l', parent: 'pilot_spine', position: [-0.14, 0.20, 0.02] } },
    { op: 'bone.add', bone: { name: 'pilot_arm_r', parent: 'pilot_spine', position: [0.14, 0.20, 0.02] } },

    // --- STARFIGHTER HULL (bound to ship_body) ---
    {
      op: 'add',
      part: {
        name: 'fuselage',
        anchor: 'ship_body',
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [0.0, -1.10],
            [0.26, -1.05],
            [0.36, -0.55],
            [0.38, 0.15],
            [0.24, 0.85],
            [0.10, 1.35],
            [0.0, 1.52],
          ],
          segments: 20,
        },
        color: '#e8eef5',
        position: [0, 0, 0],
        rotationEuler: [90, 0, 0],
        ...hullWhite,
      },
    },
    { op: 'bind', name: 'fuselage', binding: { type: 'rigid', bone: 'ship_body' } },

    // Swept wings
    {
      op: 'add',
      part: {
        name: 'wings',
        anchor: 'ship_body',
        geometry: { type: 'box', size: [2.65, 0.08, 0.72] },
        color: '#2558b8',
        position: [0, -0.04, -0.22],
        ...hullTrim,
      },
    },
    { op: 'bind', name: 'wings', binding: { type: 'rigid', bone: 'ship_body' } },

    // Wingtip stabilizers
    {
      op: 'add',
      part: {
        name: 'wingtip_l',
        anchor: 'ship_body',
        geometry: { type: 'box', size: [0.07, 0.34, 0.56] },
        color: '#e8eef5',
        position: [-1.32, 0.08, -0.26],
        ...hullWhite,
      },
    },
    { op: 'bind', name: 'wingtip_l', binding: { type: 'rigid', bone: 'ship_body' } },

    {
      op: 'add',
      part: {
        name: 'wingtip_r',
        anchor: 'ship_body',
        geometry: { type: 'box', size: [0.07, 0.34, 0.56] },
        color: '#e8eef5',
        position: [1.32, 0.08, -0.26],
        ...hullWhite,
      },
    },
    { op: 'bind', name: 'wingtip_r', binding: { type: 'rigid', bone: 'ship_body' } },

    // Dorsal tail fin
    {
      op: 'add',
      part: {
        name: 'tail_fin',
        anchor: 'ship_body',
        geometry: { type: 'box', size: [0.06, 0.44, 0.58] },
        color: '#2558b8',
        position: [0, 0.34, -0.78],
        ...hullTrim,
      },
    },
    { op: 'bind', name: 'tail_fin', binding: { type: 'rigid', bone: 'ship_body' } },

    // Emissive twin engines at rear
    {
      op: 'add',
      part: {
        name: 'engines',
        anchor: 'ship_body',
        geometry: { type: 'cylinder', size: [0.44, 0.24, 0.34], segments: 18 },
        color: '#ff965a',
        position: [0, 0, -1.12],
        rotationEuler: [90, 0, 0],
        ...engineGlow,
      },
    },
    { op: 'bind', name: 'engines', binding: { type: 'rigid', bone: 'ship_body' } },

    // Flight yoke inside cockpit
    {
      op: 'add',
      part: {
        name: 'flight_yoke',
        anchor: 'ship_body',
        geometry: { type: 'box', size: [0.24, 0.05, 0.05] },
        color: '#2b3038',
        position: [0, 0.22, 0.34],
        ...darkMetal,
      },
    },
    { op: 'bind', name: 'flight_yoke', binding: { type: 'rigid', bone: 'ship_body' } },

    // Translucent glass canopy enclosing the cockpit
    {
      op: 'add',
      part: {
        name: 'canopy',
        anchor: 'ship_body',
        geometry: { type: 'sphere', size: [0.62, 0.48, 1.18], segments: 20 },
        color: '#c8ecff',
        position: [0, 0.28, 0.12],
        ...canopyGlass,
      },
    },
    { op: 'bind', name: 'canopy', binding: { type: 'rigid', bone: 'ship_body' } },

    // --- VISIBLE RIGGED PILOT IN COCKPIT ---
    {
      op: 'add',
      part: {
        name: 'pilot_torso',
        anchor: 'pilot_spine',
        geometry: { type: 'capsule', size: [0.22, 0.28, 0.18], segments: 14 },
        color: '#e05a2b',
        position: [0, 0.14, 0],
        ...pilotSuit,
      },
    },
    { op: 'bind', name: 'pilot_torso', binding: { type: 'rigid', bone: 'pilot_spine' } },

    {
      op: 'add',
      part: {
        name: 'pilot_helmet',
        anchor: 'pilot_head',
        geometry: { type: 'sphere', size: [0.20, 0.20, 0.20], segments: 16 },
        color: '#f2f6fa',
        position: [0, 0.10, 0],
        ...pilotHelmet,
      },
    },
    { op: 'bind', name: 'pilot_helmet', binding: { type: 'rigid', bone: 'pilot_head' } },

    {
      op: 'add',
      part: {
        name: 'pilot_visor',
        anchor: 'pilot_head',
        geometry: { type: 'sphere', size: [0.16, 0.10, 0.14], segments: 14 },
        color: '#182436',
        position: [0, 0.10, 0.06],
        ...pilotVisor,
      },
    },
    { op: 'bind', name: 'pilot_visor', binding: { type: 'rigid', bone: 'pilot_head' } },

    {
      op: 'add',
      part: {
        name: 'pilot_arm_mesh_l',
        anchor: 'pilot_arm_l',
        geometry: { type: 'capsule', size: [0.07, 0.26, 0.07], segments: 12 },
        color: '#e05a2b',
        position: [0.02, -0.02, 0.14],
        rotationEuler: [78, 0, 0],
        ...pilotSuit,
      },
    },
    { op: 'bind', name: 'pilot_arm_mesh_l', binding: { type: 'rigid', bone: 'pilot_arm_l' } },

    {
      op: 'add',
      part: {
        name: 'pilot_arm_mesh_r',
        anchor: 'pilot_arm_r',
        geometry: { type: 'capsule', size: [0.07, 0.26, 0.07], segments: 12 },
        color: '#e05a2b',
        position: [-0.02, -0.02, 0.14],
        rotationEuler: [78, 0, 0],
        ...pilotSuit,
      },
    },
    { op: 'bind', name: 'pilot_arm_mesh_r', binding: { type: 'rigid', bone: 'pilot_arm_r' } },

    // --- ANIMATION CLIPS ---
    // 1. fly_idle (2.0s): subtle flight hover + pilot head scan
    {
      op: 'clip.set',
      clip: {
        name: 'fly_idle',
        duration: 2.0,
        tracks: [
          {
            bone: 'ship_body',
            property: 'position',
            keys: [
              { time: 0.0, value: [0, 0, 0] },
              { time: 1.0, value: [0, 0.05, 0] },
              { time: 2.0, value: [0, 0, 0] },
            ],
          },
          {
            bone: 'ship_body',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.5, value: qAxis(0, 0, 1, 4) },
              { time: 1.5, value: qAxis(0, 0, 1, -4) },
              { time: 2.0, value: Q0 },
            ],
          },
          {
            bone: 'pilot_head',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.6, value: qAxis(0, 1, 0, 14) },
              { time: 1.4, value: qAxis(0, 1, 0, -14) },
              { time: 2.0, value: Q0 },
            ],
          },
          {
            bone: 'pilot_arm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 1.0, value: qAxis(1, 0, 0, 6) },
              { time: 2.0, value: Q0 },
            ],
          },
          {
            bone: 'pilot_arm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 1.0, value: qAxis(1, 0, 0, -6) },
              { time: 2.0, value: Q0 },
            ],
          },
        ],
      },
    },

    // 2. bank_turn (1.0s): sharp ship bank + pilot lean & yoke turn
    {
      op: 'clip.set',
      clip: {
        name: 'bank_turn',
        duration: 1.0,
        tracks: [
          {
            bone: 'ship_body',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(0, 0, 1, -38) },
              { time: 0.70, value: qAxis(0, 0, 1, 38) },
              { time: 1.0, value: Q0 },
            ],
          },
          {
            bone: 'pilot_spine',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(0, 0, 1, -16) },
              { time: 0.70, value: qAxis(0, 0, 1, 16) },
              { time: 1.0, value: Q0 },
            ],
          },
          {
            bone: 'pilot_head',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(0, 1, 0, -22) },
              { time: 0.70, value: qAxis(0, 1, 0, 22) },
              { time: 1.0, value: Q0 },
            ],
          },
          {
            bone: 'pilot_arm_l',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, -18) },
              { time: 0.70, value: qAxis(1, 0, 0, 18) },
              { time: 1.0, value: Q0 },
            ],
          },
          {
            bone: 'pilot_arm_r',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.35, value: qAxis(1, 0, 0, 18) },
              { time: 0.70, value: qAxis(1, 0, 0, -18) },
              { time: 1.0, value: Q0 },
            ],
          },
        ],
      },
    },

    // 3. barrel_roll (1.2s): full 360-degree roll around +Z with pilot brace
    {
      op: 'clip.set',
      clip: {
        name: 'barrel_roll',
        duration: 1.2,
        tracks: [
          {
            bone: 'ship_body',
            property: 'rotation',
            keys: [
              { time: 0.0, value: qAxis(0, 0, 1, 0) },
              { time: 0.3, value: qAxis(0, 0, 1, 90) },
              { time: 0.6, value: qAxis(0, 0, 1, 180) },
              { time: 0.9, value: qAxis(0, 0, 1, 270) },
              { time: 1.2, value: qAxis(0, 0, 1, 360) },
            ],
          },
          {
            bone: 'pilot_spine',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.6, value: qAxis(1, 0, 0, 18) },
              { time: 1.2, value: Q0 },
            ],
          },
          {
            bone: 'pilot_head',
            property: 'rotation',
            keys: [
              { time: 0.0, value: Q0 },
              { time: 0.6, value: qAxis(1, 0, 0, -12) },
              { time: 1.2, value: Q0 },
            ],
          },
        ],
      },
    },
  ];
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'starlane-pilot-ship');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(shipOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'starlane-pilot-ship',
      operations: 'ops.json',
      output: '../../live/public/models/starlane-pilot-ship',
      refine: { subdivide: 1, only: ['fuselage', 'canopy'] },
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
