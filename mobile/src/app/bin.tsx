import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import { api } from '../api';
import { message } from '../lib/errors';
import { listNotes, preview, restoreNote } from '../lib/notes';
import { useLoad } from '../lib/useLoad';
import { PillButton } from '../ui/Buttons';
import { Screen, TopBar } from '../ui/Screen';
import { Muted, Title } from '../ui/Text';
import { font, useTheme } from '../ui/theme';

/** Deleted notes: restore them, or delete them for good. */
export default function Bin() {
  const t = useTheme();
  const { data: notes, error, refresh } = useLoad(() => listNotes({ bin: true }), []);

  const forget = (id: string, title: string) =>
    Alert.alert(`Delete “${title || 'Untitled'}” for good?`, 'Its pages, recording and chat go too. This can’t be undone.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete for good',
        style: 'destructive',
        onPress: () => api.study.DeleteNote(id).then(refresh, (err) => Alert.alert('Couldn’t delete it', message(err))),
      },
    ]);

  return (
    <Screen>
      <TopBar />
      <Title>Bin</Title>
      <Muted>Notes stay here for 30 days. Decks made from them stay in Study.</Muted>
      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
      {!notes && !error && <ActivityIndicator color={t.text} />}
      {notes?.length === 0 && <Muted>The bin is empty.</Muted>}
      {notes?.map((n) => (
        <View key={n.id} style={[styles.card, { backgroundColor: t.surface }]}>
          <Text style={[styles.title, { color: t.text }]}>{n.title || 'Untitled'}</Text>
          {preview(n) ? <Muted numberOfLines={2}>{preview(n)}</Muted> : null}
          <View style={styles.actions}>
            <PillButton
              kind="secondary"
              label="Restore"
              icon="rotate-ccw"
              style={{ flex: 1, backgroundColor: t.bg }}
              onPress={() => restoreNote(n.id).then(refresh, (err) => Alert.alert('Couldn’t restore it', message(err)))}
            />
            <PillButton kind="danger" label="Delete" style={{ flex: 1 }} onPress={() => forget(n.id, n.title)} />
          </View>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, padding: 18, gap: 8 },
  title: { fontFamily: font.display, fontSize: 20 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
});
