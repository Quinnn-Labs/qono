import { ReactNode } from 'react';
import { StyleProp, StyleSheet, Text, TextProps, TextStyle } from 'react-native';

import { color, font } from './theme';

type Props = TextProps & { style?: StyleProp<TextStyle>; children: ReactNode; onPaper?: boolean };

/** Big serif headline. Wrap words in <Em> for the italic, lamplit emphasis. */
export function Display({ style, onPaper, ...rest }: Props) {
  return <Text {...rest} style={[styles.display, onPaper && { color: color.ink }, style]} />;
}

/** Italic emphasis in the accent colour, with a highlighter stroke on paper. */
export function Em({ children, onPaper }: { children: ReactNode; onPaper?: boolean }) {
  return <Text style={[styles.em, onPaper && styles.emOnPaper]}>{children}</Text>;
}

/** Small uppercase monospace label: dates, counts, section names. */
export function Eyebrow({ style, onPaper, ...rest }: Props) {
  return <Text {...rest} style={[styles.eyebrow, onPaper && { color: color.inkMuted }, style]} />;
}

/** Body text. */
export function Body({ style, onPaper, ...rest }: Props) {
  return <Text {...rest} style={[styles.body, onPaper && { color: color.ink }, style]} />;
}

/** Secondary body text. */
export function Muted({ style, onPaper, ...rest }: Props) {
  return <Text {...rest} style={[styles.body, styles.muted, onPaper && { color: color.inkMuted }, style]} />;
}

const styles = StyleSheet.create({
  display: { fontFamily: font.display, fontSize: 40, lineHeight: 42, letterSpacing: -1, color: color.text },
  em: { fontFamily: font.displayItalic, color: color.accent, letterSpacing: -0.5 },
  emOnPaper: { color: color.accent, backgroundColor: color.marker },
  eyebrow: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.6, textTransform: 'uppercase', color: color.muted },
  body: { fontFamily: font.ui, fontSize: 16, lineHeight: 23, color: color.text },
  muted: { color: color.muted, fontSize: 15 },
});
