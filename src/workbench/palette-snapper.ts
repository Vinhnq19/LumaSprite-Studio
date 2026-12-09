import { channels, Img, luma8, pack, toHex } from '../studio/raster.ts';

export const KNIGHT_20_PALETTE: readonly number[] = [
  0x120022ff, 0x320632ff, 0x1b1428ff, 0x4d0f0aff, 0x560b28ff,
  0x8f2436ff, 0x232836ff, 0x455163ff, 0x7e8e93ff, 0xc3cbdbff,
  0xfcfcfcff, 0x7d311aff, 0xb05f28ff, 0xec8d2fff, 0xf2bf57ff,
  0xfcdca0ff, 0xfbffe2ff, 0x2e5887ff, 0x78c6fdff, 0x8b80b6ff,
];

export const WARRIOR_RAMPS = {
  steel: [0x2c2c2cff, 0x3f4b4eff, 0x7e8e93ff, 0xc3cbdbff, 0xfcfcfcff],
  cloth: [0x120022ff, 0x320632ff, 0x560b28ff, 0x8f2436ff, 0x942764ff],
  crest: [0x4d0f0aff, 0x7d311aff, 0xb05f28ff, 0xec8d2fff],
  gold: [0x4d0f0aff, 0x7d311aff, 0xb05f28ff, 0xf2bf57ff, 0xfbffe2ff],
  skin: [0x7d311aff, 0xb05f28ff, 0xec8d2fff, 0xfcdca0ff],
  boots: [0x1b1428ff, 0x3f4b4eff, 0x7e8e93ff, 0xc3cbdbff],
  sapphire: [0x1b1428ff, 0x2e5887ff, 0x78c6fdff, 0xfcfcfcff],
  smear: { outer: 0xfcfcfcff, mid: 0xc3cbdbff, inner: 0x8173a8ff },
  dust: [0x7e8e93ff, 0xa2a2a2ff],
} as const;

const { smear, ...materialRamps } = WARRIOR_RAMPS;
export const WARRIOR_KNIGHT_PALETTE: readonly number[] = [
  ...new Set([...Object.values(materialRamps).flat(), ...Object.values(smear)]),
];

export const PALETTE_PRESETS: Record<'knight-20' | 'pico8' | 'gameboy', readonly number[]> = {
  'knight-20': KNIGHT_20_PALETTE,
  pico8: [
    0x000000ff, 0x1d2b53ff, 0x7e2553ff, 0x008751ff,
    0xab5236ff, 0x5f574fff, 0xc2c3c7ff, 0xfff1e8ff,
    0xff004dff, 0xffa300ff, 0xffec27ff, 0x00e436ff,
    0x29adffff, 0x83769cff, 0xff77a8ff, 0xffccaaff,
  ],
  gameboy: [0x0f380fff, 0x306230ff, 0x8bac0fff, 0x9bbc0fff],
};

type Lab = [number, number, number];
type Swatch = { color: number; lab: Lab };

const linearSrgb = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

export function srgbToOklab(rgba: number): Lab {
  const [red, green, blue] = channels(rgba);
  const r = linearSrgb[red], g = linearSrgb[green], b = linearSrgb[blue];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

export function oklabDistSq(a: Readonly<Lab>, b: Readonly<Lab>): number {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

export interface PaletteLock {
  readonly colors: readonly number[];
  map(rgba: number): number;
  changes(): readonly { from: number; to: number }[];
  describeChanges(max?: number): string;
}

function nearestColor(sample: Lab, targets: readonly Swatch[]): number {
  let best = targets[0], distance = Infinity;
  for (const target of targets) {
    const d = oklabDistSq(sample, target.lab);
    if (d < distance) { best = target; distance = d; }
  }
  return best.color;
}

export function describePaletteChanges(changes: readonly { from: number; to: number }[], max = 12): string {
  const shown = changes.slice(0, Math.max(0, max)).map(({ from, to }) => `${toHex(from)}→${toHex(to)}`);
  if (shown.length < changes.length) shown.push(`+${changes.length - shown.length}`);
  return shown.join(', ');
}

export function createPaletteLock(palette: readonly number[]): PaletteLock {
  const colors = [...new Set(palette.filter(c => (c & 255) > 0).map(c => (c | 255) >>> 0))];
  const targets = colors.map(color => ({ color, lab: srgbToOklab(color) }));
  const cache = new Map<number, number>();
  const recordedChanges: { from: number; to: number }[] = [];
  return {
    colors,
    map(rgba) {
      const from = rgba >>> 0;
      if (!(from & 255)) return 0;
      if (!colors.length) return from;
      const cached = cache.get(from);
      if (cached !== undefined) return cached;
      const to = nearestColor(srgbToOklab(from), targets);
      cache.set(from, to);
      if (from !== to) recordedChanges.push({ from, to });
      return to;
    },
    changes: () => recordedChanges,
    describeChanges: max => describePaletteChanges(recordedChanges, max),
  };
}

export function parsePaletteText(text: string): number[] {
  const colors = new Set<number>();
  function addHex(token: string, paintNet: boolean): void {
    const digits = token.replace(/^#|^0x/i, '');
    if (/^[\da-f]{3,4}$/i.test(digits)) {
      const [r, g, b] = Array.from(digits, digit => parseInt(digit, 16) * 17);
      colors.add(pack(r, g, b));
      return;
    }
    if (!/^(?:[\da-f]{6}|[\da-f]{8})$/i.test(digits)) return;
    // Paint.NET stores the alpha byte first. CSS-style and JSON hex use RGB first.
    const rgb = paintNet && token === digits ? digits.slice(-6) : digits.slice(0, 6);
    colors.add(parseInt(rgb, 16) * 256 + 255);
  }

  const input = text.trim();
  if (input.startsWith('[')) {
    const entries: unknown = JSON.parse(input);
    if (Array.isArray(entries)) {
      for (const token of entries) if (typeof token === 'string') addHex(token.trim(), false);
    }
  } else {
    const gimp = /^\s*GIMP Palette\s*$/im.test(input);
    for (const raw of input.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || /^(?:;|#(?:\s|$)|GIMP Palette|Name:|Columns:)/i.test(line)) continue;
      const triplet = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s|$)/.exec(line);
      if (triplet) {
        const [r, g, b] = triplet.slice(1).map(Number);
        if (r <= 255 && g <= 255 && b <= 255) colors.add(pack(r, g, b));
      } else if (!gimp) {
        for (const token of line.split(/[,\s]+/)) {
          if (token.startsWith(';') || token === '#') break;
          addHex(token, true);
        }
      }
    }
  }
  if (!colors.size) throw new Error('Palette contains no colors.');
  return [...colors];
}

function colorCounts(data: Uint32Array): Map<number, number> {
  const counts = new Map<number, number>();
  for (const px of data) {
    if ((px & 255) < 128) continue;
    const color = (px | 255) >>> 0;
    counts.set(color, (counts.get(color) ?? 0) + 1);
  }
  return counts;
}

export function extractPaletteFromBuffer(data: Uint32Array, maxColors = 32): number[] {
  return [...colorCounts(data)].sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(0, maxColors))
    .map(([color]) => ({ color, lightness: srgbToOklab(color)[0] }))
    .sort((a, b) => a.lightness - b.lightness)
    .map(entry => entry.color);
}

function hueBucket({ lab: [, a, b] }: Swatch): number {
  if (Math.hypot(a, b) < 0.035) return -1;
  return (Math.round(Math.atan2(b, a) * 4 / Math.PI) + 8) % 8;
}

function buildRamps(source: Swatch[], targets: Swatch[]): void {
  const groups = new Map<number, Swatch[]>();
  for (const swatch of source) {
    const hue = hueBucket(swatch);
    const group = groups.get(hue);
    if (group) group.push(swatch);
    else groups.set(hue, [swatch]);
  }
  for (const [hue, group] of groups) {
    if (group.length < 2) continue;
    let ramp = targets.filter(s => hueBucket(s) === hue);
    if (ramp.length < 2) {
      // Borrow nearby hues and neutral shades when a hue has no usable ramp.
      ramp = targets.filter(s => {
        const bucket = hueBucket(s);
        const delta = Math.abs(hue - bucket);
        return bucket === -1 || (hue !== -1 && (delta <= 1 || delta === 7));
      });
    }
    if (ramp.length < 2) ramp = targets.slice();
    ramp.sort((a, b) => a.lab[0] - b.lab[0]);
    group.sort((a, b) => a.lab[0] - b.lab[0]);
    for (let i = 0; i < group.length; i++) {
      const position = i * (ramp.length - 1) / (group.length - 1);
      const lower = ramp[Math.floor(position)].lab;
      const upper = ramp[Math.ceil(position)].lab;
      const t = position - Math.floor(position);
      group[i].lab = [
        lower[0] + t * (upper[0] - lower[0]),
        lower[1] + t * (upper[1] - lower[1]),
        lower[2] + t * (upper[2] - lower[2]),
      ];
    }
  }
}

export function snapPalette(
  data: Uint32Array, w: number, h: number, palette: readonly number[],
  options: { mode?: 'nearest-oklab' | 'ramp-lightness'; dither?: 'none' | 'bayer2x2' } = {},
): { data: Uint32Array; uniqueColorsBefore: number; uniqueColorsAfter: number } {
  new Img(w, h, data);
  if (!palette.length) throw new Error('Palette contains no colors.');
  const swatch = (color: number): Swatch => ({ color: (color | 255) >>> 0, lab: srgbToOklab(color) });
  const targets = palette.map(swatch);
  const source = Array.from(colorCounts(data).keys(), swatch);
  if (options.mode === 'ramp-lightness') buildRamps(source, targets);

  const offsets = options.dither === 'bayer2x2' ? [-0.018, 0.006, 0.018, -0.006] : [0];
  const mapped = new Map<number, number[]>();
  for (const { color, lab } of source) {
    mapped.set(color, offsets.map(offset => nearestColor([lab[0] + offset, lab[1], lab[2]], targets)));
  }
  const output = new Uint32Array(data.length);
  const used = new Set<number>();
  for (let i = 0; i < data.length; i++) {
    if ((data[i] & 255) < 128) continue;
    const phase = offsets.length === 1 ? 0 : (i % w & 1) + 2 * (Math.floor(i / w) & 1);
    output[i] = mapped.get((data[i] | 255) >>> 0)![phase];
    used.add(output[i]);
  }
  return { data: output, uniqueColorsBefore: source.length, uniqueColorsAfter: used.size };
}

export function cleanMixels(
  data: Uint32Array, w: number, h: number,
  options: { maxContrastOklab?: number; passes?: number; protectOutlineLuma?: number; protectSpecularLuma?: number } = {},
): { data: Uint32Array; cleanedPixels: number } {
  new Img(w, h, data);
  const { maxContrastOklab = 0.18, passes = 2, protectOutlineLuma = 48, protectSpecularLuma = 215 } = options;
  const output = data.slice();
  let cleanedPixels = 0;
  for (let pass = 0; pass < Math.floor(passes); pass++) {
    const snapshot = output.slice();
    const before = cleanedPixels;
    // Outside the raster is transparent, so border pixels are protected too.
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, px = snapshot[i];
        const luma = luma8(px);
        if ((px & 255) < 128 || luma <= protectOutlineLuma || luma >= protectSpecularLuma) continue;
        const neighbors = [snapshot[i - 1], snapshot[i + 1], snapshot[i - w], snapshot[i + w]];
        if (neighbors.some(n => (n & 255) < 128 || n === px)) continue;
        // A three-of-four majority must include one of the first two neighbors.
        const candidate = neighbors.find((n, j) => j < 2 && neighbors.filter(v => v === n).length >= 3);
        if (candidate === undefined) continue;
        if (Math.sqrt(oklabDistSq(srgbToOklab(px), srgbToOklab(candidate))) <= maxContrastOklab) {
          output[i] = candidate;
          cleanedPixels++;
        }
      }
    }
    if (cleanedPixels === before) break;
  }
  return { data: output, cleanedPixels };
}

export function thinOutline(
  data: Uint32Array, w: number, h: number,
  options: { maxOutlineLuma?: number; maxLayers?: number; preserveThinInward?: boolean; sourceOutlineMask?: Uint8Array } = {},
): { data: Uint32Array; thinnedPixels: number } {
  new Img(w, h, data);
  const { maxOutlineLuma = 48, maxLayers = 3, preserveThinInward = true, sourceOutlineMask } = options;
  const output = data.slice();
  const isOpaque = (px: number) => (px & 255) >= 128;
  const isDark = (px: number) => isOpaque(px) && luma8(px) <= maxOutlineLuma;
  function neighbors(i: number): number[] {
    const x = i % w;
    return [x > 0 ? i - 1 : -1, x + 1 < w ? i + 1 : -1, i >= w ? i - w : -1, i + w < data.length ? i + w : -1];
  }

  const outer = new Uint8Array(data.length);
  const innerFillColors = new Uint32Array(data.length);
  const queue = new Uint32Array(data.length);
  let count = 0;
  for (let i = 0; i < data.length; i++) {
    if (!isOpaque(data[i])) continue;
    if (isDark(data[i])) {
      if (neighbors(i).some(j => j < 0 || !isOpaque(data[j]))) outer[i] = 1;
    } else {
      innerFillColors[i] = data[i];
      queue[count++] = i;
    }
  }
  if (!count || !outer.includes(1)) return { data: output, thinnedPixels: 0 };
  for (let head = 0; head < count; head++) {
    const i = queue[head];
    for (const j of neighbors(i)) {
      if (j < 0 || innerFillColors[j] || !isOpaque(data[j])) continue;
      innerFillColors[j] = innerFillColors[i];
      queue[count++] = j;
    }
  }

  function isThinStemEdge(i: number, j: number): boolean {
    const ix = i % w, iy = Math.floor(i / w);
    const jy = Math.floor(j / w);
    if (iy === jy) {
      const topBlock = iy > 0 && isDark(output[i - w]) && isDark(output[j - w]);
      const botBlock = iy + 1 < h && isDark(output[i + w]) && isDark(output[j + w]);
      return !topBlock && !botBlock;
    }
    const leftBlock = ix > 0 && isDark(output[i - 1]) && isDark(output[j - 1]);
    const rightBlock = ix + 1 < w && isDark(output[i + 1]) && isDark(output[j + 1]);
    return !leftBlock && !rightBlock;
  }

  let front = outer, thinnedPixels = 0;
  const candidate = new Uint8Array(data.length);
  const compId = new Int32Array(data.length);
  for (let pass = 0; pass < Math.floor(maxLayers); pass++) {
    for (let i = 0; i < data.length; i++) {
      candidate[i] = Number(!outer[i] && innerFillColors[i] !== 0 && isDark(output[i])
        && (!sourceOutlineMask || sourceOutlineMask[i] === 1) && neighbors(i).some(j => j >= 0 && front[j]));
    }
    compId.fill(-1);
    const compContact: number[] = [];
    if (preserveThinInward) {
      for (let i = 0; i < data.length; i++) {
        if (compId[i] >= 0 || outer[i] || front[i] || candidate[i] || !isDark(output[i])) continue;
        const id = compContact.length;
        let contact = -1;
        let qHead = 0, qTail = 0;
        compId[i] = id;
        queue[qTail++] = i;
        while (qHead < qTail) {
          const p = queue[qHead++];
          for (const n of neighbors(p)) {
            if (n < 0 || !isDark(output[n])) continue;
            if (outer[n] || front[n] || candidate[n]) {
              contact = contact === -1 || contact === n ? n : -2;
            } else if (compId[n] < 0) {
              compId[n] = id;
              queue[qTail++] = n;
            }
          }
        }
        compContact.push(contact);
      }
    }
    count = 0;
    for (let i = 0; i < data.length; i++) {
      if (!candidate[i]) continue;
      if (preserveThinInward) {
        const adjacent = neighbors(i).filter(j => j >= 0 && isDark(output[j]));
        if (adjacent.length === 1 && outer[adjacent[0]]) continue;
        const anchorsBranch = adjacent.some(j =>
          !outer[j] && !front[j] && !candidate[j]
          && (compContact[compId[j]] === i || isThinStemEdge(i, j)),
        );
        if (anchorsBranch) continue;
      }
      queue[count++] = i;
    }
    if (!count) break;
    // Decide the whole ring before replacing any pixels or advancing the front.
    front = new Uint8Array(data.length);
    for (let k = 0; k < count; k++) {
      const i = queue[k];
      output[i] = innerFillColors[i];
      front[i] = 1;
    }
    thinnedPixels += count;
  }
  return { data: output, thinnedPixels };
}

export function normalizeTintBaseFrames(frames: readonly Uint32Array[]): Uint32Array[] {
  const rec709 = (px: number) => {
    const [r, g, b] = channels(px);
    return 0.2126 * linearSrgb[r] + 0.7152 * linearSrgb[g] + 0.0722 * linearSrgb[b];
  };
  let maxY = 0;
  for (const frame of frames) {
    for (let i = 0; i < frame.length; i++) {
      if ((frame[i] & 255) >= 128) maxY = Math.max(maxY, rec709(frame[i]));
    }
  }
  const toSrgbByte = (lin: number) => {
    const c = Math.max(0, Math.min(1, lin));
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * (c ** (1 / 2.4)) - 0.055;
    return Math.round(s * 255);
  };
  return frames.map(frame => {
    const out = new Uint32Array(frame.length);
    for (let i = 0; i < frame.length; i++) {
      if ((frame[i] & 255) < 128) continue;
      const g = toSrgbByte(maxY > 1e-6 ? rec709(frame[i]) / maxY : 0);
      out[i] = pack(g, g, g);
    }
    return out;
  });
}
