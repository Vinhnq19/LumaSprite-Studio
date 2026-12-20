import { clean, translator } from './translate.ts';

/** The Studio is written in Vietnamese. In English, this layer swaps the texts on the page for the ones in en.json:
 * the code that makes the page stays as it is, and what the user typed in fields is never touched. */
export type Language = 'vi' | 'en';
const KEY = 'lumasprite.language', ATTRIBUTES = ['title', 'aria-label', 'placeholder', 'alt', 'label'];
const SKIP = 'script, style, textarea, [contenteditable="true"], [data-no-translate]';

let current: Language = 'vi', translate: ((text: string) => string) | undefined, observer: MutationObserver | undefined;
/** What the code wrote and what the page shows instead, so that going back needs no reload. */
const texts = new Map<Text, [vi: string, en: string]>(), attributes = new Map<Element, Map<string, [vi: string, en: string]>>();
const native = { confirm: window.confirm.bind(window), alert: window.alert.bind(window), prompt: window.prompt.bind(window) };

export const language = (): Language => current;
/** For text drawn on a canvas, which the page cannot swap. */
export const t = (text: string): string => translate ? translate(text) : text;

function showText(node: Text): void {
  if (node.parentElement?.closest(SKIP) || texts.get(node)?.[1] === node.data) return;
  const vi = node.data, en = translate!(vi), option = node.parentElement;
  // Without a value of its own an option answers with its text, which must stay the one the code knows.
  if (option instanceof HTMLOptionElement && en !== vi && !option.hasAttribute('value')) option.setAttribute('value', clean(vi));
  if (en !== vi) { texts.set(node, [vi, en]); node.data = en; } else texts.delete(node);
}
function showAttribute(element: Element, name: string): void {
  const vi = element.getAttribute(name), kept = attributes.get(element);
  if (!vi || kept?.get(name)?.[1] === vi || element.closest('[data-no-translate]')) return;
  const en = translate!(vi);
  if (en === vi) { kept?.delete(name); return; }
  if (kept) kept.set(name, [vi, en]); else attributes.set(element, new Map([[name, [vi, en]]]));
  element.setAttribute(name, en);
}
function show(root: Node): void {
  if (root instanceof Text) return showText(root);
  if (!(root instanceof Element) && !(root instanceof DocumentFragment)) return;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node: Node | null = root; node; node = walk.nextNode()) {
    if (node instanceof Text) showText(node);
    else if (node instanceof Element) for (const name of ATTRIBUTES) if (node.hasAttribute(name)) showAttribute(node, name);
  }
}
/** Nodes the page has dropped would otherwise be kept alive here. */
function forget(): void {
  for (const node of texts.keys()) if (!node.isConnected) texts.delete(node);
  for (const element of attributes.keys()) if (!element.isConnected) attributes.delete(element);
}

export async function setLanguage(next: Language, remember = true): Promise<void> {
  if (remember) try { localStorage.setItem(KEY, next); } catch { /* Ignore storage access errors. */ }
  if (next === 'en' && !translate) translate = translator((await import('./en.json')).default);
  if (next !== current) {
    current = next;
    if (next === 'en') {
      observer = new MutationObserver(changes => {
        for (const change of changes) {
          if (change.type === 'childList') change.addedNodes.forEach(show);
          else if (change.type === 'characterData') showText(change.target as Text);
          else showAttribute(change.target as Element, change.attributeName!);
        }
        if (texts.size + attributes.size > 6000) forget();
      });
      show(document.documentElement);
      observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
      window.confirm = text => native.confirm(text && t(text));
      window.alert = text => native.alert(typeof text === 'string' ? t(text) : text);
      window.prompt = (text, value) => native.prompt(text && t(text), value);
    } else {
      observer?.disconnect(); translate = undefined;
      for (const [node, [vi, en]] of texts) if (node.data === en) node.data = vi;
      for (const [element, names] of attributes) for (const [name, [vi, en]] of names) if (element.getAttribute(name) === en) element.setAttribute(name, vi);
      texts.clear(); attributes.clear(); Object.assign(window, native);
    }
  }
  document.documentElement.lang = next;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-language]')) {
    const active = button.dataset.language === next;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  }
}

export const languageSwitch = '<div class="language-switcher" role="group" aria-label="Ngôn ngữ"><button type="button" data-language="vi" lang="vi" title="Tiếng Việt" aria-pressed="true" data-no-translate>VI</button><button type="button" data-language="en" lang="en" title="English" aria-pressed="false" data-no-translate>EN</button></div>';
/** The agent workbench runs on another port and cannot see the choice kept here. */
export function withLanguage(url: string): string {
  if (current === 'vi') return url;
  const next = new URL(url, location.href);
  next.searchParams.set('lang', current);
  return next.href;
}
/** `?lang=en` in the address wins over what was chosen before. */
export function setupLanguage(): void {
  document.addEventListener('click', event => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>('[data-language]');
    if (button) void setLanguage(button.dataset.language as Language);
  });
  let wanted: string | null = new URLSearchParams(location.search).get('lang');
  if (!wanted) try { wanted = localStorage.getItem(KEY); } catch { /* Ignore storage access errors. */ }
  void setLanguage(wanted === 'en' ? 'en' : 'vi', false);
}
