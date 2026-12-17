import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { avatarUrl, defaultSeed, randomSeed, setAvatarSeed, useAvatar } from '../lib/avatar';
import { message } from '../lib/errors';
import { useSession } from '../lib/session';
import { Avatar } from '../ui/Avatar';
import { PillButton } from '../ui/Buttons';
import { Alert } from '../ui/Popup';
import { Screen, TopBar } from '../ui/Screen';
import { Muted, Title } from '../ui/Text';
import { font, lift, useTheme } from '../ui/theme';

const COUNT = 11;

/** Pick a face: the default, or one of a handful of random ones, with Shuffle for more. */
export default function AvatarPicker() {
  const t = useTheme();
  const { user } = useSession();
  const { width } = useWindowDimensions();
  const current = useAvatar(user);
  const fallback = user ? defaultSeed(user.id) : '';
  const [batch, setBatch] = useState(0);
  const seeds = useMemo(
    () => [fallback, ...Array.from({ length: COUNT }, randomSeed)],
    // A new batch on each Shuffle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fallback, batch],
  );
  const [picked, setPicked] = useState<string | null>(current.seed);
  const [busy, setBusy] = useState(false);

  // Four across on a phone, six on an iPad, so the faces stay face-sized.
  const cols = width >= 700 ? 6 : 4;
  const gap = 12;
  const cell = Math.floor((width - 48 - gap * (cols - 1)) / cols);
  const choice = picked ?? fallback;

  const save = async () => {
    if (!user) return;
    setBusy(true);
    try {
      await setAvatarSeed(user.id, choice === fallback ? null : choice);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.back();
    } catch (err) {
      Alert.alert('Couldn’t save your face', message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<PillButton label="Use this face" icon="check" busy={busy} onPress={save} />}>
      <TopBar />
      <View style={styles.preview}>
        <View style={[styles.ring, lift(t, 2), { borderColor: t.surface }]}>
          <Avatar url={avatarUrl(choice)} name={user?.displayName} size={120} />
        </View>
        <Title style={{ textAlign: 'center' }}>Pick a face</Title>
        <Muted style={{ textAlign: 'center' }}>It shows on your desk, on every device you use.</Muted>
      </View>

      <View style={[styles.grid, { gap }]}>
        {seeds.map((seed, i) => {
          const on = seed === choice;
          return (
            <Pressable
              key={`${batch}-${seed}`}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setPicked(seed);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={i === 0 ? 'Your default face' : `Face ${i + 1}`}
              style={({ pressed }) => [
                styles.cell,
                { width: cell, height: cell, borderRadius: cell / 2, borderColor: on ? t.coral : 'transparent', transform: [{ scale: pressed ? 0.94 : 1 }] },
              ]}
            >
              <Avatar url={avatarUrl(seed)} size={cell - 8} />
              {i === 0 && (
                <View style={[styles.tag, { backgroundColor: t.surface, borderColor: t.line }]}>
                  <Text style={[styles.tagText, { color: t.muted }]}>Default</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>

      <Pressable
        onPress={() => setBatch((b) => b + 1)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.shuffle, { backgroundColor: t.surfaceStrong, opacity: pressed ? 0.7 : 1 }]}
      >
        <Feather name="shuffle" size={16} color={t.text} />
        <Text style={[styles.shuffleText, { color: t.text }]}>Shuffle</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center', gap: 8 },
  ring: { borderRadius: 70, borderWidth: 6, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { alignItems: 'center', justifyContent: 'center', borderWidth: 3 },
  tag: { position: 'absolute', bottom: -6, borderRadius: 8, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1 },
  tagText: { fontFamily: font.uiBold, fontSize: 10 },
  shuffle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'center', borderRadius: 20, height: 40, paddingHorizontal: 18 },
  shuffleText: { fontFamily: font.uiBold, fontSize: 14 },
});
