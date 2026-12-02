export type StudioTheme = 'obsidian' | 'dusk' | 'daylight';

const STORAGE_KEY = 'lumasprite.theme';

export const STUDIO_THEMES: { id: StudioTheme; label: string }[] = [
  { id: 'obsidian', label: 'Luma Obsidian' },
  { id: 'dusk', label: 'Aseprite Dusk' },
  { id: 'daylight', label: 'Parchment Daylight' },
];

export function isStudioTheme(value: unknown): value is StudioTheme {
  return value === 'obsidian' || value === 'dusk' || value === 'daylight';
}

export function getTheme(): StudioTheme {
  const current = document.documentElement.dataset.theme;
  if (isStudioTheme(current)) return current;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isStudioTheme(saved)) return saved;
  } catch { /* Ignore storage access errors. */ }
  return 'obsidian';
}

function applyThemeToDom(theme: StudioTheme): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = theme === 'daylight' ? 'light' : 'dark';
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')) {
    const active = button.dataset.themeChoice === theme;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const select = document.querySelector<HTMLSelectElement>('#ui-theme');
  if (select && select.value !== theme) {
    select.value = theme;
  }
}

export function setTheme(theme: StudioTheme, persist = true): void {
  applyThemeToDom(theme);
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch { /* Theme still applies in-memory when storage is blocked. */ }
  }
}

export function setupThemeControls(): void {
  applyThemeToDom(getTheme());

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-theme-choice]')) {
    button.addEventListener('click', () => {
      const choice = button.dataset.themeChoice;
      if (isStudioTheme(choice)) setTheme(choice);
    });
  }

  const select = document.querySelector<HTMLSelectElement>('#ui-theme');
  if (select) {
    select.addEventListener('change', () => {
      if (isStudioTheme(select.value)) setTheme(select.value);
    });
  }

  window.addEventListener('storage', event => {
    if (event.key === STORAGE_KEY) {
      const next = isStudioTheme(event.newValue) ? event.newValue : 'obsidian';
      applyThemeToDom(next);
    }
  });
}
