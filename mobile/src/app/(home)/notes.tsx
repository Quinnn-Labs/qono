import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { message } from '../../lib/errors';
import { listNotes, Note, NoteKind, preview } from '../../lib/notes';
import { listSubjects, Subject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, startNote } from '../../notes/actions';
import { Chip, IconName, PillButton, RoundButton } from '../../ui/Buttons';
import { Card } from '../../ui/Desk';
import { Illustration } from '../../ui/Illustration';
import { Screen, TopBar } from '../../ui/Screen';
import { Display, Muted, Title } from '../../ui/Text';
import { font, lift, useTheme } from '../../ui/theme';

const kinds: { kind: NoteKind; label: string; icon: IconName; verb: string }[] = [
  { kind: 'typed', label: 'Typed', icon: 'type', verb: 'Type' },
  { kind: 'handwritten', label: 'Handwritten', icon: 'pen-tool', verb: 'Write' },
  { kind: 'lecture', label: 'Lectures', icon: 'mic', verb: 'Record' },
];

const kindIcon: Record<NoteKind, IconName> = { typed: 'type', handwritten: 'pen-tool', lecture: 'mic' };

async function load() {
  const [notes, subjects] = await Promise.all([listNotes(), listSubjects()]);
  return { notes, subjects };
}

/** Every note, filterable by subject and kind. */
export default function NotesScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { data, error, refreshing, refresh } = useLoad(load, []);
  const notes = data?.notes;
  const subjects = data?.subjects ?? [];
  const [filter, setFilter] = useState<NoteKind | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [creating, setCreating] = useState<NoteKind | null>(null);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (notes ?? []).filter(
      (n) =>
        (!filter || n.kind === filter) &&
        (!subject || n.subjectId === subject) &&
        (!q || n.title.toLowerCase().includes(q) || preview(n).toLowerCase().includes(q)),
    );
  }, [notes, filter, subject, query]);

  const columns = width >= 1000 ? 3 : width >= 700 ? 2 : 1;

  const start = async (kind: NoteKind) => {
    setAdding(false);
    setCreating(kind);
    try {
      await startNote(kind, subject);
    } catch (err) {
      alertError(err);
    } finally {
      setCreating(null);
    }
  };

  const subjectById = new Map(subjects.map((s) => [s.id, s]));

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen wide refreshing={refreshing} onRefresh={refresh}>
        <TopBar />
        <View style={styles.head}>
          <Display>Notes</Display>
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
            {subjects.length > 0 && (
              <View style={styles.chips}>
                <Chip label="All subjects" on={!subject} onPress={() => setSubject(null)} />
                {subjects.map((s) => (
                  <Chip key={s.id} label={s.name} dot={s.color} on={subject === s.id} onPress={() => setSubject(subject === s.id ? null : s.id)} />
                ))}
              </View>
            )}
            <View style={styles.chips}>
              <Chip label="All kinds" on={!filter} onPress={() => setFilter(null)} />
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
              <NoteCard note={n} icon={kindIcon[n.kind]} subject={n.subjectId ? subjectById.get(n.subjectId) : undefined} />
            </View>
          ))}
        </View>
        <View style={{ height: 80 }} />
      </Screen>

      {notes && notes.length > 0 && (
        <View style={[styles.fab, { bottom: insets.bottom + 16 }]} pointerEvents="box-none">
          {adding && (
            <Pressable
              onPress={() => {
                setAdding(false);
                importDocument(subject);
              }}
              accessibilityRole="button"
              style={[styles.fabOption, lift(t), { backgroundColor: t.button }]}
            >
              <Feather name="file-text" size={16} color={t.onButton} />
              <Text style={[styles.fabText, { color: t.onButton }]}>Import PDF or slides</Text>
            </Pressable>
          )}
          {adding &&
            kinds.map((k) => (
              <Pressable
                key={k.kind}
                onPress={() => start(k.kind)}
                accessibilityRole="button"
                style={[styles.fabOption, lift(t), { backgroundColor: t.button }]}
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

function NoteCard({ note, icon, subject }: { note: Note; icon: IconName; subject?: Subject }) {
  const t = useTheme();
  const text = preview(note);
  const waiting = note.kind !== 'typed' && !note.text;
  return (
    <Card
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      label={`${note.title || 'Untitled'}, ${note.kind} note${subject ? `, ${subject.name}` : ''}`}
      style={styles.card}
    >
      {subject && <View style={[styles.cardStripe, { backgroundColor: subject.color }]} />}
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
        {subject && (
          <Text style={[styles.cardDate, { color: t.muted, marginLeft: 'auto' }]} numberOfLines={1}>
            {subject.name}
          </Text>
        )}
      </View>
    </Card>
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
  card: { minHeight: 150, overflow: 'hidden' },
  cardStripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardTitle: { flex: 1, fontFamily: font.display, fontSize: 22, lineHeight: 27 },
  cardBody: { fontFamily: font.ui, fontSize: 15, lineHeight: 21 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 'auto' },
  cardDate: { fontFamily: font.ui, fontSize: 13 },
  fab: { position: 'absolute', right: 24, alignItems: 'flex-end', gap: 10 },
  fabOption: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, height: 44, borderRadius: 22 },
  fabText: { fontFamily: font.uiMedium, fontSize: 15 },
});
