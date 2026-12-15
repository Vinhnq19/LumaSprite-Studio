export type IconName =
  | 'pen'
  | 'erase'
  | 'fill'
  | 'pick'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'select'
  | 'wand'
  | 'tidy'
  | 'move'
  | 'hand'
  | 'undo'
  | 'redo'
  | 'plus'
  | 'minus'
  | 'close'
  | 'play'
  | 'pause'
  | 'eye'
  | 'eye-off'
  | 'lock'
  | 'unlock'
  | 'folder'
  | 'link'
  | 'sliders'
  | 'swap'
  | 'flip-x'
  | 'flip-y'
  | 'rotate'
  | 'linter'
  | 'hub'
  | 'editor'
  | 'obsidian'
  | 'dusk'
  | 'daylight'
  | 'save'
  | 'search'
  | 'keyboard'
  | 'check'
  | 'warning'
  | 'cube'
  | 'plug'
  | 'emblem';

const SHAPES: Record<IconName, { viewBox?: string; body: string }> = {
  pen: {
    body: '<path d="M11 2h2v2h1v2h-1v1h-1V6h-1V5h-1V4h1V2zm-2 3h1v1h1v1h-1v1H9v1H8v1H7v1H6v1H5v1H3v-2h1v-1h1V9h1V8h1V7h1V6h1V5z"/>',
  },
  erase: {
    body: '<path d="M7 3h5v2h2v4h-2v2h-2v2H4v-2H2V8h2V6h2V4h1V3zm1 2v2H6v2H4v2h2v1h3v-2h2V8h1V5H8z"/>',
  },
  fill: {
    body: '<path d="M6 2h2v2h2v2h2v2h-2v2H8v2H6v-2H4V8H2V6h2V4h2V2zm0 3v3h4V6H8V5H6zm7 5h1v2h1v2h-3v-2h1v-2z"/>',
  },
  pick: {
    body: '<path d="M11 2h3v3h-1v1h-1v1h-1v1H9V7H8V6h1V5h1V4h1V2zM7 7h2v2H8v1H7v1H6v1H5v1H3v1H2v-1h1v-2h1v-1h1V9h1V8h1V7z"/>',
  },
  line: {
    body: '<path d="M12 2h2v2h-2V2zm-2 2h2v2h-2V4zM8 6h2v2H8V6zM6 8h2v2H6V8zm-2 2h2v2H4v-2zm-2 2h2v2H2v-2z"/>',
  },
  rect: {
    body: '<path d="M2 3h12v10H2V3zm2 2v6h8V5H4z"/>',
  },
  ellipse: {
    body: '<path d="M5 3h6v2H5V3zM3 5h2v2H3V5zm8 0h2v2h-2V5zM2 7h2v2H2V7zm10 0h2v2h-2V7zM3 9h2v2H3V9zm8 0h2v2h-2V9zm-6 2h6v2H5v-2z"/>',
  },
  select: {
    body: '<path d="M2 2h3v2H4v1H2V2zm5 0h2v2H7V2zm4 0h3v3h-2V4h-1V2zM2 7h2v2H2V7zm10 0h2v2h-2V7zM2 11h2v1h1v2H2v-3zm10 0h2v3h-3v-2h1v-1zm-5 1h2v2H7v-2z"/>',
  },
  wand: {
    body: '<path d="M11 2h2v2h-2V2zM8 3h2v1H8V3zm4 2h2v2h-2V5zm-2 2h2v2h-2V7zM8 9h2v2H8V9zm-2 2h2v2H6v-2zm-2 2h2v2H4v-2zM7 5h2v2H7V5z"/>',
  },
  tidy: {
    body: '<path d="M12 1h2v2h-1v2h-1v2h-1v1H9V6h1V4h1V2h1V1zM7 7h1v1h1v1h1v2H9v2H8v1H7v1H2v-1h1v-2h1v-2h1V8h2V7z"/>',
  },
  move: {
    body: '<path d="M7 1h2v2h2v1H9v3h3V5h1v2h2v2h-2v2h-1V9H9v3h2v1H9v2H7v-2H5v-1h2V9H4v2H3V9H1V7h2V5h1v2h3V4H5V3h2V1z"/>',
  },
  hand: {
    body: '<path d="M6 2h2v5h1V3h2v4h1V4h2v7h-1v2h-2v1H5v-1H4v-2H3V8h2v2h1V2z"/>',
  },
  undo: {
    body: '<path d="M6 3h2v2H6v1h5v2h2v4h-2v-3H6v1h2v2H6v-1H4v-1H2V8h2V7h2V3z"/>',
  },
  redo: {
    body: '<path d="M8 3h2v4h2v1h2v2h-2v1h-2v1H8v-2h2V9H5v3H3V8h2V6h5V5H8V3z"/>',
  },
  plus: {
    body: '<path d="M7 3h2v4h4v2H9v4H7V9H3V7h4V3z"/>',
  },
  minus: {
    body: '<path d="M3 7h10v2H3V7z"/>',
  },
  close: {
    body: '<path d="M3 3h2v2H3V3zm8 0h2v2h-2V3zM5 5h2v2H5V5zm4 0h2v2H9V5zM7 7h2v2H7V7zM5 9h2v2H5V9zm4 0h2v2H9V9zm-6 2h2v2H3v-2zm8 0h2v2h-2v-2z"/>',
  },
  play: {
    body: '<path d="M4 2h2v2h2v2h2v1h2v2h-2v1H8v2H6v2H4V2z"/>',
  },
  pause: {
    body: '<path d="M4 3h3v10H4V3zm5 0h3v10H9V3z"/>',
  },
  eye: {
    body: '<path d="M5 4h6v2H5V4zM3 6h2v2H3V6zm8 0h2v2h-2V6zM1 8h2v1H1V8zm12 0h2v1h-2V8zM7 7h2v2H7V7zM3 9h2v1H3V9zm8 0h2v1h-2V9zm-6 1h6v2H5v-2z"/>',
  },
  'eye-off': {
    body: '<path d="M2 2h2v2H2V2zm2 2h2v2H4V4zm2 2h2v2H6V6zm2 2h2v2H8V8zm2 2h2v2h-2v-2zm2 2h2v2h-2v-2zM5 4h6v2H8V5H5V4zM2 8h2v2H2V8zm10 0h2v2h-2V8zm-7 3h4v2H5v-2z"/>',
  },
  lock: {
    body: '<path d="M5 2h6v2h1v3h2v7H2V7h2V4h1V2zm1 2v3h4V4H6zm1 6v2h2v-2H7z"/>',
  },
  unlock: {
    body: '<path d="M5 2h6v2h1v1h-2V4H6v3h8v7H2V7h2V4h1V2zm2 8v2h2v-2H7z"/>',
  },
  folder: {
    body: '<path d="M2 3h5v2h7v8H2V3zm2 4v4h8V7H4z"/>',
  },
  link: {
    body: '<path d="M2 6h5v2H4v2h3v2H2V6zm7 0h5v6H9v-2h3V8H9V6zm-3 2h4v2H6V8z"/>',
  },
  sliders: {
    body: '<path d="M2 4h3V2h2v2h7v2H7v2H5V6H2V4zm0 6h7V8h2v2h3v2h-3v2H9v-2H2v-2z"/>',
  },
  swap: {
    body: '<path d="M9 2h2v2h2v2h-2v2H9V6H3V4h6V2zM5 8h2v2h6v2H7v2H5v-2H3v-2h2V8z"/>',
  },
  'flip-x': {
    body: '<path d="M7 2h2v12H7V2zM2 5h2v6H2V5zm2 2h1v2H4V7zm7 0h1v2h-1V7zm1-2h2v6h-2V5z"/>',
  },
  'flip-y': {
    body: '<path d="M2 7h12v2H2V7zm3-5h6v2H5V2zm2 2h2v1H7V4zm0 7h2v1H7v-1zm-2 1h6v2H5v-2z"/>',
  },
  rotate: {
    body: '<path d="M6 2h5v2h2v3h-2V5H7v2H5v4h2v2h4v-2h2v3h-2v1H6v-2H4v-2H3V6h1V4h2V2zm5 3h3v3h-3V5z"/>',
  },
  linter: {
    body: '<path d="M3 2h5v2H3V2zm0 2h2v5H3V4zm7-2h3v3h-2V4h-1V2zM5 6h6v6H5V6zm2 2v2h2V8H7zm5 3h2v3h-3v-2h1v-1zm-9 0h2v1h1v2H3v-3z"/>',
  },
  hub: {
    body: '<path d="M2 2h5v5H2V2zm7 0h5v5H9V2zM2 9h5v5H2V9zm7 0h5v5H9V9zM4 4v1h1V4H4zm7 0v1h1V4h-1zM4 11v1h1v-1H4zm7 0v1h1v-1h-1z"/>',
  },
  editor: {
    body: '<path d="M2 2h12v12H2V2zm2 2v8h8V4H4zm2 2h2v2H6V6zm2 2h2v2H8V8z"/>',
  },
  obsidian: {
    body: '<path d="M6 2h4v2h2v2h2v4h-2v2h-2v2H6v-2H4v-2H2V6h2V4h2V2zm0 4v4h4V6H6z"/>',
  },
  dusk: {
    body: '<path d="M6 2h5v2H8v2H7v4h2v2h3v2H6v-2H4v-2H3V6h1V4h2V2zm5 3h2v2h-2V5z"/>',
  },
  daylight: {
    body: '<path d="M7 1h2v2H7V1zM3 3h2v2H3V3zm8 0h2v2h-2V3zM5 5h6v6H5V5zM1 7h2v2H1V7zm12 0h2v2h-2V7zM3 11h2v2H3v-2zm8 0h2v2h-2v-2zm-4 2h2v2H7v-2z"/>',
  },
  save: {
    body: '<path d="M2 2h10v2h2v10H2V2zm2 2v3h6V4H4zm0 5v3h8V9H4zm2-4h2v1H6V5z"/>',
  },
  search: {
    body: '<path d="M4 2h5v2H4V2zM2 4h2v5H2V4zm7 0h2v5H9V4zM4 9h5v2H4V9zm6 1h2v2h-2v-2zm2 2h2v2h-2v-2z"/>',
  },
  keyboard: {
    body: '<path d="M1 4h14v8H1V4zm2 2v1h2V6H3zm3 0v1h2V6H6zm3 0v1h2V6H9zm3 0v1h1V6h-1zM3 9v1h2V9H3zm3 0v1h4V9H6zm5 0v1h2V9h-2z"/>',
  },
  check: {
    body: '<path d="M12 4h2v2h-2V4zm-2 2h2v2h-2V6zM8 8h2v2H8V8zM6 10h2v2H6v-2zM4 8h2v2H4V8zM2 6h2v2H2V6z"/>',
  },
  warning: {
    body: '<path d="M7 2h2v2h1v2h1v2h1v2h1v2h1v2H2v-2h1v-2h1V8h1V6h1V4h1V2zm0 4v4h2V6H7zm0 5v2h2v-2H7z"/>',
  },
  cube: {
    body: '<path d="M6 2h4v1h2v1h2v7h-2v1h-2v1H6v-1H4v-1H2V4h2V3h2V2zm0 2v1H4v1h2v1h4V6h2V5h-2V4H6zm-2 4v3h3V9H5V8H4zm8 0h-1v1H9v2h3V8z"/>',
  },
  plug: {
    body: '<path d="M5 2h2v3h2V2h2v3h2v4h-2v2H9v3H7v-3H5V9H3V5h2V2z"/>',
  },
  emblem: {
    viewBox: '0 0 32 32',
    body: '<path d="M10 4h12v2h4v4h2v12h-2v4h-4v2H10v-2H6v-4H4V10h2V6h4V4zm2 4v2H8v12h4v2h8v-2h4V10h-4V8h-8zm-1 4h4v4h-4v-4zm6 0h4v4h-4v-4zm-4 6h6v2h-6v-2z"/>',
  },
};

export function icon(name: IconName, size = 16): string {
  const def = SHAPES[name];
  const viewBox = def.viewBox ?? '0 0 16 16';
  return `<svg class="px-icon" viewBox="${viewBox}" width="${size}" height="${size}" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${def.body}</svg>`;
}

export function iconElement(name: IconName, size = 16): SVGSVGElement {
  const tpl = document.createElement('template');
  tpl.innerHTML = icon(name, size);
  return tpl.content.firstElementChild as SVGSVGElement;
}
