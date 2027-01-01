// Applies a theme choice (FR-UX-05, FR-SET-02, D-128, D-3611; docs/contracts/themes.md): token values as CSS custom properties on :root and the
// resolved name in `data-theme`, its light or dark scheme in `data-scheme`. With `system` it follows prefers-color-scheme live.
import { schemeOf, themes, type ThemeName } from './tokens';

/** The order of the controls (boards `ThemeFooter`, `MobileThemes`). */
export const THEME_CHOICES = ['system', 'light', 'cream', 'anthracite', 'dark'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export const LIGHT_THEMES = ['light', 'cream'] as const;
export const DARK_THEMES = ['anthracite', 'dark'] as const;
/** The themes `system` switches between. */
export type ThemePair = { light: (typeof LIGHT_THEMES)[number]; dark: (typeof DARK_THEMES)[number] };
export type ThemeSetting = { choice: ThemeChoice; pair: ThemePair };

/** The stored theme (`ui-state.json`); a missing or unknown value reads as its default (D-3611). */
export function readTheme(s: { theme?: string; themeLight?: string | null; themeDark?: string | null } | null | undefined): ThemeSetting {
  return {
    choice: THEME_CHOICES.find((c) => c === s?.theme) ?? 'system',
    pair: { light: LIGHT_THEMES.find((c) => c === s?.themeLight) ?? 'light', dark: DARK_THEMES.find((c) => c === s?.themeDark) ?? 'dark' },
  };
}

const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let choice: ThemeChoice = 'system';
let pair: ThemePair = { light: 'light', dark: 'dark' };
/** Slice AND-2 (android-phone §8.7, FR-SET-02 AC-11): Android's night mode from the plugin; null: the media query. */
let systemDark: boolean | null = null;
const resolvedListeners = new Set<(name: ThemeName) => void>();

export function resolve(c: ThemeChoice, p: ThemePair = pair): ThemeName {
  if (c !== 'system') return c;
  return (systemDark ?? media?.matches) ? p.dark : p.light;
}

/** On Android the phone frame feeds the system's night mode here (never the WebView's media query). */
export function setSystemDark(dark: boolean | null): void {
  if (systemDark === dark) return;
  systemDark = dark;
  paint();
}

/** Called with the resolved theme after every paint (the phone syncs the bar icons). */
export function onResolved(f: (name: ThemeName) => void): () => void {
  resolvedListeners.add(f);
  return () => { resolvedListeners.delete(f); };
}

function paint(): void {
  const name = resolve(choice);
  const root = document.documentElement;
  for (const [k, v] of Object.entries(themes[name])) root.style.setProperty(`--${k}`, v);
  root.style.colorScheme = schemeOf(name);
  root.dataset.scheme = schemeOf(name);
  root.className = `theme-choice-${choice}`;
  if (root.dataset.theme !== name) root.dataset.theme = name;
  for (const f of resolvedListeners) f(name);
}

export function applyTheme(c: ThemeChoice, p: ThemePair = pair): void {
  choice = c;
  pair = p;
  paint();
}

media?.addEventListener('change', () => {
  if (choice === 'system' && systemDark === null) paint();
});
