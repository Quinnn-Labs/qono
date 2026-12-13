import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import type { IconName } from '../ui/Buttons';
import { font, useTheme } from '../ui/theme';

/** The editor's dark tool sheet, docked at the bottom, as in the design. */
export function ToolSheet({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.sheet, { backgroundColor: t.sheet }]}>
      <View style={[styles.grip, { backgroundColor: t.sheetKeyOn }]} />
      {children}
    </View>
  );
}

/** A rounded key on the tool sheet: an icon or a short label. */
export function ToolKey({
  icon,
  text,
  label,
  on,
  onPress,
  disabled,
  wide,
}: {
  icon?: IconName;
  text?: string;
  label: string;
  on?: boolean;
  onPress: () => void;
  disabled?: boolean;
  wide?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on, disabled: !!disabled }}
      style={({ pressed }) => [
        styles.key,
        wide && styles.wide,
        { backgroundColor: on ? t.sheetKeyOn : t.sheetKey, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      {icon ? (
        <Feather name={icon} size={20} color={t.onSheet} />
      ) : (
        <Text style={[styles.keyText, { color: t.onSheet }]}>{text}</Text>
      )}
    </Pressable>
  );
}

/** A row of tool keys that wraps on narrow screens. */
export function ToolRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 12,
  },
  grip: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, opacity: 0.6, marginBottom: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  key: { width: 52, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  wide: { width: 'auto', paddingHorizontal: 16 },
  keyText: { fontFamily: font.uiBold, fontSize: 16 },
});
