import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { color, font } from './theme';

/** The Qono wordmark: an index card with its red line, and the name. */
export function Wordmark({ size = 26 }: { size?: number }) {
  return (
    <View style={styles.mark} accessibilityRole="header" accessibilityLabel="Qono">
      <View style={[styles.card, { width: size * 0.95, height: size * 0.68 }]}>
        <View style={styles.cardLine} />
      </View>
      <Text style={[styles.word, { fontSize: size, lineHeight: size * 1.1 }]}>qono</Text>
    </View>
  );
}

/** A screen's top row: back (or the wordmark) on the left, actions right. */
export function TopBar({ back, right }: { back?: boolean | string; right?: ReactNode }) {
  return (
    <View style={styles.bar}>
      {back ? (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          style={styles.back}
        >
          <Text style={styles.backArrow}>←</Text>
          <Text style={styles.backText}>{typeof back === 'string' ? back : 'Back'}</Text>
        </Pressable>
      ) : (
        <Wordmark />
      )}
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  card: {
    backgroundColor: color.paper,
    borderRadius: 3,
    transform: [{ rotate: '-10deg' }],
    justifyContent: 'flex-start',
    paddingTop: 4,
  },
  cardLine: { height: 1.5, backgroundColor: color.accent },
  word: { fontFamily: font.displayItalic, color: color.text, letterSpacing: -0.5 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  backArrow: { fontFamily: font.uiBold, fontSize: 20, color: color.text },
  backText: { fontFamily: font.uiMedium, fontSize: 16, color: color.text },
});
