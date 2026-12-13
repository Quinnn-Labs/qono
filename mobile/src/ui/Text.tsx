import { ReactNode } from 'react';
import { StyleProp, Text, TextProps, TextStyle } from 'react-native';

import { font, useTheme } from './theme';

type Props = TextProps & { style?: StyleProp<TextStyle>; children?: ReactNode };

/** The big serif headline, as on the welcome and delete screens. */
export function Display({ style, ...rest }: Props) {
  const t = useTheme();
  return (
    <Text
      accessibilityRole="header"
      {...rest}
      style={[{ fontFamily: font.display, fontSize: 44, lineHeight: 48, color: t.text, letterSpacing: -0.5 }, style]}
    />
  );
}

/** A serif title: a note's title, a screen's name. */
export function Title({ style, ...rest }: Props) {
  const t = useTheme();
  return <Text {...rest} style={[{ fontFamily: font.display, fontSize: 32, lineHeight: 38, color: t.text }, style]} />;
}

/** Body text. */
export function Body({ style, ...rest }: Props) {
  const t = useTheme();
  return <Text {...rest} style={[{ fontFamily: font.ui, fontSize: 16, lineHeight: 25, color: t.text }, style]} />;
}

/** Secondary text: dates, hints, captions. */
export function Muted({ style, ...rest }: Props) {
  const t = useTheme();
  return <Text {...rest} style={[{ fontFamily: font.ui, fontSize: 15, lineHeight: 22, color: t.muted }, style]} />;
}

/** A small label above a group or field. */
export function Label({ style, ...rest }: Props) {
  const t = useTheme();
  return (
    <Text
      {...rest}
      style={[{ fontFamily: font.uiMedium, fontSize: 13, letterSpacing: 0.4, color: t.muted, textTransform: 'uppercase' }, style]}
    />
  );
}
