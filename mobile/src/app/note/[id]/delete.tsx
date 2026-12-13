import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { message } from '../../../lib/errors';
import { binNote } from '../../../lib/notes';
import { PillButton } from '../../../ui/Buttons';
import { Illustration } from '../../../ui/Illustration';
import { Screen, TopBar } from '../../../ui/Screen';
import { Display, Muted } from '../../../ui/Text';
import { useTheme } from '../../../ui/theme';

/** "You sure about this?": moving a note to the bin, as in the design. */
export default function DeleteNote() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    try {
      await binNote(id);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.dismissAll();
      router.replace('/');
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <Screen scroll={false} footer={<PillButton kind="danger" label="Delete this note" onPress={remove} busy={busy} />}>
      <TopBar />
      <View style={styles.page}>
        <Illustration name="tangle" width={Math.min(width - 24, 380)} />
        <View style={styles.words}>
          <Display style={styles.center}>You sure{'\n'}about this?</Display>
          <Muted style={styles.center}>If you delete this note, fret not: you can still find it in the bin for 30 days.</Muted>
          {error && <Muted style={[styles.center, { color: t.danger }]}>{error}</Muted>}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'space-evenly' },
  words: { gap: 18, alignItems: 'center' },
  center: { textAlign: 'center' },
});
