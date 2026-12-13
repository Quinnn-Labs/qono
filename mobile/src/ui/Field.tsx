import { ComponentRef, forwardRef } from 'react';
import { Text, TextInput, TextInputProps, View } from 'react-native';

import { font, useTheme } from './theme';

export type FieldRef = ComponentRef<typeof TextInput>;

type Props = TextInputProps & { label?: string; hint?: string };

/** A labelled text field on a soft grey fill. */
export const Field = forwardRef<FieldRef, Props>(function Field({ label, hint, style, ...rest }, ref) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={{ fontFamily: font.uiMedium, fontSize: 14, color: t.muted }}>{label}</Text> : null}
      <TextInput
        ref={ref}
        placeholderTextColor={t.faint}
        selectionColor={t.check}
        accessibilityLabel={label}
        {...rest}
        style={[
          {
            minHeight: 54,
            paddingHorizontal: 18,
            paddingVertical: 14,
            borderRadius: 16,
            backgroundColor: t.surface,
            color: t.text,
            fontFamily: font.ui,
            fontSize: 16,
          },
          style,
        ]}
      />
      {hint ? <Text style={{ fontFamily: font.ui, fontSize: 13, color: t.muted }}>{hint}</Text> : null}
    </View>
  );
});
