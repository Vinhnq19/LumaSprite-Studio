// Mistfen night colours (T16D, approved by the owner in the step 2 review). Every colour is pulled toward a cold
// dark blue; only the light ramp of windows and lamps (H, G, F, E) and the
// glass of the ferryman's hand lamp (T16E) keep their colour. Brass highlights darken.
import { channels, pack } from '../src/studio/raster.ts';
import { housePalette } from '../src/studio/mistfen-props.ts';

const NIGHT_BASE = [10, 18, 34], KEEP = 0.45;
const LIGHTS = new Set([...['H', 'G', 'F', 'E'].map(k => housePalette[k]), 0xe0a040ff, 0xf4d27aff]);
export const isWarm = (p: number) => LIGHTS.has(p);
export function nightColour(p: number): number {
  if ((p & 255) === 0 || isWarm(p)) return p;
  const c = channels(p);
  return pack(...(NIGHT_BASE.map((base, i) => Math.round(c[i] * KEEP + base * (1 - KEEP))) as [number, number, number]), c[3]);
}
