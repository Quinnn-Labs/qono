import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';

import { message } from '../lib/errors';
import { createNote, getNote, listNotes, Note, noteDate } from '../lib/notes';
import { useLoad } from '../lib/useLoad';
import type { IconName } from '../ui/Buttons';
import { font, lift, tint, useTheme } from '../ui/theme';
import { InkEditor } from './InkEditor';
import { TypedEditor } from './TypedEditor';

type Size = 'compact' | 'tall';

/**
 * A floating window over a textbook, for the learner's notes in the same
 * subject: pick one, or start one, and write in it while reading. Drag it by
 * its header; switch it between compact and tall; close it to read freely.
 * Notes save as they are written, as in the full editors.
 */
export function NotesWindow({ subjectId, color, onClose }: { subjectId: string; color: string; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [size, setSize] = useState<Size>('compact');
  const [noteId, setNoteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<'typed' | 'handwritten' | null>(null);

  // On a phone the window spans the width; on a tablet it sits to one side.
  const width = Math.min(screen.width - 24, 440);
  const height = Math.round(Math.min(screen.height - insets.top - insets.bottom - 32, size === 'tall' ? screen.height * 0.78 : 380));

  // Where the window sits, dragged by its header on the UI thread.
  const x = useSharedValue(screen.width - width - 12);
  const y = useSharedValue(screen.height - height - insets.bottom - 96);
  const from = useSharedValue({ x: 0, y: 0 });
  // Keep the header on screen, wherever it is let go.
  const minX = 8;
  const maxX = screen.width - width - 8;
  const minY = insets.top + 8;
  const maxY = screen.height - insets.bottom - 64;
  const drag = Gesture.Pan()
    .minDistance(4)
    .onStart(() => {
      from.value = { x: x.value, y: y.value };
    })
    .onUpdate((e) => {
      x.value = from.value.x + e.translationX;
      y.value = from.value.y + e.translationY;
    })
    .onEnd(() => {
      x.value = withSpring(Math.max(minX, Math.min(maxX, x.value)), { damping: 18 });
      y.value = withSpring(Math.max(minY, Math.min(maxY, y.value)), { damping: 18 });
    });
  const placed = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));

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

  const title = noteId ? open.data?.title || 'Untitled' : 'Your notes';

  return (
    <Animated.View
      style={[
        styles.window,
        lift(t, 2),
        {
          width,
          height,
          backgroundColor: t.bg,
          borderColor: t.line,
        },
        placed,
      ]}
    >
      <GestureDetector gesture={drag}>
        <View style={[styles.head, { backgroundColor: t.surface, borderBottomColor: t.line }]}>
          <View style={[styles.grip, { backgroundColor: t.faint }]} />
          <View style={styles.headRow}>
            {noteId ? <HeadKey icon="chevron-left" label="All notes" onPress={back} /> : <View style={[styles.dot, { backgroundColor: color }]} />}
            <Text style={[styles.headTitle, { color: t.text }]} numberOfLines={1}>
              {title}
            </Text>
            <HeadKey
              icon={size === 'compact' ? 'maximize-2' : 'minimize-2'}
              label={size === 'compact' ? 'Make the window taller' : 'Make the window smaller'}
              onPress={() => setSize((s) => (s === 'compact' ? 'tall' : 'compact'))}
            />
            <HeadKey icon="x" label="Close notes" onPress={onClose} />
          </View>
        </View>
      </GestureDetector>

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
    </Animated.View>
  );
}

function HeadKey({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.headKey, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
    >
      <Feather name={icon} size={18} color={t.text} />
    </Pressable>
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
  window: {
    position: 'absolute',
    left: 0,
    top: 0,
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  head: {
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  grip: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: 6,
    opacity: 0.6,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headTitle: { flex: 1, fontFamily: font.uiBold, fontSize: 15, marginLeft: 4 },
  headKey: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
