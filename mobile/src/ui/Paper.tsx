import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { color, radius } from './theme';

type PaperProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Sheets drawn underneath, fanned out: a deck is a stack of cards. */
  stack?: 0 | 1 | 2;
  /** Draw an index card's ruled lines and red margin line. */
  ruled?: boolean;
  /** Tilt in degrees, for a sheet dropped on the desk. */
  tilt?: number;
};

/** A sheet of paper on the desk, with an ink outline. */
export function Paper({ children, style, stack = 0, ruled = false, tilt = 0 }: PaperProps) {
  return (
    <View style={[{ transform: [{ rotate: `${tilt}deg` }] }, stack > 0 && { marginBottom: stack * 5, marginRight: stack * 3 }]}>
      {stack >= 2 && <View style={[styles.sheet, styles.under2]} />}
      {stack >= 1 && <View style={[styles.sheet, styles.under1]} />}
      <View style={[styles.sheet, styles.top, style]}>
        {ruled && <Rules />}
        {children}
      </View>
    </View>
  );
}

/** The ruled lines of an index card: one red line near the top, blue below. */
function Rules() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.marginLine]} />
      {Array.from({ length: 14 }, (_, i) => (
        <View key={i} style={[styles.ruleLine, { top: 62 + i * 30 }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderWidth: 2,
    borderColor: color.ink,
    borderRadius: radius.card,
    backgroundColor: color.paper,
    overflow: 'hidden',
  },
  top: { padding: 18 },
  under1: {
    ...StyleSheet.absoluteFill,
    backgroundColor: color.paperShade,
    transform: [{ translateX: 3 }, { translateY: 5 }, { rotate: '1.2deg' }],
  },
  under2: {
    ...StyleSheet.absoluteFill,
    backgroundColor: color.paperDeep,
    transform: [{ translateX: 6 }, { translateY: 10 }, { rotate: '-1.5deg' }],
  },
  marginLine: { position: 'absolute', left: 0, right: 0, top: 44, height: 1.5, backgroundColor: color.margin },
  ruleLine: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: color.rule, opacity: 0.7 },
});
