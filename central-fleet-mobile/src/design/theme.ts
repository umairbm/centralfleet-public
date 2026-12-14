// Central Fleet app colours: three themes the person chooses on the sign-in screen (or More > App colours).
// Graphite is the default: #333333 for nearly everything, green kept to a minimum (success states, one accent).
// Screens read `colors` at render time; the few style sheets built when a file loads register with themed()
// and are rebuilt in place when the theme changes. Change colours here, not in screens.
import { useSyncExternalStore } from 'react';

export type ThemeName = 'graphite' | 'midnight' | 'copper';

type Palette = {
  brand: string; brandPressed: string; brandInk: string; brandSoft: string;
  deep: string; deepRaised: string; deepPressed: string; onDeep: string; glow: string; glowAlt: string;
  pale: string; palePressed: string; focusRing: string; buttonShadow: string; heroShadow: string;
  ink: string; muted: string; subtle: string; neutral: string;
  background: string; surface: string; border: string; divider: string;
  success: string; successPale: string; amber: string; amberPale: string;
  danger: string; dangerPale: string; dangerOnDeep: string; info: string; infoPale: string; neutralPale: string;
};

// States that keep their meaning in every theme.
const states = {
  success: '#0b7a43', successPale: '#e7f4ec', amber: '#8f4a00', amberPale: '#fff3df',
  danger: '#c0262d', dangerPale: '#fdecec', dangerOnDeep: '#ffb4ae',
};

const palettes: Record<ThemeName, Palette> = {
  // Charcoal #333333 everywhere; green only for success and a faint accent on brand cards.
  graphite: {
    ...states,
    brand: '#333333', brandPressed: '#1f1f1f', brandInk: '#333333', brandSoft: '#c2c2c2',
    deep: '#333333', deepRaised: '#404040', deepPressed: '#4b4b4b', onDeep: '#c6c6c6', glow: '#5c5c5c', glowAlt: '#0b8446',
    pale: '#ededed', palePressed: '#e0e0e0', focusRing: 'rgba(51, 51, 51, 0.14)', buttonShadow: 'rgba(0, 0, 0, 0.22)', heroShadow: 'rgba(0, 0, 0, 0.24)',
    ink: '#333333', muted: '#666666', subtle: '#8f8f8f', neutral: '#4d4d4d',
    background: '#f5f5f5', surface: '#ffffff', border: '#e2e2e2', divider: '#efefef',
    info: '#3d4f63', infoPale: '#edf0f3', neutralPale: '#ececec',
  },
  // Midnight navy surfaces, royal blue actions.
  midnight: {
    ...states,
    brand: '#2557e8', brandPressed: '#1b45c6', brandInk: '#1c3fae', brandSoft: '#c3d3fb',
    deep: '#0b1b34', deepRaised: '#16294a', deepPressed: '#20375f', onDeep: '#aebcd6', glow: '#2557e8', glowAlt: '#3d7bff',
    pale: '#ebf1ff', palePressed: '#dce6ff', focusRing: 'rgba(37, 87, 232, 0.15)', buttonShadow: 'rgba(37, 87, 232, 0.28)', heroShadow: 'rgba(11, 27, 52, 0.28)',
    ink: '#0e1726', muted: '#5a6577', subtle: '#8b95a7', neutral: '#3a4558',
    background: '#f4f6fa', surface: '#ffffff', border: '#e2e7ef', divider: '#eef1f6',
    info: '#1c3fae', infoPale: '#ebf1ff', neutralPale: '#edf0f5',
  },
  // Warm espresso surfaces, burnt-orange actions.
  copper: {
    ...states,
    brand: '#c4561c', brandPressed: '#a8461a', brandInk: '#9a4416', brandSoft: '#f1c6ad',
    deep: '#2b2522', deepRaised: '#3a322e', deepPressed: '#463c37', onDeep: '#cdbfb6', glow: '#c4561c', glowAlt: '#f08a4b',
    pale: '#fbefe7', palePressed: '#f6e0d2', focusRing: 'rgba(196, 86, 28, 0.16)', buttonShadow: 'rgba(196, 86, 28, 0.28)', heroShadow: 'rgba(43, 37, 34, 0.28)',
    ink: '#221d1a', muted: '#6b625c', subtle: '#968c85', neutral: '#4a423d',
    background: '#f7f5f3', surface: '#ffffff', border: '#e8e2dd', divider: '#f1ece8',
    info: '#2f5d8a', infoPale: '#ebf1f7', neutralPale: '#efebe7',
  },
};

/** For the picker: name and three sample colours (brand surface, action, background). */
export const THEMES: { value: ThemeName; label: string; swatch: [string, string, string] }[] = [
  { value: 'graphite', label: 'Graphite', swatch: ['#333333', '#0b8446', '#f5f5f5'] },
  { value: 'midnight', label: 'Midnight', swatch: ['#0b1b34', '#2557e8', '#f4f6fa'] },
  { value: 'copper', label: 'Copper', swatch: ['#2b2522', '#c4561c', '#f7f5f3'] },
];
export const DEFAULT_THEME: ThemeName = 'graphite';
export const isThemeName = (value: unknown): value is ThemeName => value === 'graphite' || value === 'midnight' || value === 'copper';

/** The current colours. Same object for the whole run; its values change with the theme. */
export const colors: Palette = { ...palettes[DEFAULT_THEME] };

export const radius = { sm: 8, md: 12, lg: 16, xl: 18, pill: 999 };

/** Soft, layered shadows (boxShadow works on iOS, Android new architecture and web). */
export const shadow = { card: '', raised: '', hero: '', button: '' };

export type Tone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';
export const tones = {} as Record<Tone, { fg: string; bg: string }>;

function derive() {
  Object.assign(shadow, {
    card: '0 1px 2px rgba(20, 20, 20, 0.04), 0 4px 14px rgba(20, 20, 20, 0.05)',
    raised: '0 2px 6px rgba(20, 20, 20, 0.06), 0 12px 32px rgba(20, 20, 20, 0.10)',
    hero: `0 10px 30px ${colors.heroShadow}`,
    button: `0 4px 12px ${colors.buttonShadow}`,
  });
  Object.assign(tones, {
    success: { fg: colors.success, bg: colors.successPale },
    info: { fg: colors.info, bg: colors.infoPale },
    warning: { fg: colors.amber, bg: colors.amberPale },
    danger: { fg: colors.danger, bg: colors.dangerPale },
    neutral: { fg: colors.neutral, bg: colors.neutralPale },
  });
}
derive();

let current: ThemeName = DEFAULT_THEME;
const rebuilders: (() => void)[] = [];
const listeners = new Set<() => void>();

/** Style sheets made when a file loads call this so they are rebuilt with the new colours. */
export function themed(rebuild: () => void) { rebuilders.push(rebuild); }

export const theme = () => current;
export function setTheme(next: ThemeName) {
  if (next === current || !palettes[next]) return;
  current = next;
  Object.assign(colors, palettes[next]);
  derive();
  for (const rebuild of rebuilders) rebuild();
  for (const listener of listeners) listener();
}
/** Re-renders the caller when the theme changes. */
export function useTheme(): ThemeName {
  return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, theme, theme);
}
