import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Img, pack, parseHex } from '../src/studio/raster.ts';
import { celFor, composite } from '../src/studio/pixel/model.ts';
import { buildStarterAsset } from '../src/studio/pixel/starter-kits.ts';
import { measureLineRegularity } from '../src/studio/pixel/craft-linter.ts';
import { rigGroundYForHeight } from '../src/rig/mannequin.ts';
import { cleanOutlineCorners, rotSprite, squashStretchBuffer } from '../src/rig/rotsprite.ts';
import { easeBackIn, easeBackOut, generateRigCycle } from '../src/rig/animator.ts';
import {
  createPaletteLock,
  KNIGHT_20_PALETTE,
  thinOutline,
} from '../src/workbench/palette-snapper.ts';
import { drawSymbolGrid, stripRowRulerPrefixes } from '../src/workbench/primitives.ts';
import { formatPixelGridRuler, PIXEL_GRID_LEGEND_CODES } from '../src/workbench/inspection.ts';
import { WorkbenchEngine } from '../src/workbench/session.ts';

function opaqueBounds(asset: ReturnType<typeof buildStarterAsset>, frameId: string, layers = asset.layers.filter(l => l.name !== 'shadow')) {
  let minX = asset.w, minY = asset.h, maxX = -1, maxY = -1;
  const img = new Img(asset.w, asset.h);
  for (const layer of layers) {
    const data = celFor(asset, layer.id, frameId)?.data;
    if (!data) continue;
    for (let i = 0; i < data.length; i++) {
      if ((data[i] & 255) > 0) img.data[i] = data[i];
    }
  }
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if ((img.get(x, y) & 255) > 0) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, minY, maxX, maxY, h: maxY - minY + 1 };
}

test('Phase 5.5: rotSprite quarter-turn lookup, cleanOutlineCorners & squashStretchBuffer foot-lock', () => {
  const src = new Img(5, 3);
  src.set(0, 0, 0xff0000ff);
  src.set(4, 0, 0x00ff00ff);
  src.set(4, 2, 0x0000ffff);
  const countOpaque = (img: Img) => img.data.filter(px => (px & 255) > 0).length;

  for (const deg of [90, 180, 270]) {
    const res = rotSprite(src, deg, 2, 1);
    assert.equal(countOpaque(res.img), 3, `${deg}° rotation must remain lossless`);
  }

  // cleanOutlineCorners removes interior 1px L-corners while protecting exterior corners touching >1 body pixel.
  const w = 5, h = 5;
  const model = new Uint8Array(w * h);
  model[2 * w + 2] = 1; model[2 * w + 3] = 1; model[3 * w + 2] = 1; model[3 * w + 3] = 1;
  const line = new Uint8Array(w * h);
  // Exterior NW corner (1,1) touches only 1 diagonal/0 cardinal or wait: (1,2) + (2,1) touch model -> (1,1) touches 0 model, wait let's set an exterior L-corner at (1,1) & (1,2) & (2,1):
  line[1 * w + 1] = 1; line[1 * w + 2] = 1; line[2 * w + 1] = 1;
  // Also an exterior corner touching 2 model pixels: add model at (0,1) and (1,0) -> WAIT test (1,1) touching >1 model vs 0 model:
  const protectedModel = model.slice();
  protectedModel[0 * w + 1] = 1;
  protectedModel[1 * w + 0] = 1;
  const protectedLine = line.slice();
  const removedProtected = cleanOutlineCorners(protectedLine, protectedModel, w, h);
  assert.equal(removedProtected, 0, 'Exterior L-corner touching >1 model pixel must stay protected');

  const removedUnprotected = cleanOutlineCorners(line, model, w, h);
  assert.equal(removedUnprotected, 1);
  assert.equal(line[1 * w + 1], 0);

  // squashStretchBuffer anchors sole row at anchorY with zero color blending & enforces clip bounds.
  const buf = new Uint32Array(16 * 16);
  const red = 0xd02020ff;
  for (let y = 6; y <= 12; y++) {
    for (let x = 6; x <= 9; x++) buf[y * 16 + x] = red;
  }
  const scaled = squashStretchBuffer(buf, 16, 16, 8, 12, 1.25, 0.75, { minX: 2, minY: 2, maxX: 13, maxY: 13 });
  for (const px of scaled) assert.ok(px === 0 || px === red, 'Zero blended intermediate colors');
  let maxY = -1;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (scaled[y * 16 + x]) maxY = y;
  assert.equal(maxY, 12, 'Bottom sole row must remain anchored at y=12');

  // 1px sole row survives aggressive vertical squash (sy = 0.49), and identity path filters partial alpha.
  const thinSole = new Uint32Array(8 * 8);
  thinSole[5 * 8 + 3] = red;
  thinSole[5 * 8 + 4] = red;
  const squashed = squashStretchBuffer(thinSole, 8, 8, 3, 5, 1, 0.49);
  assert.equal(squashed[5 * 8 + 3], red, '1px sole at anchorY must survive sy=0.49');

  const partial = new Uint32Array(4);
  partial[0] = (red & 0xffffff00) | 128;
  partial[1] = red;
  const filteredId = squashStretchBuffer(partial, 2, 2, 1, 1, 1, 1);
  assert.equal(filteredId[0], 0, 'Identity path must zero semi-transparent pixels');
  assert.equal(filteredId[1], red);
});

test('Phase 5.5: easeBackIn/Out and 2D slash squashStretch + afterimage keep [2..61] bounds, binary alpha & polish', () => {
  assert.equal(easeBackIn(0), 0);
  assert.equal(easeBackIn(1), 1);
  assert.ok(easeBackIn(0.4) < 0, 'BackIn dips negative on windup');
  assert.equal(easeBackOut(0), 0);
  assert.equal(easeBackOut(1), 1);
  assert.ok(easeBackOut(0.5) > 1, 'BackOut overshoots >1 on cleave snap');

  const withFx = buildStarterAsset('mannequin-64-4dir');
  const polishId = withFx.layers.find(l => l.name === 'polish')!.id;
  generateRigCycle(withFx, { cycle: 'slash', directions: ['right', 'down'], replaceFrames: true });

  const noFx = buildStarterAsset('mannequin-64-4dir');
  generateRigCycle(noFx, { cycle: 'slash', directions: ['right', 'down'], replaceFrames: true, afterimage: false, squashStretch: false });

  // Peak lunge frame (index 2) must differ from plain no-fx version and contain Bayer afterimage + strict bounds.
  const rightPeakWith = composite(withFx, withFx.frames[2].id).data;
  const rightPeakNo = composite(noFx, noFx.frames[2].id).data;
  assert.notDeepEqual(rightPeakWith, rightPeakNo);
  for (let i = 0; i < rightPeakWith.length; i++) {
    const a = rightPeakWith[i] & 255;
    assert.ok(a === 0 || a === 255, `Pixel ${i} must have strict binary alpha`);
  }

  for (const frame of withFx.frames) {
    const bounds = opaqueBounds(withFx, frame.id);
    assert.ok(bounds.minX >= 2 && bounds.maxX <= 61 && bounds.minY >= 2 && bounds.maxY <= 61,
      `Frame bounds [${bounds.minX},${bounds.minY}]..[${bounds.maxX},${bounds.maxY}] must stay inside [2..61]`);
    const polishData = celFor(withFx, polishId, frame.id)?.data;
    assert.ok(!polishData || polishData.every(px => (px & 255) === 0), 'Default generated polish remains blank');
  }

  const legs = withFx.layers.filter(l => l.name === 'near-leg' || l.name === 'far-leg');
  const guardLegBounds = opaqueBounds(withFx, withFx.frames[5].id, legs);
  assert.equal(guardLegBounds.maxY, rigGroundYForHeight(64));
});

test('Phase 5.5: paletteLock, thinOutline, measureLineRegularity & MCP get_pixels <-> draw_pixels roundtrip', async () => {
  // 1. createPaletteLock keeps transparent 0 intact & reports deduplicated changes.
  const lock = createPaletteLock(KNIGHT_20_PALETTE);
  assert.equal(lock.map(0), 0);
  const snapped = lock.map(parseHex('#ff8a31ff')!);
  assert.ok(KNIGHT_20_PALETTE.includes(snapped));
  assert.ok(lock.describeChanges().includes('→'));

  // 2. thinOutline peels 2px thick dark border to 1px while preserving isolated 2x2 dark eye and 1px inward line.
  const w = 10, h = 10;
  const img = new Uint32Array(w * h);
  const dark = 0x120022ff;
  const fill = 0xc3cbdbff;
  for (let y = 1; y <= 8; y++) for (let x = 1; x <= 8; x++) img[y * w + x] = fill;
  // 2px dark outer border
  for (let i = 1; i <= 8; i++) {
    img[1 * w + i] = dark; img[2 * w + i] = dark;
    img[7 * w + i] = dark; img[8 * w + i] = dark;
    img[i * w + 1] = dark; img[i * w + 2] = dark;
    img[i * w + 7] = dark; img[i * w + 8] = dark;
  }
  // Thin 1px inward crease extending from border (row 4, x=3..4) and detached 2x2 eye at (4..5, 4..5) -> keep separated at (5,5)
  img[4 * w + 3] = dark;
  const thinned = thinOutline(img, w, h, { maxOutlineLuma: 48, maxLayers: 2, preserveThinInward: true });
  assert.ok(thinned.thinnedPixels > 0);
  assert.equal(thinned.data[1 * w + 4], dark, 'Outer silhouette border preserved');
  assert.equal(thinned.data[2 * w + 4], fill, '2nd dark outline ring peeled to interior fill');
  assert.equal(thinned.data[4 * w + 3], dark, '1px inward filament protected');

  // 2b. thinOutline preserves a 1px T-shaped inward filament (stem + 3px crossbar) while still peeling a 3px solid border.
  const tW = 12, tH = 12;
  const tImg = new Uint32Array(tW * tH);
  for (let y = 1; y <= 10; y++) for (let x = 1; x <= 10; x++) tImg[y * tW + x] = fill;
  for (let i = 1; i <= 10; i++) {
    for (const d of [1, 2, 3, 8, 9, 10]) {
      tImg[d * tW + i] = dark;
      tImg[i * tW + d] = dark;
    }
  }
  // T-shaped filament anchored from top ring at (6, 4) -> crossbar (5..7, 5)
  tImg[4 * tW + 6] = dark;
  tImg[5 * tW + 5] = dark; tImg[5 * tW + 6] = dark; tImg[5 * tW + 7] = dark;
  const tOut = thinOutline(tImg, tW, tH, { maxOutlineLuma: 48, maxLayers: 2, preserveThinInward: true });
  assert.equal(tOut.data[2 * tW + 4], fill, '3px border peels on pass 1');
  assert.equal(tOut.data[3 * tW + 4], fill, '3px border peels to 1px on pass 2');
  assert.equal(tOut.data[4 * tW + 6], dark, 'T-stem stays intact');
  assert.equal(tOut.data[5 * tW + 5], dark);
  assert.equal(tOut.data[5 * tW + 6], dark);
  assert.equal(tOut.data[5 * tW + 7], dark);

  // 2c. thinOutline preserves a two-stem 1px U-loop branch on a 1px or 2px border while peeling adjacent 2nd ring.
  const uW = 10, uH = 10;
  const u1 = new Uint32Array(uW * uH);
  for (let y = 1; y <= 8; y++) for (let x = 1; x <= 8; x++) u1[y * uW + x] = fill;
  for (let i = 1; i <= 8; i++) {
    u1[1 * uW + i] = dark; u1[8 * uW + i] = dark;
    u1[i * uW + 1] = dark; u1[i * uW + 8] = dark;
  }
  u1[2 * uW + 3] = dark; u1[2 * uW + 5] = dark; // two stems attached to y=1 border
  for (let x = 2; x <= 6; x++) u1[3 * uW + x] = dark; // crossbar
  const u1Out = thinOutline(u1, uW, uH, { maxOutlineLuma: 48, maxLayers: 2, preserveThinInward: true });
  assert.equal(u1Out.thinnedPixels, 0, 'Two-stem U-loop on 1px border must stay untouched');

  const u2 = new Uint32Array(12 * 12);
  for (let y = 1; y <= 10; y++) for (let x = 1; x <= 10; x++) u2[y * 12 + x] = fill;
  for (let i = 1; i <= 10; i++) {
    u2[1 * 12 + i] = dark; u2[2 * 12 + i] = dark;
    u2[9 * 12 + i] = dark; u2[10 * 12 + i] = dark;
    u2[i * 12 + 1] = dark; u2[i * 12 + 2] = dark;
    u2[i * 12 + 9] = dark; u2[i * 12 + 10] = dark;
  }
  u2[3 * 12 + 4] = dark; u2[3 * 12 + 6] = dark; // two 1px stems anchored on ring-2
  for (let x = 3; x <= 7; x++) u2[4 * 12 + x] = dark; // crossbar
  const u2Out = thinOutline(u2, 12, 12, { maxOutlineLuma: 48, maxLayers: 2, preserveThinInward: true });
  assert.equal(u2Out.data[2 * 12 + 5], fill, 'Non-stem ring-2 pixels between stems still peel');
  assert.equal(u2Out.data[2 * 12 + 4], dark, 'Left stem anchor preserved');
  assert.equal(u2Out.data[2 * 12 + 6], dark, 'Right stem anchor preserved');
  assert.equal(u2Out.data[3 * 12 + 4], dark);
  assert.equal(u2Out.data[3 * 12 + 6], dark);
  assert.equal(u2Out.data[4 * 12 + 5], dark);

  // 3. measureLineRegularity distinguishes smooth diagonal from irregular 1-4-1 step & stays mirror-invariant.
  const cleanDiag = new Uint32Array(64);
  for (let i = 1; i <= 5; i++) cleanDiag[i * 8 + i] = dark;
  assert.equal(measureLineRegularity(cleanDiag, 8, 8).irregular, 0);

  const jag = new Uint32Array(12 * 8);
  jag[1 * 12 + 1] = dark;
  for (let x = 2; x <= 5; x++) jag[2 * 12 + x] = dark;
  jag[3 * 12 + 6] = dark;
  assert.ok(measureLineRegularity(jag, 12, 8).irregular >= 1);

  const asym = new Uint32Array(10 * 6);
  asym[1 * 10 + 1] = dark; asym[1 * 10 + 2] = dark;
  asym[2 * 10 + 3] = dark; asym[2 * 10 + 4] = dark; asym[2 * 10 + 5] = dark; asym[2 * 10 + 6] = dark;
  asym[2 * 10 + 7] = dark; asym[2 * 10 + 8] = dark; // 6-run middle; attach 1-run vs 2-run
  asym[3 * 10 + 2] = dark; asym[3 * 10 + 3] = dark; asym[3 * 10 + 4] = dark;
  asym[3 * 10 + 7] = dark;
  const asymFlipH = new Uint32Array(10 * 6);
  const asymFlipV = new Uint32Array(10 * 6);
  for (let y = 0; y < 6; y++) for (let x = 0; x < 10; x++) {
    asymFlipH[y * 10 + (9 - x)] = asym[y * 10 + x];
    asymFlipV[(5 - y) * 10 + x] = asym[y * 10 + x];
  }
  assert.deepEqual(measureLineRegularity(asymFlipH, 10, 6), measureLineRegularity(asym, 10, 6));
  assert.deepEqual(measureLineRegularity(asymFlipV, 10, 6), measureLineRegularity(asym, 10, 6));

  // 4. stripRowRulerPrefixes + drawSymbolGrid explicit '.': 'transparent' erase.
  assert.deepEqual(stripRowRulerPrefixes([' 0|..A', ' 1|AAA']), ['..A', 'AAA']);
  assert.deepEqual(stripRowRulerPrefixes(['-1|A', 'A', ' 2|B']), ['A', 'A', 'B']);
  const canvas = new Uint32Array(9).fill(0xffffffff);
  drawSymbolGrid(canvas, 3, 3, 0, 0, ['0|.A.', '1|AAA'], { '.': 'transparent', A: '#ff0000' });
  assert.equal(canvas[0], 0, "'.': 'transparent' must erase");
  assert.equal(canvas[1], 0xff0000ff);

  const pipeCanvas = new Uint32Array(6);
  const pipeRes = drawSymbolGrid(pipeCanvas, 3, 2, 0, 0, ['1|A', 'AAA'], { '1': '#ff0000', '|': '#00ff00', A: '#0000ff' });
  assert.equal(pipeRes.pixelsWritten, 6);
  assert.equal(pipeCanvas[0], 0xff0000ff);
  assert.equal(pipeCanvas[1], 0x00ff00ff);
  assert.equal(pipeCanvas[2], 0x0000ffff);

  // 5. Full MCP get_pixels -> draw_pixels roundtrip, >62 color guard & paletteLock.
  const root = mkdtempSync(join(tmpdir(), 'pxl-phase5_5-mcp-'));
  try {
    const engine = new WorkbenchEngine(root);
    const created = await engine.execute('create_project', { name: 'MCP 5.5', kitId: 'mannequin-64-4dir' });
    const projectId = created.data.projectId as string;

    const read = await engine.execute('get_pixels', { projectId, x: 20, y: 12, width: 24, height: 24 });
    const grid = read.data.grid as string;
    assert.ok(grid.includes('legend:') && grid.includes('rows:'));
    const rowsBlock = grid.split('rows:\n')[1].split('\n');
    const rowLines = rowsBlock.filter(line => /^\s*\d+\|/.test(line));
    assert.equal(rowLines.length, 24);

    // Copy y|-prefixed rows verbatim into draw_pixels on 'polish' with explicit transparent erasure & paletteLock.
    const drawn = await engine.execute('draw_pixels', {
      projectId,
      layer: 'polish',
      paletteLock: true,
      symbolGrid: {
        x: 20,
        y: 12,
        rows: [rowLines[0], '13|' + 'Z' + '.'.repeat(23)],
        legend: { ...(read.data.legend as Record<string, string>), '.': 'transparent', Z: '#ff8833' },
      },
    });
    assert.ok((drawn.data.pixelsWritten as number) > 0);
    assert.ok(typeof drawn.data.paletteLockChanges === 'string' && (drawn.data.paletteLockChanges as string).includes('→'));

    const doc = engine['store'].load(projectId, true);
    const polishLayer = doc.assets[0].layers.find(l => l.name === 'polish')!;
    const pxWritten = celFor(doc.assets[0], polishLayer.id, doc.assets[0].frames[0].id)!.data![13 * 64 + 20];
    assert.ok(doc.assets[0].palette.includes(pxWritten), 'paletteLock snapped pixel onto asset palette');

    // Too-many-colors (> 62) returns graceful hint instead of crashing.
    const many = await engine.execute('create_project', { name: 'Many Colors', w: 16, h: 16 });
    const manyId = many.data.projectId as string;
    const patches = Array.from({ length: PIXEL_GRID_LEGEND_CODES.length + 2 }, (_, idx) => ({
      x: idx % 16,
      y: Math.floor(idx / 16),
      color: pack((idx * 17) & 255, (idx * 31) & 255, (idx * 47 + 20) & 255),
    }));
    await engine.execute('draw_pixels', { projectId: manyId, pixels: patches });
    const overLimit = await engine.execute('get_pixels', { projectId: manyId });
    assert.equal(overLimit.data.tooManyColors, true);
    assert.equal(formatPixelGridRuler(new Img(16, 16), { x: 0, y: 0, w: 4, h: 4 })?.colorCount, 0);

    // Linked cel dedup: clean_mixels without thinOutline processes shared cel once across linked frames.
    const buildLinkedPair = async () => {
      const p = await engine.execute('create_project', { name: 'Linked Clean', w: 5, h: 5 });
      const pid = p.data.projectId as string;
      await engine.execute('draw_pixels', {
        projectId: pid,
        symbolGrid: {
          x: 0,
          y: 0,
          rows: ['SSSSS', 'SSBSS', 'SSCSS', 'SSDSS', 'SSSSS'],
          legend: { S: '#787878', B: '#707680', C: '#7c7482', D: '#6e7874' },
        },
      });
      await engine.execute('manage_frame', { projectId: pid, action: 'duplicate', mode: 'linked' });
      const d = engine['store'].load(pid, true);
      assert.equal(d.assets[0].frames.length, 2);
      return pid;
    };
    const pidSingle = await buildLinkedPair();
    const resSingle = await engine.execute('clean_mixels', { projectId: pidSingle, allFrames: false, passes: 1 });
    const pidAll = await buildLinkedPair();
    const resAll = await engine.execute('clean_mixels', { projectId: pidAll, allFrames: true, passes: 1 });
    assert.equal(resSingle.data.cleanedPixels, 2);
    assert.equal(resAll.data.cleanedPixels, resSingle.data.cleanedPixels);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
