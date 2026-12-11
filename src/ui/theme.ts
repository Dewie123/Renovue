// Light / dark theme. The choice lives in localStorage and is applied as data-theme on <html>;
// index.html applies it before first paint so the app never flashes the wrong theme.
export type Theme = 'dark' | 'light';

const KEY = 'renoview.theme';

export function storedTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* private mode: the theme just won't persist */
  }
  // The installed app tints its window-control overlay to match (no-op in a browser).
  (window as unknown as { renoview?: { setTheme?: (t: Theme) => void } }).renoview?.setTheme?.(t);
}
