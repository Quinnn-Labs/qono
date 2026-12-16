import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { dueByDeck, listDecks, progress } from '../../lib/data';
import { message } from '../../lib/errors';
import { getGoal } from '../../lib/goal';
import { listNotes, Note, NoteKind, preview } from '../../lib/notes';
import { useSession } from '../../lib/session';
import { listSubjects, Subject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, startNote } from '../../notes/actions';
import { IconButton, PillButton } from '../../ui/Buttons';
import { Card, GoalBar, NewNotebook, Notebook, QuickAction, Section, WeekStrip } from '../../ui/Desk';
import { NAV_CLEARANCE, NavItem, RadialNav } from '../../ui/RadialNav';
import { Screen } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, useTheme } from '../../ui/theme';

const places: NavItem[] = [
  { href: '/notes', label: 'Notes', icon: 'edit-3' },
  { href: '/ask', label: 'Ask', icon: 'message-circle' },
  { href: '/study', label: 'Study', icon: 'layers' },
];

async function load() {
  const [subjects, notes, decks, due, prog, goal] = await Promise.all([
    listSubjects(),
    listNotes(),
    listDecks(),
    dueByDeck(),
    progress(),
    getGoal(),
  ]);
  const ready = new Set(decks.map((d) => d.id));
  const dueTotal = [...due].reduce((n, [deck, count]) => n + (ready.has(deck) ? count : 0), 0);
  const perSubject = new Map<string, number>();
  for (const n of notes) if (n.subjectId) perSubject.set(n.subjectId, (perSubject.get(n.subjectId) ?? 0) + 1);
  return { subjects, notes, prog, goal, dueTotal, perSubject };
}

/** The desk: today's goal and streak, subjects as notebooks, recent notes. */
export default function DeskScreen() {
  const t = useTheme();
  const { user } = useSession();
  const { data, error, refreshing, refresh } = useLoad(load, []);
  const [starting, setStarting] = useState<NoteKind | null>(null);

  const start = async (kind: NoteKind) => {
    setStarting(kind);
    try {
      await startNote(kind);
    } catch (err) {
      Alert.alert('Couldn’t make the note', message(err));
    } finally {
      setStarting(null);
    }
  };

  const firstName = user?.displayName?.split(' ')[0];
  const subjectOf = (n: Note) => data?.subjects.find((s) => s.id === n.subjectId);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen wide refreshing={refreshing} onRefresh={refresh}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 2 }}>
            <Muted>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</Muted>
            <Text style={[styles.hello, { color: t.text }]} accessibilityRole="header">
              {greeting()}
              {firstName ? `, ${firstName}` : ''}
            </Text>
          </View>
          <IconButton icon="settings" label="Settings" onPress={() => router.push('/settings')} />
        </View>

        <Pressable
          onPress={() => router.push('/search')}
          accessibilityRole="search"
          accessibilityLabel="Search notes, decks and cards"
          style={({ pressed }) => [styles.search, { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.8 : 1 }]}
        >
          <Feather name="search" size={18} color={t.muted} />
          <Text style={[styles.searchText, { color: t.faint }]}>Search notes, decks and cards</Text>
        </Pressable>

        {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
        {!data && !error && <ActivityIndicator color={t.text} style={{ marginTop: 40 }} />}

        {data && (
          <>
            <TodayCard streak={data.prog.streak} done={data.prog.reviewedToday} goal={data.goal} due={data.dueTotal} week={data.prog.week} />

            <View style={styles.quickRow}>
              <QuickAction icon="type" label={starting === 'typed' ? '…' : 'Type'} color={t.navy} onPress={() => start('typed')} />
              <QuickAction icon="pen-tool" label={starting === 'handwritten' ? '…' : 'Write'} color={t.coral} onPress={() => start('handwritten')} />
              <QuickAction icon="mic" label="Record" color={t.leaf} onPress={() => start('lecture')} />
              <QuickAction icon="file-text" label="Import" color={t.sun} onPress={() => importDocument()} />
            </View>

            <Section title="Subjects" action={data.subjects.length ? 'Notes' : undefined} onAction={() => router.push('/notes')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf} style={styles.shelfOuter}>
              {data.subjects.map((s) => (
                <Notebook
                  key={s.id}
                  name={s.name}
                  color={s.color}
                  count={countLabel(data.perSubject.get(s.id) ?? 0)}
                  onPress={() => router.push({ pathname: '/subject/[id]', params: { id: s.id } })}
                />
              ))}
              <NewNotebook onPress={() => router.push('/subject/edit')} />
            </ScrollView>
            {data.subjects.length === 0 && (
              <Muted>Make a subject for each course, and file notes and decks under it.</Muted>
            )}

            <Section title="Recent notes" action={data.notes.length > 4 ? 'All notes' : undefined} onAction={() => router.push('/notes')} />
            {data.notes.length === 0 ? (
              <Card>
                <Text style={[styles.emptyTitle, { color: t.text }]}>Your desk is clear.</Text>
                <Muted>Type a note, write one with your pencil, record a lecture, or import a PDF or slides.</Muted>
              </Card>
            ) : (
              <View style={{ gap: 12 }}>
                {data.notes.slice(0, 4).map((n) => (
                  <NoteRow key={n.id} note={n} subject={subjectOf(n)} />
                ))}
              </View>
            )}
          </>
        )}
        <View style={{ height: NAV_CLEARANCE }} />
      </Screen>
      <RadialNav items={places} />
    </View>
  );
}

function TodayCard({
  streak,
  done,
  goal,
  due,
  week,
}: {
  streak: number;
  done: number;
  goal: number;
  due: number;
  week: { day: Date; count: number }[];
}) {
  const t = useTheme();
  const met = done >= goal;
  return (
    <Card>
      <View style={styles.todayTop}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.todayTitle, { color: t.text }]}>
            {met ? 'Goal met today' : `${done} of ${goal} cards today`}
          </Text>
          <Muted style={{ fontSize: 14 }}>
            {due > 0 ? `${due} ${due === 1 ? 'card is' : 'cards are'} due` : 'Nothing due. Nicely done.'}
          </Muted>
        </View>
        <Pressable
          onPress={() => router.push('/goal')}
          accessibilityRole="button"
          accessibilityLabel={`${streak} day streak. Daily goal and reminders`}
          style={[styles.streak, { backgroundColor: streak > 0 ? t.highlight : t.surfaceStrong }]}
        >
          <Feather name="zap" size={16} color={streak > 0 ? t.sun : t.faint} />
          <Text style={[styles.streakText, { color: t.text }]}>{streak}</Text>
        </Pressable>
      </View>
      <GoalBar done={done} goal={goal} />
      <WeekStrip week={week} goal={goal} />
      {due > 0 && <PillButton label={`Review ${due} due`} icon="play" onPress={() => router.push('/study/due')} />}
    </Card>
  );
}

function NoteRow({ note, subject }: { note: Note; subject: Subject | undefined }) {
  const t = useTheme();
  const icon = note.kind === 'lecture' ? 'mic' : note.kind === 'handwritten' ? 'pen-tool' : 'type';
  const text = preview(note);
  return (
    <Card onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })} label={note.title || 'Untitled'}>
      <View style={styles.noteTop}>
        <Text style={[styles.noteTitle, { color: t.text }]} numberOfLines={1}>
          {note.title || 'Untitled'}
        </Text>
        <Feather name={icon} size={15} color={t.faint} />
      </View>
      {!!text && (
        <Text style={[styles.notePreview, { color: t.muted }]} numberOfLines={2}>
          {text}
        </Text>
      )}
      {subject && (
        <View style={styles.subjectTag}>
          <View style={[styles.dot, { backgroundColor: subject.color }]} />
          <Text style={[styles.subjectText, { color: t.muted }]}>{subject.name}</Text>
        </View>
      )}
    </Card>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function countLabel(n: number): string {
  return n === 1 ? '1 note' : `${n} notes`;
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 12 },
  hello: { fontFamily: font.display, fontSize: 34, lineHeight: 40, letterSpacing: -0.3 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, borderRadius: 16, paddingHorizontal: 16, borderWidth: 1 },
  searchText: { fontFamily: font.ui, fontSize: 16 },
  todayTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  todayTitle: { fontFamily: font.display, fontSize: 21 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38, borderRadius: 19 },
  streakText: { fontFamily: font.uiBold, fontSize: 16 },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between' },
  shelfOuter: { marginHorizontal: -24 },
  shelf: { gap: 16, paddingHorizontal: 24, paddingVertical: 10 },
  emptyTitle: { fontFamily: font.display, fontSize: 20 },
  noteTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  noteTitle: { flex: 1, fontFamily: font.display, fontSize: 18 },
  notePreview: { fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
  subjectTag: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  subjectText: { fontFamily: font.uiMedium, fontSize: 12 },
});
