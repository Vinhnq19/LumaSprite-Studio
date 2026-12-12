import { Img } from '../studio/raster.ts';
import { srgbToOklab } from './palette-snapper.ts';

type Point = [number, number];
type Bone = [string, string];
type Pose = { w: number; h: number; bones?: Bone[]; frames: Record<string, Point>[] };

const defaultBones: Bone[] = [
  ['head', 'neck'], ['neck', 'hip'], ['neck', 'elbowN'], ['elbowN', 'handN'],
  ['neck', 'elbowF'], ['elbowF', 'handF'], ['hip', 'kneeN'], ['kneeN', 'footN'],
  ['hip', 'kneeF'], ['kneeF', 'footF'], ['handF', 'swordTip'],
];

function drawLine(img: Img, [x, y]: Point, [endX, endY]: Point, color: number) {
  const dx = Math.abs(endX - x), dy = -Math.abs(endY - y);
  const stepX = Math.sign(endX - x), stepY = Math.sign(endY - y);
  let error = dx + dy;
  while (true) {
    img.set(x, y, color);
    if (x === endX && y === endY) return;
    const doubled = 2 * error;
    if (doubled >= dy) { error += dy; x += stepX; }
    if (doubled <= dx) { error += dx; y += stepY; }
  }
}

function travelTable(poses: Map<string, Point>[]): string {
  const names = new Set(poses.flatMap(pose => [...pose.keys()]));
  const frame = (i: number) => String(i).padStart(2, '0');
  const columns = poses.map((_, i) => `${frame(i)}->${frame((i + 1) % poses.length)}`);
  const rows = [['joint', ...columns, 'bounds (px)'].join('\t')];
  for (const name of names) {
    const travel = poses.map((pose, i) => {
      const from = pose.get(name), to = poses[(i + 1) % poses.length].get(name);
      return from && to ? Math.hypot(to[0] - from[0], to[1] - from[1]).toFixed(1) : '-';
    });
    if (name === 'head' || name === 'hip') {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const pose of poses) {
        const point = pose.get(name);
        if (!point) continue;
        const [x, y] = point;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      travel.push(`x=${minX}..${maxX} y=${minY}..${maxY}`);
    }
    rows.push([name.replace(/[\t\r\n]/g, char => JSON.stringify(char).slice(1, -1)), ...travel].join('\t'));
  }
  return rows.join('\n');
}

export function renderPoseSkeleton(input: Pose, palette: readonly number[]) {
  if (!input || !Array.isArray(input.frames) || !input.frames.length) {
    throw new Error('Pose frames must be a non-empty array.');
  }
  const { w, h, bones = defaultBones } = input;
  if (!Array.isArray(bones) || bones.some(bone => !Array.isArray(bone) || bone.length !== 2 ||
    bone.some(joint => typeof joint !== 'string'))) {
    throw new Error('Bones must be pairs of joint names.');
  }

  // Use the lowest, median and highest OKLab L for far, near and sword, and the warmest remaining yellow (b) for joints.
  const swatches = palette.map(color => ({ color, lab: srgbToOklab(color) }))
    .sort((a, b) => a.lab[0] - b.lab[0]);
  const far = swatches[0], near = swatches[Math.floor((swatches.length - 1) / 2)], sword = swatches.at(-1)!;
  const accent = swatches.filter(swatch => swatch !== far && swatch !== near && swatch !== sword)
    .sort((a, b) => b.lab[2] - a.lab[2])[0] ?? near;
  const layers = bones.map(bone => {
    const layer = bone.includes('swordTip') ? 2
      : bone.some(name => name.endsWith('N')) ? 1
      : bone.some(name => name.endsWith('F')) ? 0 : 1;
    return { bone, layer };
  }).sort((a, b) => a.layer - b.layer);
  const colors = [far.color, near.color, sword.color];

  const poses: Map<string, Point>[] = [];
  const frames = input.frames.map((frame, i) => {
    const img = new Img(w, h);
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
      throw new Error(`Pose frame ${i} must be an object of joint coordinates.`);
    }
    const joints = new Map(Object.entries(frame));
    for (const [name, point] of joints) {
      if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isInteger) ||
        point[0] < 0 || point[0] >= w || point[1] < 0 || point[1] >= h) {
        throw new Error(`Pose frame ${i}, joint ${JSON.stringify(name)} must have integer coordinates inside the canvas.`);
      }
    }
    for (const { bone: [a, b], layer } of layers) {
      const start = joints.get(a), end = joints.get(b);
      if (start && end) drawLine(img, start, end, colors[layer]);
    }
    for (const [x, y] of joints.values()) img.set(x, y, accent.color);
    poses.push(joints);
    return img;
  });
  return { frames, table: travelTable(poses) };
}
