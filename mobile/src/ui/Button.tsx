import { ReactNode, useState } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';

import { color, font, radius, shadowOffset } from './theme';

type Variant = 'lamp' | 'ink' | 'paper' | 'ghost';

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
};

/**
 * A printed button with a hard shadow that it presses down into.
 *
 * lamp: the one main action on a screen, lit by the lamp.
 * ink: the main action on a sheet of paper.
 * paper: a secondary action in the dark room.
 * ghost: a quiet action.
 */
export function Button({ label, onPress, variant = 'lamp', icon, busy, disabled, style, accessibilityHint }: Props) {
  const [down, setDown] = useState(false);
  const off = disabled || busy;
  const hard = variant !== 'ghost';
  const press = () => {
    Haptics.selectionAsync().catch(() => {});
    onPress();
  };
  const fg = variant === 'ink' ? color.paper : variant === 'ghost' ? color.text : variant === 'paper' ? color.ink : '#fff';

  return (
    <Pressable
      onPress={press}
      onPressIn={() => setDown(true)}
      onPressOut={() => setDown(false)}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={[styles.wrap, off && { opacity: 0.5 }, style]}
    >
      {hard && <View style={[styles.shadow, variant === 'ink' ? { backgroundColor: color.accent } : null]} />}
      <View style={[styles.face, faceStyle[variant], down && hard && styles.pressed]}>
        {variant === 'lamp' && (
          <LinearGradient
            colors={[color.accent, color.accent2]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}
        {busy ? <ActivityIndicator color={fg} /> : icon}
        <Text style={[styles.label, { color: fg }]}>{label}</Text>
      </View>
    </Pressable>
  );
}

const faceStyle = StyleSheet.create({
  lamp: { borderColor: color.ink },
  ink: { backgroundColor: color.ink, borderColor: color.ink },
  paper: { backgroundColor: color.paper, borderColor: color.ink },
  ghost: { backgroundColor: 'transparent', borderColor: color.lineStrong },
});

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch' },
  shadow: {
    position: 'absolute',
    left: shadowOffset,
    top: shadowOffset,
    right: -shadowOffset,
    bottom: -shadowOffset,
    borderRadius: radius.button,
    backgroundColor: color.paper,
    borderWidth: 2,
    borderColor: color.ink,
  },
  face: {
    minHeight: 54,
    paddingHorizontal: 20,
    borderRadius: radius.button,
    borderWidth: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  pressed: { transform: [{ translateX: shadowOffset }, { translateY: shadowOffset }] },
  label: { fontFamily: font.uiBold, fontSize: 17, letterSpacing: 0.1 },
});
