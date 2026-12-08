import { encodePng } from '../node/studio/png.ts';
import type { CraftIssue, CraftIssueKind } from '../studio/pixel/craft-linter.ts';
import { channels, Img, pack, toHex } from '../studio/raster.ts';
import type { BoundsRect } from './primitives.ts';

export type InspectionBackground = 'checker' | 'day' | 'night';

export const PIXEL_GRID_LEGEND_CODES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function formatPixelGridRuler(img: Img, rect?: BoundsRect): {
  text: string; crop: BoundsRect; colorCount: number; legend: Record<string, string>;
} | null {
  if (rect && ![rect.x, rect.y, rect.w, rect.h].every(Number.isFinite)) throw new Error('Vùng get_pixels cần tọa độ và kích thước hữu hạn.');
  const x = Math.max(0, Math.min(img.w - 1, Math.floor(rect?.x ?? 0)));
  const y = Math.max(0, Math.min(img.h - 1, Math.floor(rect?.y ?? 0)));
  const w = Math.max(1, Math.min(img.w - x, Math.floor(rect?.w ?? img.w)));
  const h = Math.max(1, Math.min(img.h - y, Math.floor(rect?.h ?? img.h)));
  if (w > 128 || h > 128) throw new Error('Vùng get_pixels tối đa 128×128 px.');

  const codes = new Map<number, string>();
  const legend: Record<string, string> = {};
  const rows: string[] = [];
  const pad = String(y + h - 1).length;
  for (let row = y; row < y + h; row++) {
    let chars = '';
    for (let col = x; col < x + w; col++) {
      const color = img.get(col, row);
      if ((color & 255) === 0) {
        legend['.'] = 'transparent';
        chars += '.';
        continue;
      }
      let code = codes.get(color);
      if (code === undefined) {
        if (codes.size === PIXEL_GRID_LEGEND_CODES.length) return null;
        code = PIXEL_GRID_LEGEND_CODES[codes.size];
        codes.set(color, code);
        legend[code] = toHex(color);
      }
      chars += code;
    }
    rows.push(`${String(row).padStart(pad)}|${chars}`);
  }
  const lines = ['legend:'];
  for (const code of codes.values()) lines.push(`${code} = ${legend[code]}`);
  if (legend['.']) lines.push('. = transparent');
  lines.push('rows:');
  const places = String(x + w - 1).length;
  for (let digit = 0; digit < places; digit++) {
    let ruler = ' '.repeat(pad + 1);
    for (let col = x; col < x + w; col++) ruler += String(col).padStart(places)[digit];
    lines.push(ruler);
  }
  return { text: lines.concat(rows).join('\n'), crop: { x, y, w, h }, colorCount: codes.size, legend };
}

export interface CoordinateCropOptions {
  crop?: BoundsRect;
  scale?: number;
  background?: InspectionBackground;
  issues?: readonly CraftIssue[];
}

export interface CoordinateCropResult {
  img: Img;
  png: Buffer;
  crop: BoundsRect;
  scale: number;
}

const GLYPHS_3X5: Record<string, readonly string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  '-': ['000', '000', '111', '000', '000'],
  ',': ['000', '000', '000', '010', '100'],
  x: ['000', '101', '010', '010', '101'],
  y: ['000', '101', '101', '010', '010'],
};

const ISSUE_COLORS: Record<CraftIssueKind, number> = {
  jaggy: 0xfbbf24ff,
  banding: 0xf472b6ff,
  orphan: 0x38bdf8ff,
  'double-outline': 0xfb923cff,
  'night-contrast': 0xfb7185ff,
};

const DAY_BG = 0xd8d4c8ff;
const NIGHT_BG = 0x182028ff;
const CHECKER_A = 0x929aa7ff;
const CHECKER_B = 0xb8bec8ff;
const DIVIDER_BG = 0x0b0e13ff;
const RULER_BG = 0x141820ff;
const RULER_BORDER = 0x3b475cff;
const RULER_TEXT = 0xe6edf5ff;
const RULER_TICK = 0x94a3b8ff;

function blendOntoOpaque(bg: number, fg: number): number {
  const a = fg & 255;
  if (a === 0) return bg >>> 0;
  if (a === 255) return fg >>> 0;
  const [br, bgc, bb] = channels(bg);
  const [fr, fgc, fb] = channels(fg);
  const t = a / 255;
  return pack(
    Math.round(fr * t + br * (1 - t)),
    Math.round(fgc * t + bgc * (1 - t)),
    Math.round(fb * t + bb * (1 - t)),
    255,
  );
}

function blendGridPixel(bg: number, lineColor: number, alpha01: number): number {
  const [br, bgc, bb] = channels(bg);
  const [lr, lgc, lb] = channels(lineColor);
  return pack(
    Math.round(lr * alpha01 + br * (1 - alpha01)),
    Math.round(lgc * alpha01 + bgc * (1 - alpha01)),
    Math.round(lb * alpha01 + bb * (1 - alpha01)),
    255,
  );
}

function drawText3x5(img: Img, text: string, x: number, y: number, color: number): void {
  let cursor = x;
  for (const ch of text) {
    const glyph = GLYPHS_3X5[ch];
    if (glyph) {
      for (let gy = 0; gy < 5; gy++) {
        const row = glyph[gy];
        for (let gx = 0; gx < 3; gx++) {
          if (row[gx] === '1') {
            img.set(cursor + gx, y + gy, color);
          }
        }
      }
    }
    cursor += 4;
  }
}

function textWidth3x5(text: string): number {
  return text.length ? text.length * 4 - 1 : 0;
}

export function opaqueBoundingBox(img: Img): BoundsRect | null {
  let minX = img.w;
  let minY = img.h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if ((img.data[y * img.w + x] & 255) > 0) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * Render Day (#d8d4c8) | Night (#182028) | Checkerboard side-by-side preview at integer scale.
 */
export function renderTriptych1x(img: Img, scale = 1): { img: Img; png: Buffer } {
  const s = Math.max(1, Math.min(16, Math.round(scale)));
  const divider = 4;
  const panelW = img.w * s;
  const panelH = img.h * s;
  const out = new Img(panelW * 3 + divider * 2, panelH);

  out.data.fill(DIVIDER_BG);

  const checkerCell = Math.max(2, Math.min(8, s * 4));
  for (let py = 0; py < panelH; py++) {
    const sy = Math.floor(py / s);
    for (let px = 0; px < panelW; px++) {
      const sx = Math.floor(px / s);
      const src = img.data[sy * img.w + sx] >>> 0;
      const checkerBg = (((Math.floor(px / checkerCell) + Math.floor(py / checkerCell)) & 1) === 0) ? CHECKER_A : CHECKER_B;

      out.set(px, py, blendOntoOpaque(DAY_BG, src));
      out.set(panelW + divider + px, py, blendOntoOpaque(NIGHT_BG, src));
      out.set(panelW * 2 + divider * 2 + px, py, blendOntoOpaque(checkerBg, src));
    }
  }

  return { img: out, png: encodePng(out) };
}

function clampCrop(img: Img, rawCrop?: BoundsRect): BoundsRect {
  if (rawCrop) {
    const x = Math.max(0, Math.min(img.w - 1, Math.floor(rawCrop.x)));
    const y = Math.max(0, Math.min(img.h - 1, Math.floor(rawCrop.y)));
    const w = Math.max(1, Math.min(img.w - x, Math.min(64, Math.floor(rawCrop.w))));
    const h = Math.max(1, Math.min(img.h - y, Math.min(64, Math.floor(rawCrop.h))));
    return { x, y, w, h };
  }
  const tight = opaqueBoundingBox(img);
  if (!tight) {
    return { x: 0, y: 0, w: Math.min(32, img.w), h: Math.min(32, img.h) };
  }
  const x = Math.max(0, tight.x - 2);
  const y = Math.max(0, tight.y - 2);
  const right = Math.min(img.w, tight.x + tight.w + 2);
  const bottom = Math.min(img.h, tight.y + tight.h + 2);
  return {
    x,
    y,
    w: Math.max(1, Math.min(64, right - x)),
    h: Math.max(1, Math.min(64, bottom - y)),
  };
}

/**
 * Render a zoomed nearest-neighbor crop (default 16x) with coordinate rulers, pixel gridlines, and optional Craft Linter boxes.
 */
export function renderCoordinateCrop(img: Img, options: CoordinateCropOptions = {}): CoordinateCropResult {
  const crop = clampCrop(img, options.crop);
  const scale = Math.max(4, Math.min(24, Math.round(options.scale ?? 16)));
  const background = options.background ?? 'checker';

  const rulerTop = 18;
  const rulerLeft = 22;
  const outW = rulerLeft + crop.w * scale + 1;
  const outH = rulerTop + crop.h * scale + 1;
  const out = new Img(outW, outH);

  out.data.fill(RULER_BG);

  // Corner origin badge + axis border lines
  drawText3x5(out, 'x', rulerLeft - 6, 3, RULER_TICK);
  drawText3x5(out, 'y', 4, rulerTop - 7, RULER_TICK);
  for (let x = 0; x < outW; x++) out.set(x, rulerTop - 1, RULER_BORDER);
  for (let y = 0; y < outH; y++) out.set(rulerLeft - 1, y, RULER_BORDER);

  const labelStep = scale >= 10 ? 1 : 2;

  for (let cx = 0; cx < crop.w; cx++) {
    const absX = crop.x + cx;
    const cellX = rulerLeft + cx * scale;
    if (cx % labelStep === 0) {
      const label = String(absX);
      const tw = textWidth3x5(label);
      const tx = cellX + Math.max(1, Math.floor((scale - tw) / 2));
      drawText3x5(out, label, tx, 6, RULER_TEXT);
      out.set(cellX, rulerTop - 2, RULER_TICK);
    }
  }

  for (let cy = 0; cy < crop.h; cy++) {
    const absY = crop.y + cy;
    const cellY = rulerTop + cy * scale;
    if (cy % labelStep === 0) {
      const label = String(absY);
      const tw = textWidth3x5(label);
      const tx = Math.max(2, rulerLeft - 4 - tw);
      const ty = cellY + Math.max(1, Math.floor((scale - 5) / 2));
      drawText3x5(out, label, tx, ty, RULER_TEXT);
      out.set(rulerLeft - 2, cellY, RULER_TICK);
    }
  }

  // Paint magnified pixels onto selected backdrop
  for (let cy = 0; cy < crop.h; cy++) {
    const absY = crop.y + cy;
    for (let cx = 0; cx < crop.w; cx++) {
      const absX = crop.x + cx;
      const src = img.get(absX, absY);
      const baseBg =
        background === 'day'
          ? DAY_BG
          : background === 'night'
            ? NIGHT_BG
            : ((absX + absY) & 1) === 0
              ? CHECKER_A
              : CHECKER_B;
      const resolved = blendOntoOpaque(baseBg, src);
      const startX = rulerLeft + cx * scale;
      const startY = rulerTop + cy * scale;
      for (let py = 0; py < scale; py++) {
        for (let px = 0; px < scale; px++) {
          out.set(startX + px, startY + py, resolved);
        }
      }
    }
  }

  // Overlay crisp 1px cell gridlines (stronger major line every 4 cells)
  for (let cx = 0; cx <= crop.w; cx++) {
    const gx = rulerLeft + cx * scale;
    const absX = crop.x + cx;
    const isMajor = absX % 4 === 0;
    const lineColor = isMajor ? 0x0b0e13ff : 0x0b0e13ff;
    const alpha01 = isMajor ? 0.55 : 0.25;
    for (let y = rulerTop; y < outH; y++) {
      out.set(gx, y, blendGridPixel(out.get(gx, y), lineColor, alpha01));
    }
  }
  for (let cy = 0; cy <= crop.h; cy++) {
    const gy = rulerTop + cy * scale;
    const absY = crop.y + cy;
    const isMajor = absY % 4 === 0;
    const alpha01 = isMajor ? 0.55 : 0.25;
    for (let x = rulerLeft; x < outW; x++) {
      out.set(x, gy, blendGridPixel(out.get(x, gy), 0x0b0e13ff, alpha01));
    }
  }

  // Overlay color-coded Craft Linter issue outlines if supplied
  if (options.issues?.length) {
    for (const issue of options.issues) {
      if (
        issue.x < crop.x ||
        issue.y < crop.y ||
        issue.x >= crop.x + crop.w ||
        issue.y >= crop.y + crop.h
      ) {
        continue;
      }
      const color = ISSUE_COLORS[issue.kind];
      const bx = rulerLeft + (issue.x - crop.x) * scale;
      const by = rulerTop + (issue.y - crop.y) * scale;
      const thickness = scale >= 12 ? 2 : 1;
      for (let t = 0; t < thickness; t++) {
        for (let px = bx + t; px < bx + scale - t; px++) {
          out.set(px, by + t, color);
          out.set(px, by + scale - 1 - t, color);
        }
        for (let py = by + t; py < by + scale - t; py++) {
          out.set(bx + t, py, color);
          out.set(bx + scale - 1 - t, py, color);
        }
      }
    }
  }

  return {
    img: out,
    png: encodePng(out),
    crop,
    scale,
  };
}
