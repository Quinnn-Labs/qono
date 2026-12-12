import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';

import { color, font } from './theme';

type Tone = 'go' | 'stop' | 'ink' | 'accent' | 'muted';

const tones: Record<Tone, string> = {
  go: color.go,
  stop: color.stop,
  ink: color.ink,
  accent: color.accent,
  muted: color.inkMuted,
};

/** A rubber stamp: a tilted, outlined word pressed onto paper. */
export function Stamp({ label, tone = 'ink', tilt = -8, size = 'md', style }: {
  label: string;
  tone?: Tone;
  tilt?: number;
  size?: 'sm' | 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}) {
  const c = tones[tone];
  return (
    <View style={[styles.stamp, sizes[size], { borderColor: c, transform: [{ rotate: `${tilt}deg` }] }, style]}>
      <Text style={[styles.text, text[size], { color: c }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stamp: { alignSelf: 'flex-start', borderRadius: 6 },
  text: { fontFamily: font.monoBold, textTransform: 'uppercase' },
});

const sizes = StyleSheet.create({
  sm: { borderWidth: 1.5, paddingHorizontal: 6, paddingVertical: 2 },
  md: { borderWidth: 2.5, paddingHorizontal: 10, paddingVertical: 4 },
  lg: { borderWidth: 4, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 10 },
});

const text = StyleSheet.create({
  sm: { fontSize: 10, letterSpacing: 1.2 },
  md: { fontSize: 14, letterSpacing: 2 },
  lg: { fontSize: 30, letterSpacing: 3 },
});
