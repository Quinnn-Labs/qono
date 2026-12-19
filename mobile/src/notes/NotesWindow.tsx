import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { message } from '../lib/errors';
import { createNote, getNote, listNotes, Note, noteDate } from '../lib/notes';
import { useLoad } from '../lib/useLoad';
import type { IconName } from '../ui/Buttons';
import { font, tint, useTheme } from '../ui/theme';
import { FloatingWindow, HeadKey } from './FloatingWindow';
import { InkEditor } from './InkEditor';
import { TypedEditor } from './TypedEditor';

/**
 * A floating window over a textbook, for the learner's notes in the same
 * subject: pick one, or start one, and write in it while reading. Drag it by
 * its header; switch it between compact and tall; close it to read freely.
 * Notes save as they are written, as in the full editors.
 */
export function NotesWindow({ subjectId, color, onClose }: { subjectId: string; color: string; onClose: () => void }) {
  const t = useTheme();
  const [noteId, setNoteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<'typed' | 'handwritten' | null>(null);

  const notes = useLoad(async () => (await listNotes()).filter((n) => n.subjectId === subjectId && n.kind !== 'lecture'), [subjectId], {
    once: true,
  });
  const open = useLoad(() => (noteId ? getNote(noteId) : Promise.resolve(null)), [noteId], { once: true });

  const start = async (kind: 'typed' | 'handwritten') => {
    setStarting(kind);
    setError(null);
    try {
      const n = await createNote(kind, { subject_id: subjectId });
      setNoteId(n.id);
    } catch (err) {
      setError(message(err));
    } finally {
      setStarting(null);
    }
  };

  const back = () => {
    setNoteId(null);
    notes.refresh();
  };

  return (
    <FloatingWindow
      title={noteId ? open.data?.title || 'Untitled' : 'Your notes'}
      leading={noteId ? <HeadKey icon="chevron-left" label="All notes" onPress={back} /> : <View style={[styles.dot, { backgroundColor: color }]} />}
      closeLabel="Close notes"
      onClose={onClose}
    >
      {noteId ? (
        open.data ? (
          <View style={{ flex: 1 }}>
            {open.data.kind === 'handwritten' ? (
              <InkEditor key={open.data.id} note={open.data} embedded />
            ) : (
              <TypedEditor key={open.data.id} note={open.data} embedded />
            )}
          </View>
        ) : (
          <Centered>{open.error ? <Text style={{ color: t.danger }}>{open.error}</Text> : <ActivityIndicator color={t.text} />}</Centered>
        )
      ) : (
        <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          <View style={styles.newRow}>
            <NewKey icon="type" label="New typed note" busy={starting === 'typed'} color={t.navy} onPress={() => start('typed')} />
            <NewKey icon="pen-tool" label="New handwritten note" busy={starting === 'handwritten'} color={t.coral} onPress={() => start('handwritten')} />
          </View>
          {error && <Text style={[styles.error, { color: t.danger }]}>{error}</Text>}
          {notes.error && <Text style={[styles.error, { color: t.danger }]}>{notes.error}</Text>}
          {!notes.data && !notes.error && <ActivityIndicator color={t.text} style={{ marginTop: 16 }} />}
          {notes.data?.length === 0 && <Text style={[styles.empty, { color: t.muted }]}>No notes in this subject yet. Start one above.</Text>}
          {notes.data?.map((n) => (
            <NoteItem key={n.id} note={n} onPress={() => setNoteId(n.id)} />
          ))}
        </ScrollView>
      )}
    </FloatingWindow>
  );
}

function NewKey({ icon, label, color, busy, onPress }: { icon: IconName; label: string; color: string; busy: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.newKey, { backgroundColor: tint(color, 0.12), opacity: pressed ? 0.7 : 1 }]}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : <Feather name={icon} size={16} color={color} />}
      <Text style={[styles.newKeyText, { color: t.text }]} numberOfLines={1}>
        {label.replace('New ', '')}
      </Text>
    </Pressable>
  );
}

function NoteItem({ note, onPress }: { note: Note; onPress: () => void }) {
  const t = useTheme();
  const preview = note.text.trim().split('\n')[0] ?? '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={note.title || 'Untitled'}
      style={({ pressed }) => [styles.item, { backgroundColor: pressed ? t.surfaceStrong : t.surface }]}
    >
      <Feather name={note.kind === 'handwritten' ? 'pen-tool' : 'type'} size={16} color={t.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.itemTitle, { color: t.text }]} numberOfLines={1}>
          {note.title || 'Untitled'}
        </Text>
        <Text style={[styles.itemSub, { color: t.muted }]} numberOfLines={1}>
          {preview || noteDate(note.updatedAt)}
        </Text>
      </View>
      <Feather name="chevron-right" size={16} color={t.faint} />
    </Pressable>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginLeft: 8,
    marginRight: 4,
  },
  list: { padding: 12, gap: 8 },
  newRow: { flexDirection: 'row', gap: 8 },
  newKey: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 14,
  },
  newKeyText: { fontFamily: font.uiBold, fontSize: 13 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  itemTitle: { fontFamily: font.uiBold, fontSize: 15 },
  itemSub: { fontFamily: font.ui, fontSize: 12 },
  empty: {
    fontFamily: font.ui,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
  },
  error: { fontFamily: font.uiMedium, fontSize: 13 },
});
