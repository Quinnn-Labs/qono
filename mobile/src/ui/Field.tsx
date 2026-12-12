import { ComponentRef, forwardRef } from 'react';
import { StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';

import { color, font } from './theme';

type Props = TextInputProps & { label: string; hint?: string };

export type FieldRef = ComponentRef<typeof TextInput>;

/** A labelled input written on paper. */
export const Field = forwardRef<FieldRef, Props>(function Field({ label, hint, style, ...rest }, ref) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={ref}
        placeholderTextColor={color.inkMuted + '99'}
        selectionColor={color.accent}
        accessibilityLabel={label}
        {...rest}
        style={[styles.input, style]}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', color: color.inkMuted },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 2,
    borderColor: color.ink,
    borderRadius: 10,
    backgroundColor: '#fffbf3',
    color: color.ink,
    fontFamily: font.ui,
    fontSize: 16,
  },
  hint: { fontFamily: font.ui, fontSize: 13, color: color.inkMuted },
});
