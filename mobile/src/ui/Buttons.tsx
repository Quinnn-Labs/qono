import { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleProp, Text, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { font, useTheme } from './theme';

export type IconName = ComponentProps<typeof Feather>['name'];

const tap = () => Haptics.selectionAsync().catch(() => {});

/** The design's round button: a filled circle with an icon. */
export function RoundButton({
  icon,
  label,
  onPress,
  size = 44,
  disabled,
  style,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: t.button,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
        style,
      ]}
    >
      <Feather name={icon} size={size * 0.45} color={t.onButton} />
    </Pressable>
  );
}

/** A bare icon, for the top bar's right side. */
export function IconButton({
  icon,
  label,
  onPress,
  color,
  size = 26,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, padding: 4 })}
    >
      <Feather name={icon} size={size} color={color ?? t.text} />
    </Pressable>
  );
}

type PillKind = 'primary' | 'secondary' | 'danger' | 'ghost';

/** A wide rounded button: the delete screen's, and every main action. */
export function PillButton({
  label,
  onPress,
  kind = 'primary',
  icon,
  leading,
  busy,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: PillKind;
  icon?: IconName;
  leading?: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const look = {
    primary: { bg: t.button, fg: t.onButton, border: t.button },
    secondary: { bg: t.surface, fg: t.text, border: t.surface },
    danger: { bg: t.dangerSoft, fg: t.danger, border: t.dangerLine },
    ghost: { bg: 'transparent', fg: t.text, border: t.line },
  }[kind];
  const off = disabled || busy;
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={({ pressed }) => [
        {
          minHeight: 56,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: look.border,
          backgroundColor: look.bg,
          paddingHorizontal: 24,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          opacity: off ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={look.fg} /> : leading ?? (icon && <Feather name={icon} size={18} color={look.fg} />)}
      <Text style={{ fontFamily: font.uiMedium, fontSize: 16, color: look.fg }}>{label}</Text>
    </Pressable>
  );
}

/** A small rounded choice, for filters and options. */
export function Chip({
  label,
  on,
  onPress,
  icon,
  dot,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  icon?: IconName;
  /** A colour dot before the label: a subject's colour. */
  dot?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        height: 36,
        borderRadius: 18,
        backgroundColor: on ? t.button : t.surface,
        borderWidth: 1,
        borderColor: on ? t.button : t.line,
      }}
    >
      {dot && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />}
      {icon && <Feather name={icon} size={14} color={on ? t.onButton : t.text} />}
      <Text style={{ fontFamily: font.uiMedium, fontSize: 14, color: on ? t.onButton : t.text }}>{label}</Text>
    </Pressable>
  );
}

/** A spacer row between buttons. */
export function Row({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}
