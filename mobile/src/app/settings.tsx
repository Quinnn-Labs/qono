import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { api } from '../api';
import { SOURCE_URL } from '../lib/config';
import { clearKeys, KeySettings, loadKeys, onKeysChange, providers } from '../lib/keys';
import { useSession } from '../lib/session';
import { signOutEverywhere } from '../lib/social';
import { useLoad } from '../lib/useLoad';
import { IconName, PillButton } from '../ui/Buttons';
import { Screen, TopBar } from '../ui/Screen';
import { Label, Muted, Title } from '../ui/Text';
import { font, useTheme } from '../ui/theme';

export default function Settings() {
  const t = useTheme();
  const { user } = useSession();
  const allowance = useLoad(() => api.study.GetAllowance(), []);
  const [keys, setKeys] = useState<KeySettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadKeys().then(setKeys);
    return onKeysChange(setKeys);
  }, []);

  const textKey = keys?.use.text ? keys.keys[keys.use.text] : undefined;
  const aiLine = textKey
    ? `${providers.find((p) => p.id === textKey.provider)?.name}: ${textKey.textModel}`
    : allowance.data?.ai
      ? `This server’s AI: ${allowance.data.model}`
      : 'Offline: add a key for the full AI';

  return (
    <Screen>
      <TopBar />
      <Title>Settings</Title>

      <View style={[styles.group, { backgroundColor: t.surface }]}>
        <Text style={[styles.name, { color: t.text }]}>{user?.displayName || 'You'}</Text>
        <Muted>{user?.email}</Muted>
      </View>

      <Label>AI</Label>
      <View style={[styles.group, { backgroundColor: t.surface, paddingVertical: 4 }]}>
        <Item icon="key" label="AI keys" detail={aiLine} onPress={() => router.push('/keys')} />
      </View>

      <Label>Studying</Label>
      <View style={[styles.group, { backgroundColor: t.surface, paddingVertical: 4 }]}>
        <Item icon="zap" label="Daily goal and reminders" detail="Cards a day, and a nudge to review" onPress={() => router.push('/goal')} />
      </View>

      <Label>Notes</Label>
      <View style={[styles.group, { backgroundColor: t.surface, paddingVertical: 4 }]}>
        <Item icon="trash" label="Bin" detail="Deleted notes, kept for 30 days" onPress={() => router.push('/bin')} />
      </View>

      <PillButton
        kind="ghost"
        label="Sign out"
        icon="log-out"
        busy={busy}
        onPress={async () => {
          setBusy(true);
          await clearKeys();
          await signOutEverywhere();
        }}
      />

      <View style={{ gap: 8, marginTop: 8 }}>
        <Muted>
          Qono is free and open source. Your notes and decks live in your account on Interlude, where only you can read them. AI keys
          stay on this device{process.env.EXPO_OS === 'web' ? ' (in this browser)' : ''}.
        </Muted>
        {SOURCE_URL && (
          <Pressable onPress={() => Linking.openURL(SOURCE_URL)} accessibilityRole="link">
            <Text style={{ fontFamily: font.uiMedium, color: t.link }}>Read the source</Text>
          </Pressable>
        )}
      </View>
    </Screen>
  );
}

function Item({ icon, label, detail, onPress }: { icon: IconName; label: string; detail?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.item, { opacity: pressed ? 0.6 : 1 }]}>
      <Feather name={icon} size={20} color={t.text} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.itemLabel, { color: t.text }]}>{label}</Text>
        {detail ? (
          <Muted style={{ fontSize: 13 }} numberOfLines={1}>
            {detail}
          </Muted>
        ) : null}
      </View>
      <Feather name="chevron-right" size={20} color={t.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: 20, padding: 18, gap: 4 },
  name: { fontFamily: font.display, fontSize: 24 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  itemLabel: { fontFamily: font.uiMedium, fontSize: 16 },
});
