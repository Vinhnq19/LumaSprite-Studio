import { Img, toHex } from '../studio/raster.ts';
import { srgbToOklab } from './palette-snapper.ts';

type LegendEntry = { char: string; color: number };
const codes = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function paletteLegend(colors: readonly number[]): LegendEntry[] {
  const unique = [...new Set(colors)];
  if (unique.length > codes.length) throw new Error(`Pixel grids support up to ${codes.length} colors.`);
  return unique.map((color, i) => ({ char: codes[i], color }));
}

export function imgToGrid(img: Img, legend: readonly LegendEntry[]): string {
  const byColor = new Map(legend.map(({ char, color }) => [color, char]));
  const lines = [
    `# ${img.w}x${img.h}`,
    ...legend.map(({ char, color }) => `# ${char} ${toHex(color).slice(0, 7)} L=${srgbToOklab(color)[0].toFixed(2)}`),
    '#' + Array.from({ length: img.w }, (_, x) => Math.floor(x / 10) % 10).join(''),
    '#' + Array.from({ length: img.w }, (_, x) => x % 10).join(''),
  ];
  for (let y = 0; y < img.h; y++) {
    let row = '';
    for (let x = 0; x < img.w; x++) {
      const color = img.get(x, y);
      const char = (color & 255) === 0 ? '.' : byColor.get(color);
      if (char === undefined) throw new Error(`Row ${y + 1}, column ${x + 1}: color ${toHex(color)} is not in the legend.`);
      row += char;
    }
    lines.push(row);
  }
  return lines.join('\n') + '\n';
}

export function gridToImg(text: string, legend: readonly LegendEntry[]): Img {
  const rows = text.split(/\r?\n/).filter(line => !line.startsWith('#') && line.trim());
  if (!rows.length) throw new Error('Row 1, column 1: expected a pixel grid.');
  const byChar = new Map(legend.map(({ char, color }) => [char, color]));
  byChar.set('.', 0);
  const img = new Img(rows[0].length, rows.length);
  for (const [y, row] of rows.entries()) {
    for (let x = 0; x < Math.min(row.length, img.w); x++) {
      const color = byChar.get(row[x]);
      if (color === undefined) throw new Error(`Row ${y + 1}, column ${x + 1}: unknown character ${JSON.stringify(row[x])}.`);
      img.set(x, y, color);
    }
    if (row.length !== img.w) {
      throw new Error(`Row ${y + 1}, column ${Math.min(row.length, img.w) + 1}: expected ${img.w} columns, got ${row.length}.`);
    }
  }
  return img;
}
