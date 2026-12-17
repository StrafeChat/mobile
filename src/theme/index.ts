/**
 * The app's look, straight from the web client's appearance settings.
 *
 * Themes (built-in and custom), font scale, corner style, density and group spacing are the
 * web's `stores/appearance.ts`, unchanged, so a theme made on one client is the same theme on
 * the other and the Appearance settings page edits the same state. This module turns that
 * state into what React Native styles need: hex colours, numeric radii, spacing and type
 * sizes.
 */
import { appearance, activeTheme, type CornerStyle, type FontScale, type UiDensity } from '@web/stores/appearance';
import { accessibility } from '@web/stores/accessibility';
import { saturateHex } from './saturate';
import type { ThemeColors } from '@web/theme/themes';
import { useSyncExternalStore } from 'react';
import { createComputed, createRoot, untrack } from 'solid-js';

export interface Radii {
  sm: number;
  md: number;
  lg: number;
  xl: number;
  full: number;
  reaction: number;
}

/** Code-block syntax colours, one per CodeTokenRole (the web's --code-* tokens). */
export interface CodeColors {
  fg: string;
  muted: string;
  comment: string;
  keyword: string;
  string: string;
  number: string;
  literal: string;
  title: string;
  attr: string;
  type: string;
  deletion: string;
  addition: string;
}

// From web/src/index.css (--code-*), dark and light.
const CODE_DARK: CodeColors = {
  fg: 'hsl(0, 0%, 85%)',
  muted: 'hsl(0, 0%, 52%)',
  comment: 'hsl(0, 0%, 52%)',
  keyword: 'hsl(286, 60%, 72%)',
  string: 'hsl(95, 38%, 62%)',
  number: 'hsl(29, 54%, 61%)',
  literal: 'hsl(187, 47%, 55%)',
  title: 'hsl(207, 82%, 66%)',
  attr: 'hsl(39, 67%, 69%)',
  type: 'hsl(39, 67%, 69%)',
  deletion: 'hsl(355, 65%, 65%)',
  addition: 'hsl(95, 38%, 62%)',
};
const CODE_LIGHT: CodeColors = {
  fg: 'hsl(0, 0%, 20%)',
  muted: 'hsl(0, 0%, 45%)',
  comment: 'hsl(0, 0%, 45%)',
  keyword: 'hsl(286, 60%, 42%)',
  string: 'hsl(119, 34%, 32%)',
  number: 'hsl(29, 90%, 36%)',
  literal: 'hsl(187, 80%, 30%)',
  title: 'hsl(207, 82%, 40%)',
  attr: 'hsl(29, 80%, 38%)',
  type: 'hsl(29, 80%, 38%)',
  deletion: 'hsl(355, 70%, 42%)',
  addition: 'hsl(119, 34%, 32%)',
};

export interface Theme {
  dark: boolean;
  /** Shell surfaces derived from the selected palette, shared with the web shell. */
  chrome: { frame: string; navigation: string };
  code: CodeColors;
  colors: ThemeColors & {
    /** Status colours the web hardcodes in its utility classes. */
    online: string;
    idle: string;
    dnd: string;
    offline: string;
    mention: string;
    mentionBackground: string;
    link: string;
    warning: string;
    success: string;
    overlay: string;
  };
  radii: Radii;
  /** Multiplier for every font size (Appearance -> Font size). */
  fontScale: number;
  density: UiDensity;
  /** Vertical rhythm of list rows, from the density setting. */
  rowPadding: number;
  messageGroupSpacing: number;
  reduceMotion: boolean;
  font: (size: number) => number;
}

const RADII: Record<CornerStyle, Radii> = {
  sharp: { reaction: 2, sm: 4, md: 6, lg: 8, xl: 10, full: 999 },
  soft: { reaction: 6, sm: 8, md: 10, lg: 14, xl: 18, full: 999 },
  round: { reaction: 9999, sm: 12, md: 14, lg: 18, xl: 24, full: 999 },
};

const FONT_SCALE: Record<FontScale, number> = { sm: 0.9375, md: 1, lg: 1.0625 };
const ROW_PADDING: Record<UiDensity, number> = { compact: 4, default: 8, spacious: 12 };

function hexAlpha(hex: string, alpha: number): string {
  const s = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return hex;
  const r = parseInt(s.slice(0, 2), 16);
  const g = parseInt(s.slice(2, 4), 16);
  const b = parseInt(s.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Same 82/18 surface mix as web theme/tokens.css, after saturation is applied. */
function mixSurface(card: string, background: string): string {
  const expand = (hex: string) => hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex;
  const a = expand(card);
  const b = expand(background);
  return '#' + [1, 3, 5].map((i) =>
    Math.round(parseInt(a.slice(i, i + 2), 16) * 0.82 + parseInt(b.slice(i, i + 2), 16) * 0.18)
      .toString(16).padStart(2, '0')
  ).join('');
}

export function buildTheme(input: {
  colors: ThemeColors;
  /** Accessibility -> Saturation, 0..100 (100 = untouched); the web filters the whole page. */
  saturation?: number;
  appearance: 'dark' | 'light';
  fontScale: FontScale;
  corners: CornerStyle;
  uiDensity: UiDensity;
  messageGroupSpacing: number;
  reduceMotion: boolean;
}): Theme {
  const dark = input.appearance === 'dark';
  const scale = FONT_SCALE[input.fontScale] ?? 1;
  const sat = input.saturation ?? 100;
  const tone = (hex: string) => (sat >= 100 ? hex : saturateHex(hex, sat));
  const base = Object.fromEntries(Object.entries(input.colors).map(([k, v]) => [k, tone(v)])) as ThemeColors;
  return {
    dark,
    chrome: { frame: base.card, navigation: mixSurface(base.card, base.background) },
    code: dark ? CODE_DARK : CODE_LIGHT,
    colors: {
      ...base,
      online: base.statusOnline,
      idle: base.statusIdle,
      dnd: base.statusDnd,
      offline: tone(dark ? '#80848e' : '#9aa0a6'),
      mention: base.primary,
      mentionBackground: hexAlpha(tone('#faa81a'), dark ? 0.1 : 0.16),
      link: tone(dark ? '#5aa9f7' : '#1a6fc4'),
      warning: base.warning,
      success: base.primary,
      overlay: dark ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.35)',
    },
    radii: RADII[input.corners] ?? RADII.soft,
    fontScale: scale,
    density: input.uiDensity,
    rowPadding: ROW_PADDING[input.uiDensity] ?? 8,
    messageGroupSpacing: input.messageGroupSpacing,
    reduceMotion: input.reduceMotion,
    font: (size: number) => Math.round(size * scale * 10) / 10,
  };
}

type ThemeInput = Parameters<typeof buildTheme>[0];

function readThemeInput(): ThemeInput {
  const theme = activeTheme();
  const colors = {} as ThemeColors;
  for (const k of Object.keys(theme.colors) as (keyof ThemeColors)[]) {
    colors[k] = theme.colors[k];
  }
  return {
    colors,
    appearance: theme.appearance,
    fontScale: appearance.fontScale,
    corners: appearance.corners,
    uiDensity: appearance.uiDensity,
    messageGroupSpacing: appearance.messageGroupSpacing,
    reduceMotion: appearance.reduceMotion,
    saturation: accessibility.saturation,
  };
}

function sameThemeInput(a: ThemeInput | null, b: ThemeInput): boolean {
  if (!a) return false;
  if (
    a.appearance !== b.appearance ||
    a.fontScale !== b.fontScale ||
    a.corners !== b.corners ||
    a.uiDensity !== b.uiDensity ||
    a.messageGroupSpacing !== b.messageGroupSpacing ||
    a.reduceMotion !== b.reduceMotion ||
    a.saturation !== b.saturation
  ) {
    return false;
  }
  const ka = Object.keys(a.colors) as (keyof ThemeColors)[];
  const kb = Object.keys(b.colors) as (keyof ThemeColors)[];
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (a.colors[k] !== b.colors[k]) return false;
  }
  return true;
}

// One shared Solid root for the entire component tree instead of creating a Solid
// computation + deep snapshot + buildTheme() in every mounted primitive.
const themeListeners = new Set<() => void>();
let cachedInput: ThemeInput | null = null;
let cachedTheme: Theme | null = null;
let disposeThemeRoot: (() => void) | null = null;

function syncTheme(input: ThemeInput): boolean {
  if (cachedTheme && sameThemeInput(cachedInput, input)) return false;
  cachedInput = input;
  cachedTheme = buildTheme(input);
  return true;
}

function getThemeSnapshot(): Theme {
  if (!disposeThemeRoot) {
    syncTheme(untrack(readThemeInput));
  }
  return cachedTheme!;
}

function subscribeTheme(listener: () => void): () => void {
  themeListeners.add(listener);
  if (!disposeThemeRoot) {
    disposeThemeRoot = createRoot((dispose) => {
      let first = true;
      createComputed(() => {
        const changed = syncTheme(readThemeInput());
        if (first) {
          first = false;
          if (changed) themeListeners.forEach((fn) => fn());
          return;
        }
        if (changed) themeListeners.forEach((fn) => fn());
      });
      return dispose;
    });
  }
  return () => {
    themeListeners.delete(listener);
    if (themeListeners.size === 0 && disposeThemeRoot) {
      disposeThemeRoot();
      disposeThemeRoot = null;
    }
  };
}

/** The current theme; re-renders when any appearance setting changes. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, getThemeSnapshot);
}

/** For non-React code (navigation theme, status bar). */
export function currentTheme(): Theme {
  return untrack(() => {
    syncTheme(readThemeInput());
    return cachedTheme!;
  });
}
