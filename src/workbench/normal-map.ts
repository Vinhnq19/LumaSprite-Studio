import { Img, luma8, pack } from '../studio/raster.ts';

type NormalMapOptions = { strength?: number; convention?: 'opengl' | 'directx'; reliefWeight?: number };

export function generateNormalMapFromLayers(
  layers: readonly Uint32Array[], w: number, h: number, options: NormalMapOptions = {},
): Uint32Array {
  const { strength = 1.5, convention = 'opengl', reliefWeight = 0.35 } = options;
  const output = new Img(w, h).data;
  const owner = new Int32Array(output.length).fill(-1);
  for (let index = 0; index < layers.length; index++) {
    const layer = layers[index];
    if (layer.length !== output.length) continue;
    for (let i = 0; i < layer.length; i++) {
      if ((layer[i] & 255) >= 128) owner[i] = index;
    }
  }

  for (let i = 0; i < output.length; i++) {
    if (owner[i] === -1) continue;
    const layer = layers[owner[i]];
    const x = i % w, y = Math.floor(i / w);
    const centerLuma = luma8(layer[i]);
    let bx = 0, by = 0, lx = 0, ly = 0;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const sx = x + ox, sy = y + oy;
        if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue;
        const px = layer[sy * w + sx];
        if ((px & 255) < 128) continue;
        const kx = ox * (oy === 0 ? 2 : 1), ky = oy * (ox === 0 ? 2 : 1);
        bx += kx;
        by += ky;
        // Missing samples have zero occupancy and the center's luminance (zero relief delta).
        const delta = (luma8(px) - centerLuma) / 255;
        lx += kx * delta;
        ly += ky * delta;
      }
    }
    // Divide the Sobel sums by the weight of one side of the kernel.
    const dx = -(bx + reliefWeight * lx) * strength / 4;
    const dy = -(by + reliefWeight * ly) * strength / 4;
    const length = Math.hypot(dx, dy, 1);
    const nx = dx / length, ny = (convention === 'opengl' ? -dy : dy) / length;
    output[i] = pack(
      Math.round((nx * 0.5 + 0.5) * 255),
      Math.round((ny * 0.5 + 0.5) * 255),
      Math.round((0.5 / length + 0.5) * 255),
    );
  }
  return output;
}

export function generateNormalMap(data: Uint32Array, w: number, h: number, options: NormalMapOptions = {}): Uint32Array {
  return generateNormalMapFromLayers([data], w, h, options);
}
