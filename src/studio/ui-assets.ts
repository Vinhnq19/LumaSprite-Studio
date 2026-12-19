// Interface assets: the one place that says how a nine-slice frame stretches and how a pixel font sets a line.
// Studio previews and the Unity runtime follow the same rules.
import { Img } from './raster.ts';
import type { PixelFont, SliceBorders } from './types.ts';

/** Corners keep their pixels. Edges and centre repeat from the left and the top, and the last repeat is cut by the far corner. */
export function nineSlice(img: Img, { left, right, top, bottom }: SliceBorders, w: number, h: number): Img {
  if (w < left + right || h < top + bottom) throw Error(`Khung nhỏ nhất là ${left + right}×${top + bottom} px.`);
  const out = new Img(w, h);
  const source = (i: number, size: number, from: number, start: number, end: number) =>
    i < start ? i : i >= size - end ? from - (size - i) : start + (i - start) % (from - start - end);
  for (let y = 0; y < h; y++) {
    const row = source(y, h, img.h, top, bottom) * img.w;
    for (let x = 0; x < w; x++) out.data[y * w + x] = img.data[row + source(x, w, img.w, left, right)];
  }
  return out;
}

export interface TextLayout {
  /** Where the top left of each character's frame goes. */
  glyphs: { char: string; frameId: string; x: number; y: number }[];
  lines: number;
  /** Widest line, in advances. Wider than the limit when a single word does not fit. */
  width: number;
  height: number;
  /** Characters the font does not have. They take no room. */
  missing: string[];
}

/** Lines break at spaces and at \n. Text is composed first (NFC), so a letter typed with separate marks finds its glyph. */
export function layoutText(font: PixelFont, text: string, width = Infinity): TextLayout {
  const byChar = new Map(font.glyphs.map(g => [g.char, g])), missing = new Set<string>();
  const advance = (word: string) => [...word].reduce((sum, char) => sum + (byChar.get(char)?.advance ?? 0), 0);
  const lines: string[] = [];
  for (const paragraph of text.normalize('NFC').split(/\r?\n/)) {
    let line: string | undefined;
    for (const word of paragraph.split(' ')) {
      const longer: string = line === undefined ? word : `${line} ${word}`;
      if (line !== undefined && advance(longer) > width) { lines.push(line); line = word; } else line = longer;
    }
    lines.push(line ?? '');
  }
  const glyphs: TextLayout['glyphs'] = [];
  lines.forEach((line, row) => {
    let x = 0;
    for (const char of line) {
      const glyph = byChar.get(char);
      if (!glyph) { missing.add(char); continue; }
      glyphs.push({ char, frameId: glyph.frameId, x, y: row * font.lineHeight });
      x += glyph.advance;
    }
  });
  return { glyphs, lines: lines.length, width: Math.max(...lines.map(advance)), height: lines.length * font.lineHeight, missing: [...missing] };
}
