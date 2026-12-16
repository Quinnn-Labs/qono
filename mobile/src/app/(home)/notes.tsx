import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { message } from '../../lib/errors';
import { listNotes, Note, NoteKind, preview } from '../../lib/notes';
import { listSubjects, Subject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, noteMenu, startNote } from '../../notes/actions';
import { Chip, IconName, PillButton } from '../../ui/Buttons';
import { Eyebrow, shortDate } from '../../ui/Desk';
import { Illustration } from '../../ui/Illustration';
import { Screen, TopBar } from '../../ui/Screen';
import { Display, Muted, Title } from '../../ui/Text';
import { font, lift, tint, useTheme } from '../../ui/theme';
import { Alert } from '../../ui/Popup';

const kinds: { kind: NoteKind; label: string; icon: IconName; verb: string }[] = [
  { kind: 'typed', label: 'Typed', icon: 'type', verb: 'Type' },
  { kind: 'handwritten', label: 'Written', icon: 'pen-tool', verb: 'Write' },
  { kind: 'lecture', label: 'Lectures', icon: 'mic', verb: 'Record' },
];

const kindIcon: Record<NoteKind, IconName> = { typed: 'type', handwritten: 'pen-tool', lecture: 'mic' };
const kindName: Record<NoteKind, string> = { typed: 'Typed', handwritten: 'Handwritten', lecture: 'Lecture' };

const GAP = 12;

async function load() {
  const [notes, subjects] = await Promise.all([listNotes(), listSubjects()]);
  return { notes, subjects };
}

/** Every note as index cards, grouped by when they last changed, filterable by subject and kind. */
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

  const groups = useMemo(() => group(shown), [shown]);

  // Two index cards side by side on a phone, more on wider screens.
  const columns = width >= 1000 ? 4 : width >= 700 ? 3 : 2;
  const inner = Math.min(width, 1100) - 48;
  const cardWidth = (inner - GAP * (columns - 1)) / columns;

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
  const count = notes?.length ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen wide refreshing={refreshing} onRefresh={refresh}>
        <TopBar />
        <View style={styles.head}>
          <Display>Notes</Display>
          {count > 0 && (
            <Muted>
              {count === 1 ? '1 note' : `${count} notes`}
              {subjects.length > 0 ? ` across ${subjects.length === 1 ? '1 subject' : `${subjects.length} subjects`}` : ''}
            </Muted>
          )}
        </View>

        {notes && notes.length > 0 && (
          <View style={{ gap: 14 }}>
            <View style={[styles.search, { backgroundColor: t.surface, borderColor: t.line }]}>
              <Feather name="search" size={17} color={t.muted} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search your notes"
                placeholderTextColor={t.faint}
                style={[styles.searchInput, { color: t.text }]}
                accessibilityLabel="Search your notes"
                returnKeyType="search"
              />
              {!!query && (
                <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
                  <Feather name="x-circle" size={17} color={t.faint} />
                </Pressable>
              )}
            </View>

            <Segments
              options={[{ key: null, label: 'All' }, ...kinds.map((k) => ({ key: k.kind, label: k.label }))]}
              value={filter}
              onChange={setFilter}
            />

            {subjects.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsOuter} contentContainerStyle={styles.chips}>
                <Chip label="All subjects" on={!subject} onPress={() => setSubject(null)} />
                {subjects.map((s) => (
                  <Chip key={s.id} label={s.name} dot={s.color} on={subject === s.id} onPress={() => setSubject(subject === s.id ? null : s.id)} />
                ))}
              </ScrollView>
            )}
          </View>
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

        {notes && notes.length > 0 && shown.length === 0 && (
          <View style={styles.none}>
            <Feather name="search" size={22} color={t.faint} />
            <Muted style={{ textAlign: 'center' }}>No notes match.</Muted>
          </View>
        )}

        {groups.map((g) => (
          <View key={g.title} style={{ gap: 16 }}>
            <Eyebrow title={g.title} />
            <View style={styles.grid}>
              {g.notes.map((n) => (
                <View key={n.id} style={{ width: cardWidth }}>
                  <NoteCard note={n} subject={n.subjectId ? subjectById.get(n.subjectId) : undefined} onChanged={refresh} />
                </View>
              ))}
            </View>
          </View>
        ))}
        <View style={{ height: 88 }} />
      </Screen>

      {notes && notes.length > 0 && (
        <>
          {adding && <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: tint(t.bg, 0.7) }]} onPress={() => setAdding(false)} accessibilityLabel="Close" />}
          <View style={[styles.fab, { bottom: insets.bottom + 16 }]} pointerEvents="box-none">
            {adding && (
              <View style={[styles.menu, lift(t, 2), { backgroundColor: t.surface }]}>
                {kinds.map((k, i) => (
                  <MenuRow key={k.kind} icon={k.icon} label={`${k.verb} a note`} color={[t.navy, t.coral, t.leaf][i]!} onPress={() => start(k.kind)} />
                ))}
                <View style={[styles.menuHair, { backgroundColor: t.line }]} />
                <MenuRow
                  icon="file-text"
                  label="Import PDF or slides"
                  color={t.sun}
                  onPress={() => {
                    setAdding(false);
                    importDocument(subject);
                  }}
                />
              </View>
            )}
            <Pressable
              onPress={() => setAdding(!adding)}
              disabled={!!creating}
              accessibilityRole="button"
              accessibilityLabel={adding ? 'Close' : 'New note'}
              style={({ pressed }) => [styles.newNote, lift(t, 2), { backgroundColor: t.button, opacity: creating ? 0.6 : pressed ? 0.85 : 1 }]}
            >
              {creating ? (
                <ActivityIndicator color={t.onButton} />
              ) : (
                <Feather name={adding ? 'x' : 'plus'} size={20} color={t.onButton} />
              )}
              {!adding && <Text style={[styles.newNoteText, { color: t.onButton }]}>New note</Text>}
            </Pressable>
          </View>
        </>
      )}
    </View>
  );
}

/** A segmented control: one track, the chosen segment raised out of it. */
function Segments<K>({ options, value, onChange }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  return (
    <View style={[styles.segments, { backgroundColor: t.surfaceStrong }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={String(o.key)}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.segment, on && [lift(t), { backgroundColor: t.surface }]]}
          >
            <Text style={[styles.segmentText, { color: on ? t.text : t.muted, fontFamily: on ? font.uiBold : font.uiMedium }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MenuRow({ icon, label, color, onPress }: { icon: IconName; label: string; color: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.menuRow, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
    >
      <View style={[styles.menuIcon, { backgroundColor: tint(color, 0.14) }]}>
        <Feather name={icon} size={16} color={color} />
      </View>
      <Text style={[styles.menuText, { color: t.text }]}>{label}</Text>
    </Pressable>
  );
}

/** A note as an index card: its subject on top, a serif title, the first lines, and when. */
function NoteCard({ note, subject, onChanged }: { note: Note; subject?: Subject; onChanged: () => void }) {
  const t = useTheme();
  const text = preview(note);
  const waiting = note.kind !== 'typed' && !note.text;
  const color = subject?.color ?? t.faint;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      onLongPress={() => noteMenu(note, onChanged)}
      accessibilityRole="button"
      accessibilityLabel={`${note.title || 'Untitled'}, ${kindName[note.kind]} note${subject ? `, ${subject.name}` : ''}`}
      style={({ pressed }) => [
        styles.card,
        lift(t),
        { backgroundColor: t.surface, transform: [{ scale: pressed ? 0.975 : 1 }] },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={[styles.cardEyebrow, { color: subject ? t.muted : t.faint }]} numberOfLines={1}>
          {subject?.name ?? kindName[note.kind]}
        </Text>
        {note.pinned && <Feather name="bookmark" size={14} color={t.coral} />}
        <Pressable onPress={() => noteMenu(note, onChanged)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`More for ${note.title || 'Untitled'}`}>
          <Feather name="more-horizontal" size={18} color={t.faint} />
        </Pressable>
      </View>
      <Text style={[styles.cardTitle, { color: t.text }]} numberOfLines={3}>
        {note.title || 'Untitled'}
      </Text>
      <Text style={[styles.cardBody, { color: waiting ? t.faint : t.muted }]} numberOfLines={3}>
        {waiting ? (note.kind === 'lecture' ? 'Not transcribed yet' : 'Handwritten') : text || 'Empty note'}
      </Text>
      <View style={[styles.cardFoot, { borderColor: t.line }]}>
        <Feather name={kindIcon[note.kind]} size={13} color={t.faint} />
        <Text style={[styles.cardDate, { color: t.faint }]}>{shortDate(note.updatedAt)}</Text>
        {note.guide && (
          <View style={[styles.guide, { backgroundColor: tint(t.leaf, 0.14) }]}>
            <Feather name="book-open" size={11} color={t.leaf} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** Pinned notes first, then by when they last changed. */
function group(notes: Note[]): { title: string; notes: Note[] }[] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const week = today - 6 * 86_400_000;
  const out = [
    { title: 'Pinned', notes: [] as Note[] },
    { title: 'Today', notes: [] as Note[] },
    { title: 'This week', notes: [] as Note[] },
    { title: 'Earlier', notes: [] as Note[] },
  ];
  for (const n of notes) {
    const at = new Date(n.updatedAt).getTime();
    const i = n.pinned ? 0 : at >= today ? 1 : at >= week ? 2 : 3;
    out[i]!.notes.push(n);
  }
  return out.filter((g) => g.notes.length > 0);
}

function alertError(err: unknown) {
  Alert.alert('Couldn’t make the note', message(err));
}

const styles = StyleSheet.create({
  head: { gap: 4 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 24, borderWidth: 1, paddingHorizontal: 18, height: 48 },
  searchInput: { flex: 1, fontFamily: font.ui, fontSize: 15, height: 48 },
  segments: { flexDirection: 'row', borderRadius: 14, padding: 4 },
  segment: { flex: 1, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 13 },
  chipsOuter: { marginHorizontal: -24 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 24 },
  empty: { alignItems: 'center', gap: 14, marginTop: 8 },
  none: { alignItems: 'center', gap: 10, marginTop: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  card: { minHeight: 176, borderRadius: 20, padding: 16, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  cardEyebrow: { flex: 1, fontFamily: font.uiBold, fontSize: 10, letterSpacing: 1.1, textTransform: 'uppercase' },
  cardTitle: { fontFamily: font.display, fontSize: 18, lineHeight: 23, letterSpacing: -0.2 },
  cardBody: { fontFamily: font.ui, fontSize: 13, lineHeight: 19 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 'auto', paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  cardDate: { flex: 1, fontFamily: font.uiMedium, fontSize: 12 },
  guide: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  fab: { position: 'absolute', right: 24, alignItems: 'flex-end', gap: 12 },
  menu: { borderRadius: 22, paddingVertical: 8, minWidth: 250 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  menuIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  menuText: { fontFamily: font.uiMedium, fontSize: 15 },
  menuHair: { height: StyleSheet.hairlineWidth, marginVertical: 6, marginHorizontal: 16 },
  newNote: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 56, minWidth: 56, justifyContent: 'center', paddingHorizontal: 22, borderRadius: 28 },
  newNoteText: { fontFamily: font.uiBold, fontSize: 15 },
});
