const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Strongest first: sentences, then items of a line, then their parts. */
const JOINTS = [/(\n|(?<=[.!?]) )/, /( · | \| )/, /( — |: |; )/, /( → |, | \/ | \(|\))/];

/** Looks a text up: whole, then as a sentence with values in it, then part by part. Unknown text comes back unchanged. */
export function translator(words: Readonly<Record<string, string>>): (text: string) => string {
  const exact = new Map(Object.entries(words)), seen = new Map<string, string>();
  const patterns = Object.entries(words).filter(([vi]) => /\{\d+\}/.test(vi) && /\p{L}{2}/u.test(vi.replace(/\{\d+\}/g, ''))).map(([vi, en]) => ({
    // The longest fixed piece is a quick test before the expression runs.
    hint: vi.split(/\{\d+\}/).reduce((a, b) => b.length > a.length ? b : a, ''), en, weight: vi.replace(/\{\d+\}/g, '').length,
    match: new RegExp(`^${vi.split(/(\{\d+\})/).map(p => /^\{\d+\}$/.test(p) ? '([\\s\\S]*?)' : escape(p)).join('')}$`),
  })).sort((a, b) => b.weight - a.weight);
  const find = (text: string, depth: number): string | undefined => {
    const whole = exact.get(text);
    if (whole !== undefined) return whole;
    const counted = /^(\d+) (layer|frame|clip|asset|tag|lần)$/.exec(text);
    if (counted) return counted[2] === 'lần' ? `${counted[1]}×` : counted[1] === '1' ? text : `${text}s`;
    if (depth > 5) return undefined;
    // A short pattern such as "{0} of {1}" fits too much, so it waits until the joints have been tried.
    const sentence = inserted(text, depth, true);
    if (sentence !== undefined) return sentence;
    // "Pencil (p)", "Map · 14×10", "A: 2 frames | B: none": the code joins short texts, so each side is looked up by itself.
    for (const mark of JOINTS) {
      const parts = text.split(mark);
      if (parts.length < 2) continue;
      let hit = false;
      const out = parts.map((part, i) => { const found = i % 2 || !part.trim() ? undefined : find(clean(part), depth + 1); hit ||= found !== undefined; return found ?? part; });
      if (hit) return out.join('');
    }
    return inserted(text, depth, false);
  };
  const inserted = (text: string, depth: number, strong: boolean): string | undefined => {
    for (const { hint, match, en, weight } of patterns) {
      if (strong ? weight < 8 : weight >= 8) continue;
      if (!text.includes(hint)) continue;
      const found = match.exec(text);
      if (found) return en.replace(/\{(\d+)\}/g, (_, n) => { const value = found[Number(n) + 1] ?? ''; return spaced(value, depth + 1); });
    }
    return undefined;
  };
  const spaced = (text: string, depth: number): string => {
    const [, before, body, after] = /^([\s·]*)([\s\S]*?)([\s·]*)$/.exec(text)!, inner = clean(body);
    if (!inner) return text;
    const whole = exact.get(clean(text)), found = whole === undefined ? find(inner, depth) : undefined;
    if (whole !== undefined) return `${/^\s*/.exec(text)![0]}${whole}${/\s*$/.exec(text)![0]}`;
    return found ? before + found + after : text;
  };
  return text => {
    let out = seen.get(text);
    if (out === undefined) {
      out = text.split('\n').length > 1 && !exact.has(clean(text)) && !patterns.some(p => p.match.test(clean(text)))
        ? text.split('\n').map(line => spaced(line, 0)).join('\n') : spaced(text, 0);
      if (seen.size > 4000) seen.clear();
      seen.set(text, out);
    }
    return out;
  };
}
