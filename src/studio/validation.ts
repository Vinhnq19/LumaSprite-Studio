import type { AssetMetadata } from './types.ts';
const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
export function validateMetadata(metadata: Record<string, AssetMetadata>): void {
  if (!object(metadata)) throw new Error('Metadata cần là một object.');
  for (const value of Object.values(metadata)) {
    if (!object(value) || Object.keys(value).some((k) => !['pivot', 'hitbox', 'events', 'states'].includes(k)))
      throw new Error('Metadata hỗ trợ pivot, hitbox, events và states.');
    if (value.states !== undefined) {
      const ids = new Set<string>();
      if (!Array.isArray(value.states) || value.states.length > 600) throw Error('Danh sách trạng thái không hợp lệ.');
      for (const s of value.states) {
        if (
          !object(s) ||
          Object.keys(s).some((k) => !['tagId', 'next', 'trigger', 'interaction', 'collision'].includes(k)) ||
          typeof s.tagId !== 'string' ||
          !s.tagId ||
          ids.has(s.tagId) ||
          ((s.next !== undefined || s.trigger !== undefined) &&
            (!s.next || typeof s.next !== 'string' || !['press', 'end'].includes(s.trigger ?? '')))
        )
          throw Error('Trạng thái cần tag duy nhất và chuyển tiếp hợp lệ.');
        ids.add(s.tagId);
        for (const box of [s.interaction, s.collision ?? undefined]) {
          if (box === undefined) continue;
          if (
            !object(box) ||
            ![box.x, box.y, box.w, box.h].every((n) => Number.isInteger(n) && Math.abs(n) <= 8192) ||
            box.w <= 0 ||
            box.h <= 0
          )
            throw Error('Vùng trạng thái cần x, y, rộng và cao nguyên, kích thước dương.');
        }
      }
    }
    if (
      value.pivot &&
      (!object(value.pivot) || ![value.pivot.x, value.pivot.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
    )
      throw new Error('Pivot x/y nằm trong 0–1.');
    if (
      value.hitbox &&
      (!object(value.hitbox) ||
        ![value.hitbox.x, value.hitbox.y, value.hitbox.w, value.hitbox.h].every(Number.isFinite) ||
        value.hitbox.w <= 0 ||
        value.hitbox.h <= 0)
    )
      throw new Error('Hitbox cần x/y/w/h hữu hạn, w/h > 0.');
    if (
      value.events &&
      (!Array.isArray(value.events) ||
        value.events.length > 600 ||
        value.events.some(
          (e) =>
            !object(e) ||
            !Number.isInteger(e.frame) ||
            e.frame < 0 ||
            e.frame > 599 ||
            typeof e.name !== 'string' ||
            !e.name.trim() ||
            e.name.length > 128,
        ))
    )
      throw new Error('Event cần frame 0–599 và tên không rỗng.');
  }
}
