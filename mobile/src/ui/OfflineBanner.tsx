import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import { useOffline } from '../lib/offline';
import { font, lift, useTheme } from './theme';

/** A small pill at the top while offline: what's shown is the copy saved on this device. */
export function OfflineBanner() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const offline = useOffline();
  if (!offline) return null;
  return (
    <View pointerEvents="none" style={[styles.wrap, { top: insets.top + 4 }]}>
      <View style={[styles.pill, lift(t), { backgroundColor: t.text }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Feather name="wifi-off" size={13} color={t.bg} />
        <Text style={[styles.text, { color: t.bg }]}>Offline · showing what’s saved on this device</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 100 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  text: { fontFamily: font.uiBold, fontSize: 12 },
});
