import { dataArray, dataId, dataNumber, dataObject, dataUnique } from './util/data.ts';

/** Sounds are mono 16-bit PCM at one rate, so the preview, the package and Unity all read the same samples. */
export const soundRate = 44100;
export const soundLimits = { sounds: 128, cues: 256, takes: 8, seconds: 30, bytes: 44 + soundRate * 30 * 2, packageBytes: 32_000_000 } as const;

/** One event, optionally on one kind of ground or for one asset, and what it shows and plays. */
export interface Cue {
  event: string;
  /** Tile attribute `surface` under the feet. */
  surface?: string;
  /** Only when this asset raises the event. */
  assetId?: string;
  /** A `vfx` asset, played once. */
  effectId?: string;
  /** Takes: one is played each time, never the same twice running. */
  sounds: string[];
  gain: number;
  /** Largest random change of pitch, 0.05 = 5% up or down. */
  pitch: number;
}

const text = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4));

/** Samples of a WAV file. Throws unless it is mono 16-bit PCM at 44.1 kHz, 30 seconds at most. */
export function readWav(bytes: Uint8Array): Int16Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || text(bytes, 0) !== 'RIFF' || text(bytes, 8) !== 'WAVE') throw Error('Tệp không phải WAV.');
  let format = false;
  for (let at = 12; at + 8 <= bytes.length;) {
    const name = text(bytes, at), size = view.getUint32(at + 4, true), body = at + 8;
    if (body + size > bytes.length) throw Error('Tệp WAV bị cắt.');
    if (name === 'fmt ') {
      if (size < 16 || view.getUint16(body, true) !== 1 || view.getUint16(body + 2, true) !== 1 || view.getUint32(body + 4, true) !== soundRate || view.getUint16(body + 14, true) !== 16) {
        throw Error('Tiếng cần là WAV PCM 16-bit, một kênh, 44.100 Hz.');
      }
      format = true;
    } else if (name === 'data') {
      if (!format) throw Error('Tệp WAV thiếu thông tin định dạng.');
      if (!size || size % 2) throw Error('Tệp WAV không có mẫu âm thanh hợp lệ.');
      if (size > soundRate * soundLimits.seconds * 2) throw Error(`Mỗi tiếng dài tối đa ${soundLimits.seconds} giây.`);
      return Int16Array.from({ length: size / 2 }, (_, i) => view.getInt16(body + i * 2, true));
    }
    at = body + size + (size & 1);
  }
  throw Error('Tệp WAV không có dữ liệu âm thanh.');
}

/** The same samples behind a plain 44-byte header: tags and other chunks are dropped, so equal sounds have equal files. */
export function writeWav(samples: Int16Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(44 + samples.length * 2), view = new DataView(out.buffer);
  const word = (at: number, value: string) => out.set([...value].map(c => c.charCodeAt(0)), at);
  word(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); word(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, soundRate, true);
  view.setUint32(28, soundRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, 'data'); view.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => view.setInt16(44 + i * 2, v, true));
  return out;
}

const cueName = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim() || value.length > 128 || /\p{Cc}/u.test(value)) throw Error(`${label} cần 1 đến 128 ký tự, không có khoảng trắng ở hai đầu.`);
  return value;
};

export const cueKey = (cue: Pick<Cue, 'event' | 'surface' | 'assetId'>) => JSON.stringify([cue.event, cue.surface ?? null, cue.assetId ?? null]);

/** When a row applies. Absent fields mean "any"; null is refused, so a careless request cannot reach the general row. */
export function readCuePlace(v: Record<string, unknown>, assetId: (raw: unknown) => string): Pick<Cue, 'event' | 'surface' | 'assetId'> {
  return { event: cueName(v.event, 'Tên sự kiện'),
    ...(Object.hasOwn(v, 'surface') && { surface: cueName(v.surface, 'Mặt đất') }),
    ...(Object.hasOwn(v, 'assetId') && { assetId: assetId(v.assetId) }) };
}

export function readCues(value: unknown, assetId: (raw: unknown) => string, sounds: ReadonlyMap<string, { loop: boolean }>): Cue[] {
  const cues = dataArray(value, 0, soundLimits.cues, 'Bảng nối').map((raw): Cue => {
    const extra = raw && typeof raw === 'object' ? ['surface', 'assetId', 'effectId'].filter(key => Object.hasOwn(raw, key)) : [];
    const v = dataObject(raw, ['event', 'sounds', 'gain', 'pitch', ...extra], 'Dòng nối');
    const takes = dataUnique(dataArray(v.sounds, 0, soundLimits.takes, 'Tiếng của sự kiện').map(id => dataId(id, 'ID tiếng')), 'Tiếng của sự kiện');
    for (const id of takes) if (!sounds.has(id)) throw Error(`Tiếng “${id}” còn được bảng nối dùng hoặc không tồn tại.`);
    if (takes.length > 1 && takes.some(id => sounds.get(id)!.loop)) throw Error('Tiếng lặp liền phải đứng một mình trong dòng nối.');
    if (!takes.length && !Object.hasOwn(v, 'effectId')) throw Error('Dòng nối cần ít nhất một tiếng hoặc một hiệu ứng.');
    return { ...readCuePlace(v, assetId),
      ...(Object.hasOwn(v, 'effectId') && { effectId: assetId(v.effectId) }),
      sounds: takes, gain: dataNumber(v.gain, 0, 1, 'Âm lượng'), pitch: dataNumber(v.pitch, 0, .5, 'Độ lệch cao độ') };
  });
  dataUnique(cues.map(cueKey), 'Bảng nối');
  return cues;
}

/** The most exact row wins: asset and surface, then asset, then surface, then the event alone. */
export function findCue<T extends Pick<Cue, 'event' | 'surface' | 'assetId'>>(cues: readonly T[], event: string, surface?: string, assetId?: string): T | undefined {
  let best: T | undefined, score = -1;
  for (const cue of cues) {
    if (cue.event !== event || (cue.assetId !== undefined && cue.assetId !== assetId) || (cue.surface !== undefined && cue.surface !== surface)) continue;
    const exact = (cue.assetId !== undefined ? 2 : 0) + (cue.surface !== undefined ? 1 : 0);
    if (exact > score) { best = cue; score = exact; }
  }
  return best;
}

/** Event names passed by a clip between two clock times, `from` included and `to` not, in order. A looping clip raises them again on every pass. */
export function eventsBetween(steps: readonly { ms: number; events: readonly string[] }[], from: number, to: number, loop: boolean): string[] {
  const total = steps.reduce((sum, step) => sum + step.ms, 0), out: string[] = [];
  if (!(total > 0) || !(to > from)) return out;
  for (let pass = loop ? Math.floor(from / total) : 0; pass * total < to && (loop || pass === 0); pass++) {
    let at = pass * total;
    for (const step of steps) { if (at >= from && at < to) out.push(...step.events); at += step.ms; }
  }
  return out;
}

/** Index of the next take; `roll` is 0..1. Never `last` again while there is another. */
export function nextTake(count: number, last: number, roll: number): number {
  if (count < 2 || last < 0 || last >= count) return Math.min(count - 1, Math.floor(roll * count));
  const pick = Math.min(count - 2, Math.floor(roll * (count - 1)));
  return pick < last ? pick : pick + 1;
}

