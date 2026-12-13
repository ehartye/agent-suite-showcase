// Marble Chime Run pegboard: vertical hardwood & brass frame, 4 top hoppers, brass peg grid,
// 4 emissive bar-tier lock bars, and bottom catch tray.
// Source of truth: `node meshes/marble-chime-board/marble-chime-board.mjs`
//
// Conventions: metres, +Y up, standing on y = 0, front face toward +Z.
// Node names for Model need=[]: `frame`, `backboard`, `hopper_0`, `hopper_1`, `hopper_2`, `hopper_3`,
// `pegs`, `tier_0`, `tier_1`, `tier_2`, `tier_3`, `tray`.
//
// Usage: node meshes/marble-chime-board/marble-chime-board.mjs [--write-only] [--param name=value]
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

export const PARAMS = {
  boardWidth: 4.8,
  boardHeight: 5.4,
  boardDepth: 0.24,
  colSpacing: 1.0,
  rowSpacing: 0.95,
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

const mat = (name, extra = {}) => ({ material: { name, metalness: 0, roughness: 0.65, ...extra } });

export function marbleChimeBoardOps(p = PARAMS) {
  const W = p.boardWidth;
  const H = p.boardHeight;
  const D = p.boardDepth;
  const ops = [];

  // Backboard panel.
  ops.push({
    op: 'add',
    part: {
      name: 'backboard',
      geometry: { type: 'box', size: [W - 0.28, H - 0.28, 0.1] },
      color: '#2d2018',
      position: [0, H / 2, -0.05],
      ...mat('HardwoodDark', { roughness: 0.72 }),
    },
  });

  // Hardwood & brass perimeter frame.
  ops.push({ op: 'add', part: { name: 'frame', geometry: { type: 'group' }, position: [0, 0, 0] } });
  const frameBars = [
    { name: 'frame_left', size: [0.22, H, D], pos: [-W / 2 + 0.11, H / 2, 0] },
    { name: 'frame_right', size: [0.22, H, D], pos: [W / 2 - 0.11, H / 2, 0] },
    { name: 'frame_top', size: [W, 0.22, D], pos: [0, H - 0.11, 0] },
    { name: 'frame_bottom', size: [W, 0.24, D + 0.1], pos: [0, 0.12, 0.04] },
  ];
  for (const b of frameBars) {
    ops.push({
      op: 'add',
      part: {
        name: b.name,
        parent: 'frame',
        geometry: { type: 'box', size: b.size },
        color: '#5a3a22',
        position: b.pos,
        ...mat('HardwoodFrame', { roughness: 0.58 }),
      },
    });
  }
  // Brass corner accents.
  for (const [cx, cy, id] of [
    [-W / 2 + 0.11, H - 0.11, 'tl'],
    [W / 2 - 0.11, H - 0.11, 'tr'],
    [-W / 2 + 0.11, 0.12, 'bl'],
    [W / 2 - 0.11, 0.12, 'br'],
  ]) {
    ops.push({
      op: 'add',
      part: {
        name: `frame_corner_${id}`,
        parent: 'frame',
        geometry: { type: 'box', size: [0.26, 0.26, D + 0.04] },
        color: '#c8a14a',
        position: [cx, cy, 0],
        ...mat('Brass', { metalness: 0.85, roughness: 0.28 }),
      },
    });
  }

  // 4 column top hoppers (hopper_0..hopper_3).
  for (let c = 0; c < 4; c++) {
    const x = (c - 1.5) * p.colSpacing;
    const hName = `hopper_${c}`;
    ops.push({
      op: 'add',
      part: {
        name: hName,
        geometry: {
          type: 'lathe',
          profileUnits: 'metres',
          profile: [
            [0.14, 0.0],
            [0.14, 0.14],
            [0.34, 0.44],
            [0.34, 0.52],
            [0.29, 0.52],
            [0.29, 0.44],
            [0.1, 0.14],
            [0.1, 0.0],
          ],
          segments: p.segments,
          corners: [1, 2, 3, 4, 5, 6],
        },
        color: '#d4ae54',
        position: [x, H - 0.08, 0.16],
        ...mat('Brass', { metalness: 0.85, roughness: 0.28 }),
      },
    });
  }

  // Grid of brass pegs (4 columns x 4 rows) protruding along +Z.
  ops.push({ op: 'add', part: { name: 'pegs', geometry: { type: 'group' }, position: [0, 0, 0] } });
  for (let r = 0; r < 4; r++) {
    const y = 1.25 + r * p.rowSpacing;
    for (let c = 0; c < 4; c++) {
      const x = (c - 1.5) * p.colSpacing;
      ops.push({
        op: 'add',
        part: {
          name: `peg_${r}_${c}`,
          parent: 'pegs',
          geometry: { type: 'cylinder', size: [0.1, 0.32, 0.1], segments: 12 },
          color: '#d6b258',
          position: [x, y, 0.15],
          rotationEuler: [90, 0, 0],
          ...mat('Brass', { metalness: 0.85, roughness: 0.28 }),
        },
      });
    }
  }

  // 4 bar-tier lock bars/lamps (tier_0..tier_3) along the 4 horizontal tiers.
  const tierColors = ['#4ad8ff', '#5cffb0', '#ffd45c', '#ff7b5c'];
  for (let t = 0; t < 4; t++) {
    const y = 1.25 + t * p.rowSpacing;
    ops.push({
      op: 'add',
      part: {
        name: `tier_${t}`,
        geometry: { type: 'box', size: [W - 0.56, 0.08, 0.08] },
        color: tierColors[t],
        position: [0, y - 0.42, 0.03],
        material: { name: `TierLamp${t}`, metalness: 0.1, roughness: 0.25, emissive: tierColors[t], emissiveStrength: 2.8 },
      },
    });
  }

  // Bottom catch tray.
  ops.push({ op: 'add', part: { name: 'tray', geometry: { type: 'group' }, position: [0, 0.28, 0.26] } });
  ops.push({
    op: 'add',
    part: {
      name: 'tray_floor',
      parent: 'tray',
      geometry: { type: 'box', size: [W - 0.44, 0.08, 0.52] },
      color: '#462c1a',
      position: [0, 0, 0],
      ...mat('HardwoodFrame', { roughness: 0.58 }),
    },
  });
  ops.push({
    op: 'add',
    part: {
      name: 'tray_lip',
      parent: 'tray',
      geometry: { type: 'box', size: [W - 0.44, 0.22, 0.08] },
      color: '#c8a14a',
      position: [0, 0.09, 0.24],
      ...mat('Brass', { metalness: 0.85, roughness: 0.28 }),
    },
  });

  return ops;
}

const OUT = join(HERE, '..', '..', 'live', 'public', 'models', 'marble-chime-board');
writeFileSync(join(HERE, 'ops.json'), JSON.stringify(marbleChimeBoardOps(), null, 2) + '\n');
writeFileSync(
  join(HERE, 'build.json'),
  JSON.stringify(
    {
      version: 1,
      name: 'marble-chime-board',
      operations: 'ops.json',
      output: '../../live/public/models/marble-chime-board',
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
