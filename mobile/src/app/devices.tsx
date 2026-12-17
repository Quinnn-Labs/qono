import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { checkIn, DeviceKind, forgetDevice, listDevices, SignedInDevice } from '../lib/devices';
import { message } from '../lib/errors';
import { useLoad } from '../lib/useLoad';
import type { IconName } from '../ui/Buttons';
import { List } from '../ui/Desk';
import { Alert } from '../ui/Popup';
import { Screen, TopBar } from '../ui/Screen';
import { Muted, Title } from '../ui/Text';
import { font, tint, useTheme } from '../ui/theme';

const kindIcon: Record<DeviceKind, IconName> = { phone: 'smartphone', tablet: 'tablet', desktop: 'monitor', web: 'globe' };

/** Every device the learner is signed in on. */
export default function Devices() {
  const t = useTheme();
  const { data, error, refresh, refreshing } = useLoad(async () => {
    // So this device is on the list even on its very first open.
    await checkIn();
    return listDevices();
  }, []);

  const forget = (d: SignedInDevice) =>
    Alert.alert(
      `Remove ${d.name} from the list?`,
      'This only takes it off the list. If it’s still signed in, it comes back the next time it opens Qono. To sign it out, open Settings on that device.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => forgetDevice(d.id).then(refresh, (err) => Alert.alert('Couldn’t remove it', message(err))),
        },
      ],
    );

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <TopBar />
      <View style={{ gap: 6 }}>
        <Title>Your devices</Title>
        {data && data.length > 0 && <Muted>{data.length === 1 ? 'Signed in on 1 device' : `Signed in on ${data.length} devices`}</Muted>}
      </View>

      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
      {!data && !error && <ActivityIndicator color={t.text} style={{ marginTop: 24 }} />}

      {data && data.length > 0 && (
        <List>
          {data.map((d) => (
            <View key={d.id} style={styles.row}>
              <View style={[styles.icon, { backgroundColor: tint(d.current ? t.leaf : t.sky, 0.16) }]}>
                <Feather name={kindIcon[d.kind]} size={20} color={d.current ? t.leaf : t.sky} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={styles.nameLine}>
                  <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                    {d.name}
                  </Text>
                  {d.current && (
                    <View style={[styles.badge, { backgroundColor: tint(t.leaf, 0.16) }]}>
                      <Text style={[styles.badgeText, { color: t.leaf }]}>This device</Text>
                    </View>
                  )}
                </View>
                <Text style={[styles.detail, { color: t.muted }]} numberOfLines={1}>
                  {[d.os, d.current ? 'Active now' : lastSeen(d.lastSeen)].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {!d.current && (
                <Pressable
                  onPress={() => forget(d)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${d.name} from the list`}
                  style={({ pressed }) => [styles.remove, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
                >
                  <Feather name="x" size={18} color={t.faint} />
                </Pressable>
              )}
            </View>
          ))}
        </List>
      )}

      <View style={[styles.info, { backgroundColor: tint(t.sky, 0.12) }]}>
        <Feather name="info" size={16} color={t.sky} />
        <Text style={[styles.infoText, { color: t.text }]}>
          A device shows up here when it opens Qono signed in, and leaves when it signs out.
        </Text>
      </View>
    </Screen>
  );
}

/** "Active today", "Active yesterday", "Active 3 days ago", "Active 12 Mar". */
function lastSeen(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days <= 0) return `Active ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  if (days === 1) return 'Active yesterday';
  if (days < 7) return `Active ${days} days ago`;
  return `Active ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  icon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, fontFamily: font.uiBold, fontSize: 16 },
  badge: { borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { fontFamily: font.uiBold, fontSize: 11 },
  detail: { fontFamily: font.ui, fontSize: 13 },
  remove: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  info: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 16, padding: 14 },
  infoText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14, lineHeight: 20 },
});
