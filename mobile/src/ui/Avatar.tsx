import { useState } from 'react';
import { Image, StyleProp, Text, View, ViewStyle } from 'react-native';

import { font, tint, useTheme } from './theme';

/**
 * A round DiceBear face on a warm wash. Until the image loads, or if it
 * can't, the initials show instead.
 */
export function Avatar({
  url,
  name,
  size = 44,
  style,
}: {
  url: string | null;
  name?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const initials = (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
        { backgroundColor: tint(t.sun, 0.22) },
        style,
      ]}
    >
      {(!url || failed || !loaded) && (
        <Text style={{ position: 'absolute', fontFamily: font.uiBold, fontSize: size * 0.34, color: t.text }}>{initials}</Text>
      )}
      {url && !failed && (
        <Image
          source={{ uri: url }}
          style={{ width: size, height: size }}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      )}
    </View>
  );
}
