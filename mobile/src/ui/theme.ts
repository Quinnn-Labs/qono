import { useColorScheme } from 'react-native';

// Qono looks like a clean sheet: white, black serif headlines, round black
// buttons, and bright hand-drawn illustrations. Dark mode is the same sheet
// with the lights off. Colours come from the theme hook, never from literals
// in screens, so both modes stay in step.

const shared = {
  // The illustrations' palette, for accents and tags.
  sun: '#FDB515',
  coral: '#F15A24',
  navy: '#0B2A4A',
  sky: '#3FA9F5',
  leaf: '#2E9E6A',
  link: '#1E88E5',
} as const;

export const light = {
  ...shared,
  bg: '#FFFFFF',
  surface: '#F5F5F5', // cards, inputs
  surfaceStrong: '#EBEBEB',
  text: '#000000',
  muted: '#6B6B6B',
  faint: '#A3A3A3',
  line: '#E6E6E6',
  // The round buttons: black with white icons.
  button: '#000000',
  onButton: '#FFFFFF',
  // The editor's tool sheet is dark in both modes, as in the design.
  sheet: '#2B2B2B',
  sheetKey: '#4A4A4A',
  sheetKeyOn: '#9E9E9E',
  onSheet: '#FFFFFF',
  danger: '#E0534A',
  dangerSoft: '#FFE5E5',
  dangerLine: '#F7C5C1',
  highlight: '#EDE4FF',
  check: '#1E88E5',
  success: '#14532D',
  successSoft: '#E3F4E8',
  // Ink paper
  paper: '#FFFFFF',
  rule: '#DCE6F2',
} as const;

export type Palette = { [K in keyof typeof light]: string };

export const dark: Palette = {
  ...shared,
  bg: '#0E0E0E',
  surface: '#1A1A1A',
  surfaceStrong: '#262626',
  text: '#FFFFFF',
  muted: '#A3A3A3',
  faint: '#6B6B6B',
  line: '#2A2A2A',
  button: '#FFFFFF',
  onButton: '#000000',
  sheet: '#2B2B2B',
  sheetKey: '#4A4A4A',
  sheetKeyOn: '#9E9E9E',
  onSheet: '#FFFFFF',
  danger: '#FF7A70',
  dangerSoft: '#3A1D1B',
  dangerLine: '#5C2B27',
  highlight: '#3B2E5C',
  check: '#4FA3F7',
  success: '#8EE0AE',
  successSoft: '#173A26',
  paper: '#161616',
  rule: '#26303D',
};

/** The current palette, following the system's light or dark setting. */
export function useTheme(): Palette {
  return useColorScheme() === 'dark' ? dark : light;
}

export const font = {
  // A high-contrast display serif for headlines and titles.
  display: 'Gloock_400Regular',
  ui: 'Roboto_400Regular',
  uiMedium: 'Roboto_500Medium',
  uiBold: 'Roboto_700Bold',
} as const;

/** Tag colours for subjects and note kinds, from the illustrations. */
export const tagColors = ['#FDB515', '#F15A24', '#3FA9F5', '#2E9E6A', '#B57EDC', '#FF8FAB'];

export function tagColor(key: string): string {
  let h = 0;
  for (const ch of key.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tagColors[h % tagColors.length];
}
