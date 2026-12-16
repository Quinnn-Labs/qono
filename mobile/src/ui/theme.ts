import { useColorScheme } from 'react-native';

// Qono looks like a study desk: warm paper, soft cards that sit on it like
// index cards, notebooks in a colour per subject, and a warm serif for
// headlines. Dark mode is the same desk under a lamp at night. Colours come
// from the theme hook, never from literals in screens, so both modes stay in
// step.

const shared = {
  // Accents, for tags, streaks and highlights.
  sun: '#E9A23B', // streak flame, mustard
  coral: '#D9674E', // terracotta: pins, warnings that aren't errors
  navy: '#2F4A6D',
  sky: '#5C8DB8',
  leaf: '#5E9C76', // done, caught up
  link: '#3E6FA8',
  // The desk's bright card: morning sun into terracotta, with white on it.
  heroFrom: '#F2B045',
  heroTo: '#E2725A',
  onHero: '#FFFFFF',
} as const;

export const light = {
  ...shared,
  bg: '#F3EDE2', // the desk: warm paper
  surface: '#FBF8F2', // cards and inputs, a shade lighter than the desk
  surfaceStrong: '#E9E0D0', // pressed, tracks, secondary buttons
  text: '#2B2520', // warm ink, not black
  muted: '#7A6D60',
  faint: '#AFA290',
  line: '#E2D8C8',
  // Main buttons: ink on paper.
  button: '#2B2520',
  onButton: '#FBF8F2',
  // The editor's tool sheet is dark in both modes.
  sheet: '#2E2925',
  sheetKey: '#4A433C',
  sheetKeyOn: '#A39686',
  onSheet: '#FBF8F2',
  danger: '#C4503F',
  dangerSoft: '#F7E2DC',
  dangerLine: '#EBC2B8',
  highlight: '#F6E7B8',
  check: '#3E6FA8',
  success: '#2F5E43',
  successSoft: '#E1EEDF',
  // Ink paper: a fresh sheet on the desk.
  paper: '#FFFDF8',
  rule: '#E3DCCF',
  // Cards' shadow, warm and soft.
  shadow: '#5A4630',
} as const;

export type Palette = { [K in keyof typeof light]: string };

export const dark: Palette = {
  ...shared,
  bg: '#1B1815',
  surface: '#25211D',
  surfaceStrong: '#312C26',
  text: '#F2EADD',
  muted: '#A99C8B',
  faint: '#6F6558',
  line: '#352F29',
  button: '#F2EADD',
  onButton: '#1B1815',
  sheet: '#2E2925',
  sheetKey: '#4A433C',
  sheetKeyOn: '#A39686',
  onSheet: '#FBF8F2',
  danger: '#EB8A78',
  dangerSoft: '#3A221C',
  dangerLine: '#5A3329',
  highlight: '#4A3E1E',
  check: '#8DB3DB',
  success: '#9CD3AE',
  successSoft: '#1E3326',
  paper: '#221E1A',
  rule: '#3A332C',
  shadow: '#000000',
};

/** The current palette, following the system's light or dark setting. */
export function useTheme(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

// One rounded, friendly typeface for everything: Nunito, heavy for
// headlines. Loaded in the root layout.
export const font = {
  display: 'Nunito_800ExtraBold',
  displayItalic: 'Nunito_700Bold_Italic',
  ui: 'Nunito_500Medium',
  uiMedium: 'Nunito_600SemiBold',
  uiBold: 'Nunito_800ExtraBold',
} as const;

/** A soft card shadow, as if the card sits on the desk. */
export function lift(t: Palette, level: 1 | 2 = 1) {
  return {
    shadowColor: t.shadow,
    shadowOpacity: t === dark ? 0.4 : level === 1 ? 0.08 : 0.14,
    shadowRadius: level === 1 ? 10 : 18,
    shadowOffset: { width: 0, height: level === 1 ? 3 : 8 },
    elevation: level === 1 ? 2 : 6,
  };
}

/** Notebook colours for subjects: cloth-bound covers. */
export const subjectColors = ['#C8553D', '#2F4A6D', '#5E9C76', '#E9A23B', '#8A5A83', '#3F7F7A', '#B9774B', '#6B6F9E'];

/** Tag colours for decks without a subject. */
export const tagColors = subjectColors;

export function tagColor(key: string): string {
  let h = 0;
  for (const ch of key.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tagColors[h % tagColors.length]!;
}

/** A colour darkened towards black by amount (0–1), for a cover's shadowed side. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const k = 1 - Math.max(0, Math.min(1, amount));
  const ch = (v: number) => Math.round(v * k).toString(16).padStart(2, '0');
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}

/** A colour's soft tint, for a subject's background wash. */
export function tint(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}
