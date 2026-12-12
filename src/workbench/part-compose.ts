import { Img } from '../studio/raster.ts';
import { gridToImg } from './pixel-grid.ts';

type Part = { img: Img; pivotX: number; pivotY: number };
type Placement = { part: string; x: number; y: number; flipX?: boolean };
type Track = { w: number; h: number; frames: Placement[][] };

export function parsePartGrid(text: string, legend: Parameters<typeof gridToImg>[1]): Part {
  const header = text.split(/\r?\n/).find(line => /^# pivot(?:\s|$)/.test(line));
  const pivot = header?.match(/^# pivot\s+(-?\d+)\s+(-?\d+)\s*$/);
  const pivotX = Number(pivot?.[1] ?? 0), pivotY = Number(pivot?.[2] ?? 0);
  if ((header && !pivot) || !Number.isSafeInteger(pivotX) || !Number.isSafeInteger(pivotY)) {
    throw new Error('Part pivot must be in the form # pivot x y with integer coordinates.');
  }
  return { img: gridToImg(text, legend), pivotX, pivotY };
}

export function composeParts(track: Track, parts: ReadonlyMap<string, Part>) {
  if (!track || !Array.isArray(track.frames)) {
    throw new Error('Track frames must be an array.');
  }
  const firstCanvas = new Img(track.w, track.h);
  let clipped = 0;
  const frames = track.frames.map((placements, i) => {
    if (!Array.isArray(placements)) throw new Error(`Track frame ${i} must be an array of parts.`);
    const canvas = i === 0 ? firstCanvas : new Img(track.w, track.h);
    for (const placement of placements) {
      if (!placement || typeof placement.part !== 'string' || !Number.isSafeInteger(placement.x) ||
        !Number.isSafeInteger(placement.y) || (placement.flipX !== undefined && typeof placement.flipX !== 'boolean')) {
        throw new Error(`Track frame ${i} requires a part name, integer x/y and an optional boolean flipX.`);
      }
      const part = parts.get(placement.part);
      if (!part) throw new Error(`Track frame ${i}: unknown part ${JSON.stringify(placement.part)}.`);
      const { img, pivotX, pivotY } = part;
      const direction = placement.flipX ? -1 : 1;
      for (let y = 0; y < img.h; y++) {
        for (let x = 0; x < img.w; x++) {
          const color = img.get(x, y);
          if ((color & 255) === 0) continue;
          const destX = placement.x + direction * (x - pivotX);
          const destY = placement.y + (y - pivotY);
          if (destX < 0 || destX >= canvas.w || destY < 0 || destY >= canvas.h) clipped++;
          else canvas.set(destX, destY, color);
        }
      }
    }
    return canvas;
  });
  return { frames, clipped };
}
