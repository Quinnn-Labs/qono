import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { api } from '../api';
import { message } from '../lib/errors';
import { listNotes, Note, NoteKind, preview, restoreNote } from '../lib/notes';
import { useLoad } from '../lib/useLoad';
import type { IconName } from '../ui/Buttons';
import { Screen, TopBar } from '../ui/Screen';
import { Muted, Title } from '../ui/Text';
import { font, lift, tint, useTheme } from '../ui/theme';
import { Alert } from '../ui/Popup';

const KEEP_DAYS = 30;
const kindIcon: Record<NoteKind, IconName> = { typed: 'type', handwritten: 'pen-tool', lecture: 'mic' };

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

  // Deletes every note in the bin for good, a few at a time. Notes that
  // fail stay in the bin, and the learner is told how many.
  const [emptying, setEmptying] = useState(false);
  const emptyBin = () => {
    if (!notes?.length) return;
    const all = notes.map((n) => n.id);
    Alert.alert(
      all.length === 1 ? 'Delete the note in the bin for good?' : `Delete all ${all.length} notes for good?`,
      'Their pages, recordings and chats go too. This can’t be undone.',
      [
        { text: 'Keep them', style: 'cancel' },
        {
          text: 'Delete all',
          style: 'destructive',
          onPress: async () => {
            setEmptying(true);
            let failed = 0;
            for (let i = 0; i < all.length; i += 3) {
              const done = await Promise.allSettled(all.slice(i, i + 3).map((id) => api.study.DeleteNote(id)));
              failed += done.filter((r) => r.status === 'rejected').length;
            }
            setEmptying(false);
            refresh();
            if (failed) Alert.alert('Some notes are still here', `${failed === 1 ? '1 note' : `${failed} notes`} couldn’t be deleted. Try again in a moment.`);
          },
        },
      ],
    );
  };

  return (
    <Screen>
      <TopBar />
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 6 }}>
          <Title>Bin</Title>
          {notes && notes.length > 0 && <Muted>{notes.length === 1 ? '1 deleted note' : `${notes.length} deleted notes`}</Muted>}
        </View>
        {notes && notes.length > 0 && (
          <Pressable
            onPress={emptyBin}
            disabled={emptying}
            accessibilityRole="button"
            accessibilityLabel="Delete every note in the bin for good"
            style={({ pressed }) => [styles.emptyAll, { backgroundColor: t.dangerSoft, opacity: emptying ? 0.6 : pressed ? 0.7 : 1 }]}
          >
            {emptying ? <ActivityIndicator size="small" color={t.danger} /> : <Feather name="trash-2" size={15} color={t.danger} />}
            <Text style={[styles.actionText, { color: t.danger }]}>{emptying ? 'Deleting…' : 'Delete all'}</Text>
          </Pressable>
        )}
      </View>

      <View style={[styles.info, { backgroundColor: tint(t.sky, 0.12) }]}>
        <Feather name="clock" size={16} color={t.sky} />
        <Text style={[styles.infoText, { color: t.text }]}>
          Notes wait here for {KEEP_DAYS} days, then go for good. Decks made from them stay in Study.
        </Text>
      </View>

      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
      {!notes && !error && <ActivityIndicator color={t.text} style={{ marginTop: 24 }} />}

      {notes?.length === 0 && (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: tint(t.leaf, 0.14) }]}>
            <Feather name="check" size={34} color={t.leaf} />
          </View>
          <Text style={[styles.emptyTitle, { color: t.text }]}>All clear!</Text>
          <Muted style={{ textAlign: 'center', maxWidth: 280 }}>Nothing in the bin. Notes you delete land here, in case you change your mind.</Muted>
        </View>
      )}

      {notes?.map((n) => (
        <BinCard
          key={n.id}
          note={n}
          onRestore={() => restoreNote(n.id).then(refresh, (err) => Alert.alert('Couldn’t restore it', message(err)))}
          onDelete={() => forget(n.id, n.title)}
        />
      ))}
    </Screen>
  );
}

function BinCard({ note, onRestore, onDelete }: { note: Note; onRestore: () => void; onDelete: () => void }) {
  const t = useTheme();
  const text = preview(note);
  const left = daysLeft(note.deletedAt);
  const soon = left <= 3;
  return (
    <View style={[styles.card, lift(t), { backgroundColor: t.surface }]}>
      <View style={styles.cardTop}>
        <View style={[styles.kind, { backgroundColor: t.surfaceStrong }]}>
          <Feather name={kindIcon[note.kind]} size={16} color={t.muted} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.title, { color: t.text }]} numberOfLines={1}>
            {note.title || 'Untitled'}
          </Text>
          <Text style={[styles.left, { color: soon ? t.danger : t.muted }]}>
            {left <= 0 ? 'Goes today' : left === 1 ? '1 day left' : `${left} days left`}
          </Text>
        </View>
      </View>
      {!!text && (
        <Text style={[styles.preview, { color: t.muted }]} numberOfLines={2}>
          {text}
        </Text>
      )}
      <View style={styles.actions}>
        <Pressable
          onPress={onRestore}
          accessibilityRole="button"
          accessibilityLabel={`Restore ${note.title || 'Untitled'}`}
          style={({ pressed }) => [styles.action, { backgroundColor: t.successSoft, opacity: pressed ? 0.7 : 1 }]}
        >
          <Feather name="rotate-ccw" size={15} color={t.success} />
          <Text style={[styles.actionText, { color: t.success }]}>Restore</Text>
        </Pressable>
        <Pressable
          onPress={onDelete}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${note.title || 'Untitled'} for good`}
          style={({ pressed }) => [styles.action, { backgroundColor: t.dangerSoft, opacity: pressed ? 0.7 : 1 }]}
        >
          <Feather name="trash-2" size={15} color={t.danger} />
          <Text style={[styles.actionText, { color: t.danger }]}>Delete</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Days until a deleted note is gone for good. */
function daysLeft(deletedAt: string | null): number {
  if (!deletedAt) return KEEP_DAYS;
  const gone = new Date(deletedAt).getTime() + KEEP_DAYS * 86_400_000;
  return Math.max(0, Math.ceil((gone - Date.now()) / 86_400_000));
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  emptyAll: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, height: 40, paddingHorizontal: 14, marginBottom: 4 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  infoText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14, lineHeight: 19 },
  empty: { alignItems: 'center', gap: 10, marginTop: 40 },
  emptyIcon: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyTitle: { fontFamily: font.display, fontSize: 24 },
  card: { borderRadius: 22, padding: 16, gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  kind: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.display, fontSize: 17 },
  left: { fontFamily: font.uiBold, fontSize: 12 },
  preview: { fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 2 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 14, height: 40 },
  actionText: { fontFamily: font.uiBold, fontSize: 14 },
});
