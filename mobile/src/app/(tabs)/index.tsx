import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { message } from '../../lib/errors';
import { createNote, listNotes, Note, NoteKind, noteDate, preview } from '../../lib/notes';
import { useSession } from '../../lib/session';
import { useLoad } from '../../lib/useLoad';
import { Chip, IconButton, IconName, PillButton, RoundButton } from '../../ui/Buttons';
import { Illustration } from '../../ui/Illustration';
import { Screen } from '../../ui/Screen';
import { Display, Muted, Title } from '../../ui/Text';
import { font, useTheme } from '../../ui/theme';

const kinds: { kind: NoteKind; label: string; icon: IconName; verb: string }[] = [
  { kind: 'typed', label: 'Typed', icon: 'type', verb: 'Type' },
  { kind: 'handwritten', label: 'Handwritten', icon: 'pen-tool', verb: 'Write' },
  { kind: 'lecture', label: 'Lectures', icon: 'mic', verb: 'Record' },
];

const kindIcon: Record<NoteKind, IconName> = { typed: 'type', handwritten: 'pen-tool', lecture: 'mic' };

export default function NotesScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { user } = useSession();
  const { data: notes, error, refreshing, refresh } = useLoad(() => listNotes(), []);
  const [filter, setFilter] = useState<NoteKind | null>(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState<NoteKind | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (notes ?? []).filter(
      (n) => (!filter || n.kind === filter) && (!q || n.title.toLowerCase().includes(q) || preview(n).toLowerCase().includes(q)),
    );
  }, [notes, filter, query]);

  const columns = width >= 1000 ? 3 : width >= 700 ? 2 : 1;

  const start = async (kind: NoteKind) => {
    setAdding(false);
    if (kind === 'lecture') return router.push('/record');
    setCreating(kind);
    try {
      const note = await createNote(kind);
      router.push({ pathname: '/note/[id]', params: { id: note.id } });
    } catch (err) {
      alertError(err);
    } finally {
      setCreating(null);
    }
  };

  const firstName = user?.displayName?.split(' ')[0];

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen wide refreshing={refreshing} onRefresh={refresh}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Muted>{firstName ? `Hi ${firstName}` : noteDate(new Date().toISOString())}</Muted>
            <Display>Notes</Display>
          </View>
          <IconButton icon="settings" label="Settings" onPress={() => router.push('/settings')} />
        </View>

        {notes && notes.length > 0 && (
          <>
            <View style={[styles.search, { backgroundColor: t.surface }]}>
              <Feather name="search" size={18} color={t.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search your notes"
                placeholderTextColor={t.faint}
                style={[styles.searchInput, { color: t.text }]}
                accessibilityLabel="Search your notes"
                returnKeyType="search"
              />
            </View>
            <View style={styles.chips}>
              <Chip label="All" on={!filter} onPress={() => setFilter(null)} />
              {kinds.map((k) => (
                <Chip key={k.kind} label={k.label} icon={k.icon} on={filter === k.kind} onPress={() => setFilter(k.kind)} />
              ))}
            </View>
          </>
        )}

        {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
        {!notes && !error && <ActivityIndicator color={t.text} style={{ marginTop: 40 }} />}

        {notes && notes.length === 0 && (
          <View style={styles.empty}>
            <Illustration name="thoughts" width={Math.min(width - 48, 300)} />
            <Title style={{ textAlign: 'center' }}>Clear your mind.</Title>
            <Muted style={{ textAlign: 'center', maxWidth: 360 }}>
              Your first note can be typed, handwritten with a pencil, or a recorded lecture.
            </Muted>
            <View style={{ alignSelf: 'stretch', gap: 12, marginTop: 8 }}>
              {kinds.map((k) => (
                <PillButton
                  key={k.kind}
                  kind={k.kind === 'typed' ? 'primary' : 'secondary'}
                  icon={k.icon}
                  label={`${k.verb} a note`}
                  busy={creating === k.kind}
                  onPress={() => start(k.kind)}
                />
              ))}
            </View>
          </View>
        )}

        {notes && notes.length > 0 && shown.length === 0 && <Muted style={{ textAlign: 'center' }}>No notes match.</Muted>}

        <View style={[styles.grid, { gap: 14 }]}>
          {shown.map((n) => (
            <View key={n.id} style={{ width: columns === 1 ? '100%' : `${100 / columns - 2}%` }}>
              <NoteCard note={n} icon={kindIcon[n.kind]} />
            </View>
          ))}
        </View>
        <View style={{ height: 80 }} />
      </Screen>

      {notes && notes.length > 0 && (
        <View style={styles.fab} pointerEvents="box-none">
          {adding &&
            kinds.map((k) => (
              <Pressable
                key={k.kind}
                onPress={() => start(k.kind)}
                accessibilityRole="button"
                style={[styles.fabOption, { backgroundColor: t.button }]}
              >
                <Feather name={k.icon} size={16} color={t.onButton} />
                <Text style={[styles.fabText, { color: t.onButton }]}>{k.verb}</Text>
              </Pressable>
            ))}
          <RoundButton
            icon={adding ? 'x' : 'plus'}
            label={adding ? 'Close' : 'New note'}
            size={64}
            disabled={!!creating}
            onPress={() => setAdding(!adding)}
          />
        </View>
      )}
    </View>
  );
}

function NoteCard({ note, icon }: { note: Note; icon: IconName }) {
  const t = useTheme();
  const text = preview(note);
  const waiting = note.kind !== 'typed' && !note.text;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${note.title || 'Untitled'}, ${note.kind} note`}
      style={({ pressed }) => [styles.card, { backgroundColor: t.surface, opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={styles.cardTop}>
        <Text style={[styles.cardTitle, { color: t.text }]} numberOfLines={2}>
          {note.title || 'Untitled'}
        </Text>
        {note.pinned && <Feather name="bookmark" size={16} color={t.coral} />}
      </View>
      <Text style={[styles.cardBody, { color: waiting ? t.faint : t.muted }]} numberOfLines={3}>
        {waiting ? (note.kind === 'lecture' ? 'Not transcribed yet' : 'Handwritten') : text || 'Empty note'}
      </Text>
      <View style={styles.cardFoot}>
        <Feather name={icon} size={14} color={t.muted} />
        <Text style={[styles.cardDate, { color: t.muted }]}>{shortDate(note.updatedAt)}</Text>
        {note.guide && <Feather name="book-open" size={14} color={t.leaf} />}
      </View>
    </Pressable>
  );
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function alertError(err: unknown) {
  Alert.alert('Couldn’t make the note', message(err));
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, paddingHorizontal: 16, height: 50 },
  searchInput: { flex: 1, fontFamily: font.ui, fontSize: 16, height: 50 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { alignItems: 'center', gap: 14, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { borderRadius: 24, padding: 20, gap: 10, minHeight: 150 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardTitle: { flex: 1, fontFamily: font.display, fontSize: 22, lineHeight: 27 },
  cardBody: { fontFamily: font.ui, fontSize: 15, lineHeight: 21 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 'auto' },
  cardDate: { fontFamily: font.ui, fontSize: 13 },
  fab: { position: 'absolute', right: 24, bottom: 24, alignItems: 'flex-end', gap: 10 },
  fabOption: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, height: 44, borderRadius: 22 },
  fabText: { fontFamily: font.uiMedium, fontSize: 15 },
});
