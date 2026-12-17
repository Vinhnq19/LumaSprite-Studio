import { Img } from './raster.ts';
import { newAsset, newLayer, celFor, type PixelAsset } from './pixel/model.ts';
import { MISTFEN_PALETTE } from './mistfen-palette.ts';
export const housePalette: Record<string, number> = {
  ...MISTFEN_PALETTE,
  H: 0xffefaeff,
  G: 0xffc45aff,
  F: 0xd88638ff,
  E: 0x995233ff,
  m: 0x594732ff,
  n: 0x937246ff,
  o: 0xc59f61ff,
  i: 0xe2c487ff,
  j: 0x19232eff,
};
const P = housePalette;
export function grid(img: Img, x: number, y: number, rows: string) {
  rows
    .trim()
    .split(/\s+/)
    .forEach((line, v) =>
      [...line].forEach((key, u) => {
        if (key === '.') return;
        if (!P[key] || x + u < 0 || x + u >= img.w || y + v < 0 || y + v >= img.h) throw Error('Mistfen grid: ' + key);
        img.set(x + u, y + v, P[key]);
      }),
    );
}
export function block(img: Img, x: number, y: number, row: string, h: number) {
  grid(img, x, y, Array(h).fill(row).join(' '));
}

export const mistfenProps = ['door', 'chest', 'lamp', 'barrel', 'sign', 'bush', 'tree'] as const;
export function buildMistfenProp(wanted: string): PixelAsset {
  let result: PixelAsset | undefined;
  function prop(
    key: string,
    title: string,
    w: number,
    h: number,
    layers: string[],
    states: string[],
    draw: (layers: Img[], frame: number) => void,
  ) {
    if (key !== wanted) return;
    const a = newAsset(title, w, h);
    a.layers = layers.map((n) => newLayer(n));
    a.frames = states.map(() => ({ id: crypto.randomUUID(), duration: 140 }));
    a.palette = Object.values(P);
    a.frames.forEach((frame, i) => {
      const imgs = layers.map(() => new Img(w, h));
      draw(imgs, i);
      imgs.forEach((im, l) => celFor(a, a.layers[l].id, frame.id, true)!.data!.set(im.data));
      const name = states[i];
      if (!i || states[i - 1] !== name)
        a.tags.push({
          id: crypto.randomUUID(),
          name,
          from: frame.id,
          to: a.frames[states.lastIndexOf(name)].id,
          direction: 'forward',
          loop: name === 'on',
        });
    });
    a.metadata.pivot = { x: 0.5, y: 1 };
    const transition: Record<string, string> =
      key === 'door'
        ? { closed: 'opening', opening: 'open', open: 'closing', closing: 'closed' }
        : key === 'chest'
          ? { closed: 'opening', opening: 'full', full: 'empty' }
          : key === 'lamp'
            ? { off: 'on', on: 'off' }
            : {};
    if (key === 'door') a.tags.push({ ...a.tags[1], id: crypto.randomUUID(), name: 'closing', direction: 'reverse' });
    a.metadata.states = a.tags.map((tag) => {
      const next = a.tags.find((t) => t.name === transition[tag.name]);
      return {
        tagId: tag.id,
        collision: key === 'barrel' ? { x: 0, y: 0, w, h: 2 } : null,
        ...(['door', 'chest', 'lamp', 'sign'].includes(key) ? { interaction: { x: -4, y: 0, w: w + 8, h: h + 1 } } : {}),
        ...(next ? { next: next.id, trigger: tag.name.endsWith('ing') ? ('end' as const) : ('press' as const) } : {}),
      };
    });
    result = a;
  }
  prop(
    'door',
    'Cửa',
    32,
    64,
    ['Khoang cửa', 'Cánh ván', 'Bản lề và vòng kéo'],
    ['closed', 'opening', 'open'],
    ([back, leaf, iron], i) => {
      block(back, 0, 0, 'K' + 'j'.repeat(30) + 'K', 64);
      block(back, 0, 58, 'K' + '5'.repeat(30) + 'K', 5);
      block(back, 0, 63, 'K'.repeat(32), 1);
      const w = [32, 17, 4][i];
      block(leaf, 0, 0, 'K' + ['877766877766877766877766877765', '876876876876765', '76'][i] + 'K', 64);
      for (const y of [0, 63]) block(leaf, 0, y, 'K'.repeat(w), 1);
      if (i < 2) {
        grid(leaf, 3, 16, '6 6 6 6 6 5 5 6 6');
        grid(leaf, 9, 39, '6 6 65 655 656 66');
        grid(leaf, w - 5, 10, '5 5 6 6 6 6');
        grid(iron, w - 8, 28, '..KKK.. .K786K. .K55KK. K88765K K7KKK5K K6KKK5K .K555K. ..KKK..');
      }
      for (const y of [7, 52]) {
        const n = [22, 12, 4][i];
        block(iron, 0, y, 'K'.repeat(n), 5);
        block(iron, 1, y + 1, '6'.repeat(n - 2), 1);
        block(iron, 1, y + 2, '5'.repeat(n - 2), 2);
        grid(iron, 1, y + 2, '8');
        grid(iron, n - 3, y + 2, '8');
      }
    },
  );
  prop(
    'chest',
    'Rương',
    32,
    32,
    ['Thân', 'Nắp', 'Vàng', 'Khóa'],
    ['closed', 'opening', 'full', 'empty'],
    ([body, lid, loot, lock], i) => {
      block(body, 1, 16, 'K55KnooonnnnmmnnnnnmmnnnnnK55K', 16);
      for (const y of [16, 28])
        grid(body, 1, y, 'K'.repeat(30) + ' ' + '6'.repeat(30) + ' ' + '5'.repeat(30) + ' ' + 'K'.repeat(30));
      grid(body, 2, 21, '8 5 5 5 8');
      grid(body, 29, 21, '8 5 5 5 8');
      if (i) {
        block(body, 5, 15, 'K' + 'j'.repeat(20) + 'K', 5);
        if (i === 2)
          grid(
            loot,
            7,
            12,
            `........HHGG...... .....HGGFFGHGG.... ..HGFGFHGHGFFGHG.. .HFFGGFGGFFGFGGFG. GGGGFFGGHGGFFGGGFF FFFFFFGGFFGGGGFFFF`,
          );
      }
      const y = [6, 3, 0, 0][i];
      block(lid, 2, y, 'K765K' + (i ? 'j' : 'o').repeat(18) + 'K765K', 16 - y);
      grid(lid, 2, y, ['K', '7', '6', '5'].map((c) => c.repeat(28)).join(' '));
      if (!i) block(lid, 7, 12, 'n'.repeat(18), 4);
      for (const x of [3, 26]) grid(lid, x, y + 2, '85 65 55 85');
      grid(lock, 13, i ? 18 : 14, 'KKKKKK KiiooK KoKKnK KoKKnK KnKKmK KnnmmK KKKKKK');
    },
  );
  prop('lamp', 'Đèn cột', 16, 48, ['Cọc', 'Khung đèn', 'Lửa'], ['off', 'on', 'on', 'on'], ([post, cage, fire], i) => {
    block(post, 0, 1, 'K765K', 47);
    grid(post, 0, 0, 'KKKKKKKKKKKKKK K888888777776K K777766666655K KKKKKKKKKKKKKK ....K65K..K5K ....K5K...K5K ....KK....KKK');
    grid(post, 0, 42, 'K555K K787K K666K K555K');
    grid(
      cage,
      5,
      7,
      `.....K..... ....K6K.... ...K765K... ..K76555K.. .Kiiiooo5K. KKKKKKKKKKK
 .K6EEEEE5K. .K6EEEEE5K. .K6EEEEE5K. .K6EEEEE5K. .K6EEEEE5K. .K6EEEEE5K. .K6EEEEE5K.
 KKKKKKKKKKK .K7666655K. ..KKKKKKK..`,
    );
    if (i)
      grid(
        fire,
        8,
        13,
        [
          '',
          '..G.. ..HG. .HHG. GHHHG GHHHG GHHGG FGGGF',
          '...G. ..G.. .GH.. .HHG. GHHHG GHHHG FGGGF',
          '..... .G... .HG.. .HHG. GHHHG GGHGG FGGGF',
        ][i],
      );
  });
  prop('barrel', 'Thùng gỗ', 24, 24, ['Ván', 'Đai sắt'], ['idle'], ([body, hoops]) => {
    block(body, 2, 0, 'KioomioonmonnmmnnmmK', 24);
    block(body, 1, 5, 'Kon', 14);
    block(body, 20, 5, 'mmK', 14);
    for (const y of [0, 21]) grid(body, 2, y, 'KKKKKKKKKKKKKKKKKKKK oooonnnnooonnnnnnnmm KKKKKKKKKKKKKKKKKKKK');
    for (const y of [4, 16])
      grid(hoops, 1, y, 'KKKKKKKKKKKKKKKKKKKKKK K88887788777667776555K K66766566665555555555K KKKKKKKKKKKKKKKKKKKKKK');
  });
  prop('sign', 'Biển chỉ đường', 24, 32, ['Cọc', 'Mũi tên'], ['idle'], ([post, arrow]) => {
    block(post, 8, 0, 'K8765K', 32);
    grid(post, 8, 0, 'KKKKKK K8887K');
    grid(
      arrow,
      0,
      3,
      `.................K .....KK..........K7K KKKKKKKKKKKKKKKKKK87K
 K88888888877788887776K K776777777766777776666K K767K777777777667776665K
 K766677776667777666665K K76666666666666666665K K666K666666655556665K K555555555555555555K KKKKKKKKKKKKKKKKK5K .................K`,
    );
    grid(arrow, 7, 5, '.......m .......om iiiiiiiioom oooooooonnnm mmmmmmmnom .......nm .......m');
  });
  const leaf = `......KKKK.... ....KK4433KK.. ..KK44333332K. .K43323322332K K433223321222K
K332213221121K K221112211.21K K21K.K21K..21K K21..K21...11. .21..K1....1.. .1....1.......`;
  const rush = `...44........... ...34...44..... .4.33...34...4. .3432..432..43.
..332..332.432. ..332.432.432.. ...322332332.. .4.32232232.34. .343222223.43.. ..3322222132... ...32211222.... ....211111.....`;
  prop('bush', 'Bụi ven đầm', 32, 16, ['Tán sau', 'Tán trước'], ['round', 'reeds'], ([back, front], i) => {
    for (const x of [0, 8, 16]) grid(x === 8 ? back : front, x, x === 8 ? 0 : 4, i ? rush : leaf);
    if (!i) grid(front, 6, 5, leaf);
  });
  prop('tree', 'Liễu đầm lầy', 64, 96, ['Cành xa', 'Thân và rễ', 'Lá rủ'], ['idle'], ([back, trunk, crown]) => {
    // Hand placed cross sections, top to foot.
    const stem = (dest: Img, y: number, profile: number[], slice: string) => {
      profile.forEach((x, k) => block(dest, x, y + k * 2, slice, 2));
    };
    stem(back, 10, [17, 16, 15, 14, 13, 13, 13, 14, 15, 16, 18, 20, 22, 24, 25, 26, 26, 26, 25, 25, 24, 24], 'KedcbK');
    stem(back, 5, [41, 42, 42, 41, 40, 38, 36, 35, 35, 34, 34, 33, 33, 32, 32, 31, 31, 30, 29, 28], 'KedcbK');
    stem(back, 30, [52, 50, 48, 46, 45, 44, 43, 42, 40, 38, 36, 34, 32, 31, 30, 29, 28, 27], 'KedcbbK');
    stem(back, 39, [5, 6, 8, 10, 12, 13, 14, 16, 18, 20, 22, 23, 24, 24], 'KedcbK');
    stem(
      trunk,
      35,
      [26, 25, 24, 23, 22, 21, 21, 20, 20, 20, 21, 22, 23, 24, 25, 26, 26, 27, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16],
      'KeddccbcbbbaK',
    );
    stem(trunk, 62, [34, 35, 36, 36, 37, 37, 36, 35, 34, 34, 35, 36, 37, 39, 41, 43, 46], 'KcbbbaK');
    stem(trunk, 78, [22, 20, 18, 16, 14, 12, 9, 6, 3], 'KedccbbbaK');
    stem(trunk, 82, [27, 27, 26, 25, 24, 23, 22], 'KedcbbbaK');
    stem(trunk, 84, [29, 30, 31, 33, 35, 37], 'KedccbbbaK');
    grid(trunk, 24, 49, '..ee. .edce edcbe dcbbe dcbbe .dbbe .edd. ..ed. ...d.');
    for (const [x, y, n] of [
      [2, 13, 18],
      [13, 6, 12],
      [24, 11, 10],
      [33, 0, 14],
      [43, 3, 15],
      [50, 23, 21],
      [40, 25, 9],
      [0, 36, 16],
      [11, 40, 14],
      [22, 29, 7],
    ]) {
      for (const [u, h] of [
        [1, n],
        [5, n + 5],
        [11, n - 3],
      ]) {
        block(crown, x + u, y + 5, '32', h);
        grid(crown, x + u, y + h + 5, '21 1');
      }
      grid(crown, x, y, leaf);
    }
  });

  if (!result) throw Error('Unknown Mistfen prop: ' + wanted);
  return result;
}
