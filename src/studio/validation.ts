import { actorActions, type AssetMetadata } from './types.ts';
const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const px = (value: unknown, min = -8192, max = 8192): value is number => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const onlyKeys = (value: object, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
const optionalTrueFalse = (value: unknown) => value === undefined || typeof value === 'boolean';
/** Points, boxes and actions. Whether their frames and tags exist is checked with the asset, in validateAsset. */
function validateFrameData({ points, boxes, actions }: AssetMetadata): void {
  const unique = (keys: string[], label: string) => { if (new Set(keys).size !== keys.length) throw Error(`${label} bị trùng trong cùng một khung.`); };
  if (points !== undefined) {
    if (!Array.isArray(points) || !points.length || points.length > 4800 || points.some(p => !object(p) || !onlyKeys(p, ['frameId', 'name', 'x', 'y', 'front', 'contact']) ||
      typeof p.frameId !== 'string' || typeof p.name !== 'string' || !/^[A-Za-z][\w-]{0,31}$/.test(p.name) || !px(p.x) || !px(p.y) || !optionalTrueFalse(p.front) || !optionalTrueFalse(p.contact)))
      throw Error('Điểm cần frameId, tên (chữ cái đầu, tối đa 32 ký tự) và x, y nguyên.');
    unique(points.map(p => `${p.frameId}:${p.name}`), 'Tên điểm');
  }
  if (boxes !== undefined) {
    if (!Array.isArray(boxes) || !boxes.length || boxes.length > 1200 || boxes.some(b => !object(b) || !onlyKeys(b, ['frameId', 'kind', 'x', 'y', 'w', 'h']) ||
      typeof b.frameId !== 'string' || !['hurt', 'hit'].includes(b.kind) || !px(b.x) || !px(b.y) || !px(b.w, 1) || !px(b.h, 1)))
      throw Error('Hộp theo khung cần frameId, loại hurt hoặc hit, x, y, rộng và cao nguyên, kích thước dương.');
    unique(boxes.map(b => `${b.frameId}:${b.kind}`), 'Loại hộp');
  }
  if (actions !== undefined) {
    if (!Array.isArray(actions) || !actions.length || actions.some(a => !object(a) || !onlyKeys(a, ['action', 'tagId', 'travelPx', 'steps']) ||
      !actorActions.includes(a.action) || typeof a.tagId !== 'string' || !a.tagId || (a.travelPx !== undefined && !px(a.travelPx, 0)) ||
      (a.steps !== undefined && (a.travelPx !== undefined || !Array.isArray(a.steps) || !a.steps.length || a.steps.length > 600 ||
        a.steps.some(s => !object(s) || !onlyKeys(s, ['frameId', 'px']) || typeof s.frameId !== 'string' || !px(s.px, 0))))))
      throw Error('Hành động cần tên trong danh sách, tag, và travelPx hoặc steps (chỉ một trong hai), số nguyên không âm.');
    if (new Set(actions.map(a => a.action)).size !== actions.length) throw Error('Mỗi hành động chỉ gắn với một tag.');
    for (const a of actions) if (a.steps) unique(a.steps.map(s => s.frameId), 'Quãng đường');
  }
}
/** Borders against the canvas and glyph frames against the asset are checked in validateAsset. */
function validateInterface({ slice, font }: AssetMetadata): void {
  if (slice !== undefined && (!object(slice) || !onlyKeys(slice, ['left', 'right', 'top', 'bottom']) ||
    ![slice.left, slice.right, slice.top, slice.bottom].every(n => px(n, 0)) || !(slice.left || slice.right || slice.top || slice.bottom)))
    throw Error('Lề 9 mảnh cần trái, phải, trên, dưới là số nguyên không âm, ít nhất một lề khác 0.');
  if (font === undefined) return;
  if (slice !== undefined) throw Error('Một asset là khung co giãn hoặc phông chữ, không thể là cả hai.');
  if (!object(font) || !onlyKeys(font, ['lineHeight', 'baseline', 'glyphs']) || !px(font.lineHeight, 1, 512) || !px(font.baseline, 0) ||
    !Array.isArray(font.glyphs) || !font.glyphs.length || font.glyphs.length > 600 ||
    font.glyphs.some(g => !object(g) || !onlyKeys(g, ['frameId', 'char', 'advance']) || typeof g.frameId !== 'string' || !px(g.advance, 0, 512) ||
      typeof g.char !== 'string' || [...g.char].length !== 1 || g.char !== g.char.normalize('NFC') || /[\p{C}\p{M}]/u.test(g.char)))
    throw Error('Phông cần khoảng cách dòng, hàng chân chữ và danh sách chữ, mỗi chữ một ký tự dựng sẵn (NFC) với bề rộng nguyên.');
  if (new Set(font.glyphs.map(g => g.char)).size !== font.glyphs.length) throw Error('Một ký tự chỉ có một khung trong phông.');
  if (new Set(font.glyphs.map(g => g.frameId)).size !== font.glyphs.length) throw Error('Một khung chỉ vẽ một ký tự của phông.');
}
export function validateMetadata(metadata: Record<string, AssetMetadata>): void {
  if (!object(metadata)) throw new Error('Metadata cần là một object.');
  for (const value of Object.values(metadata)) {
    if (!object(value) || Object.keys(value).some((k) => !['pivot', 'hitbox', 'events', 'states', 'points', 'boxes', 'actions', 'slice', 'font'].includes(k)))
      throw new Error('Metadata hỗ trợ pivot, hitbox, events, states, points, boxes, actions, slice và font.');
    validateFrameData(value);
    validateInterface(value);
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
