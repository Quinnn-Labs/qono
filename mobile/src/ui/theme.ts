// Qono is a desk at night: a dark room, one warm lamp, and paper index
// cards with ink outlines. Paper surfaces carry the content; the dark is
// only ever the room around them.

export const color = {
  // The room
  night: '#0d0b10',
  raised: '#17141c',
  line: '#2a2733',
  lineStrong: '#3e3a4a',
  text: '#f5f0e8',
  muted: '#9c95a8',

  // The paper
  paper: '#f7f1e5',
  paperShade: '#e6dccb', // the sheets underneath in a stack
  paperDeep: '#cfc3ae',
  ink: '#17141c',
  inkMuted: '#6f675c',
  rule: '#bcd0e6', // index-card lines
  margin: '#e98b7c', // the red line at the top of an index card

  // Light and marks
  lamp: '#ff8a3d',
  accent: '#ff5a2c',
  accent2: '#ff2d87',
  marker: '#ffd66b', // highlighter
  go: '#1d8a4e',
  goBright: '#2bd67b',
  stop: '#c62a1f',
  stopBright: '#ff5a5a',
} as const;

// Subject tabs, picked by subject so a subject keeps its colour.
const tabs = ['#ffd66b', '#a9d3ff', '#ffc2d1', '#a8e6c9', '#d3c4ff', '#ffb38a'];

export function tabColor(subject: string): string {
  let h = 0;
  for (const ch of subject.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tabs[h % tabs.length];
}

export const font = {
  display: 'Fraunces_800ExtraBold',
  displayItalic: 'Fraunces_600SemiBold_Italic',
  serif: 'Fraunces_400Regular',
  serifItalic: 'Fraunces_400Regular_Italic',
  ui: 'BricolageGrotesque_400Regular',
  uiMedium: 'BricolageGrotesque_500Medium',
  uiBold: 'BricolageGrotesque_700Bold',
  mono: 'JetBrainsMono_500Medium',
  monoBold: 'JetBrainsMono_700Bold',
} as const;

export const radius = { card: 14, button: 12, pill: 999 } as const;

// Offset of a hard, unblurred shadow: the printed-paper look.
export const shadowOffset = 4;
