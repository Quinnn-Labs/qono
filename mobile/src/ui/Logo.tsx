import { StyleSheet, View } from 'react-native';

import { useTheme } from './theme';

/**
 * Qono's mark, the two o's: a sun disc and a terracotta ring side by side,
 * as on the app icon. Drawn to the given height; it is a little over twice
 * as wide.
 */
export function QonoMark({ size, color, gap = 4 }: { size: number; color?: string; gap?: number }) {
  const t = useTheme();
  // In the icon's units the mark is 76 wide and 36 high: two circles of
  // radius 18, 4 apart, the ring's hole of radius 9.5. `color` draws both
  // in one colour, for use on a coloured ground; `gap` sets them closer.
  const u = size / 36;
  const d = 36 * u;
  return (
    <View style={[styles.row, { gap: gap * u }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: color ?? t.heroFrom }} />
      <View style={{ width: d, height: d, borderRadius: d / 2, borderWidth: 8.5 * u, borderColor: color ?? t.heroTo }} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
