// Collects the Vietnamese text of the Studio from its source, so studio/i18n/en.json can be checked against it.
//   node scripts/studio-words.ts          prints the texts that still have no English, as JSON
import { readFileSync, readdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseAst } from 'rollup/parseAst';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const VIETNAMESE = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/i;
/** Vietnamese without marks, seen in the Studio. */
const PLAIN = /\b(Xem|Theo|Cao|Trong|Trang|Nhanh|Thao|Tay|Chia|Sau|Phim|Trung|Khung|Khung hình|Sao|Nay|Cho|Hai|Ba|Nam|Trang thai|khung|trong|sau|theo|cho|hai|ba|chia|xem|ra|cao|khung)\b/;
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', '#39': "'" };
export const tidy = (text: string): string => text.replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, n) => ENTITY[n]).replace(/\s+/g, ' ').trim();

/** A literal, a template or a chain of + as one text; every inserted value becomes {0}, {1}... */
type Node = any;
type Parts = (string | null)[];
function flatten(node: Node): Parts | null {
  if (node.type === 'Literal') return typeof node.value === 'string' ? [node.value] : null;
  if (node.type === 'TemplateLiteral') return node.quasis.flatMap((q: Node, i: number) => i ? [null, q.value.cooked] : [q.value.cooked]);
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const a = flatten(node.left), b = flatten(node.right);
    if (!a && !b) return null;
    return [...(a ?? [null]), ...(b ?? [null])];
  }
  return null;
}
/** Markup is cut into its texts and the attributes a person reads. */
function pieces(parts: Parts): string[] {
  const joined = parts.map(p => p ?? '\u0001').join('');
  const out: string[] = [];
  const markup = joined.replace(/<(style|script)\b[\s\S]*?<\/\1>/g, '\u0002');
  for (const m of markup.matchAll(/\b(?:title|aria-label|placeholder|alt|label)=(?:"([^"]*)"|'([^']*)')/g)) out.push(m[1] ?? m[2]);
  out.push(...(/<\/?[a-z][^>]*>/i.test(markup) ? markup.replace(/<\/?[a-z!][^>]*>/gi, '\u0002') : markup).split('\u0002'));
  return out.flatMap(text => {
    let n = 0;
    const whole = tidy(text.replace(/\u0001/g, () => `{${n++}}`)), list = [whole];
    // An inserted value may be markup of its own, and then the page shows the parts around it as separate texts.
    if (n) list.push(...text.split('\u0001').map(tidy));
    return list;
  });
}
const wanted = (text: string) => /\p{L}/u.test(text) && (VIETNAMESE.test(text) || PLAIN.test(text)) && !/^[\w-]+(\.[\w-]+)+$/.test(text);

export function wordsOf(file: string): string[] {
  const found = new Set<string>(), source = readFileSync(join(root, file), 'utf8');
  const add = (parts: Parts) => pieces(parts).filter(wanted).forEach(text => found.add(text));
  if (file.endsWith('.html')) { add([source]); return [...found]; }
  const visit = (node: Node): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    const parts = flatten(node);
    if (parts) add(parts);
    if (parts && node.type === 'BinaryExpression') { const walk = (n: Node): void => { if (n.type === 'BinaryExpression') { walk(n.left); walk(n.right); } else if (n.type === 'TemplateLiteral') visit(n.expressions); else if (n.type !== 'Literal') visit(n); }; return walk(node); }
    for (const [key, value] of Object.entries(node)) if (key !== 'quasis') visit(value);
  };
  visit(parseAst(stripTypeScriptTypes(source)));
  return [...found];
}
const files = (folder: string) => readdirSync(join(root, folder), { recursive: true, withFileTypes: true }).filter(f => f.isFile() && /\.(ts|html)$/.test(f.name) && !f.name.endsWith('.d.ts'))
  .map(f => relative(root, join(f.parentPath, f.name)).replaceAll('\\', '/')).filter(f => !/^studio\/(dist|e2e|i18n\/translate)\b/.test(f)).sort();
/** Texts of the pages, and messages of the server and the core that the pages show. */
export const pageWords = () => [...new Set(files('studio').flatMap(wordsOf))];
export const messageWords = () => [...new Set(files('src').filter(f => !/^src\/(workbench\/(session|map-tools)|rig\/)/.test(f)).flatMap(wordsOf))];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let english: Record<string, string> = {};
  try { english = JSON.parse(readFileSync(join(root, 'studio/i18n/en.json'), 'utf8')); } catch { /* Nothing translated yet. */ }
  console.log(JSON.stringify([...new Set([...pageWords(), ...messageWords()])].filter(w => !Object.hasOwn(english, w)), null, 1));
}
