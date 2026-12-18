import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { dueByDeck, listDecks, progress } from '../../lib/data';
import { message } from '../../lib/errors';
import { getGoal } from '../../lib/goal';
import { Note, NoteKind, notesPerSubject, recentNotes } from '../../lib/notes';
import { useAvatar } from '../../lib/avatar';
import { useSession } from '../../lib/session';
import { listSubjects } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, startNote } from '../../notes/actions';
import { Avatar } from '../../ui/Avatar';
import { Card, Eyebrow, HeroCard, List, NewNotebook, Notebook, Ring, WeekDots } from '../../ui/Desk';
import { NAV_CLEARANCE, NavItem, RadialNav } from '../../ui/RadialNav';
import { CaptureTile, NoteRow } from '../../ui/Rows';
import { Screen } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, tint, useTheme } from '../../ui/theme';
import { Alert } from '../../ui/Popup';

const places: NavItem[] = [
  { href: '/notes', label: 'Notes', icon: 'edit-3' },
  { href: '/ask', label: 'Ask', icon: 'message-circle' },
  { href: '/study', label: 'Study', icon: 'layers' },
];

/** Recent notes shown on the desk; one more is fetched to know whether to offer "See all". */
const RECENT = 5;

async function load() {
  // Only what the desk shows: counts come from the server, and just the
  // newest notes are fetched, not every note with its whole text.
  const [subjects, notes, perSubject, decks, due, prog, goal] = await Promise.all([
    listSubjects(),
    recentNotes(RECENT + 1),
    notesPerSubject(),
    listDecks(),
    dueByDeck(),
    progress(),
    getGoal(),
  ]);
  const ready = new Set(decks.map((d) => d.id));
  const dueTotal = [...due].reduce((n, [deck, count]) => n + (ready.has(deck) ? count : 0), 0);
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

  const name = user?.displayName?.trim() ?? '';
  const firstName = name.split(' ')[0];
  const avatar = useAvatar(user);
  const recent = RECENT;
  const subjectOf = (n: Note) => data?.subjects.find((s) => s.id === n.subjectId);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.date, { color: t.muted }]}>
              {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
            <Text style={[styles.hello, { color: t.text }]} accessibilityRole="header">
              {greeting()}
              {firstName ? ',' : ''}
              {firstName ? (
                <Text style={[styles.helloName, { color: t.coral }]}>
                  {'\n'}
                  {firstName}
                </Text>
              ) : null}
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            hitSlop={8}
            style={({ pressed }) => [styles.avatar, { borderColor: t.surface, opacity: pressed ? 0.7 : 1 }]}
          >
            <Avatar url={avatar.url} name={name} size={44} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push('/search')}
          accessibilityRole="search"
          accessibilityLabel="Search notes, decks and cards"
          style={({ pressed }) => [styles.search, { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.8 : 1 }]}
        >
          <Feather name="search" size={17} color={t.muted} />
          <Text style={[styles.searchText, { color: t.faint }]}>Search notes, decks and cards</Text>
        </Pressable>

        {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
        {!data && !error && <ActivityIndicator color={t.text} style={{ marginTop: 40 }} />}

        {data && (
          <>
            <TodayCard streak={data.prog.streak} done={data.prog.reviewedToday} goal={data.goal} due={data.dueTotal} week={data.prog.week} />

            <Eyebrow title="Capture" />
            <View style={styles.quickRow}>
              <CaptureTile icon="type" label="Type" busy={starting === 'typed'} color={t.navy} onPress={() => start('typed')} />
              <CaptureTile icon="pen-tool" label="Write" busy={starting === 'handwritten'} color={t.coral} onPress={() => start('handwritten')} />
              <CaptureTile icon="mic" label="Record" color={t.leaf} onPress={() => start('lecture')} />
              <CaptureTile icon="file-text" label="Import" color={t.sun} onPress={() => importDocument()} />
            </View>

            <Eyebrow title="Subjects" action={data.subjects.length ? 'All notes' : undefined} onAction={() => router.push('/notes')} />
            {/* A shelf that runs off the screen's edges. */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.shelf}
              style={styles.shelfOuter}
            >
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
            {data.subjects.length === 0 && <Muted>Make a subject for each course, and file notes and decks under it.</Muted>}

            <Eyebrow title="Recent" action={data.notes.length > recent ? 'See all' : undefined} onAction={() => router.push('/notes')} />
            {data.notes.length === 0 ? (
              <Card>
                <Text style={[styles.emptyTitle, { color: t.text }]}>Your desk is clear.</Text>
                <Muted>Type a note, write one with your pencil, record a lecture, or import a PDF or slides.</Muted>
              </Card>
            ) : (
              <List>
                {data.notes.slice(0, recent).map((n) => (
                  <NoteRow key={n.id} note={n} subject={subjectOf(n)} onChanged={refresh} />
                ))}
              </List>
            )}
          </>
        )}
        <View style={{ height: NAV_CLEARANCE }} />
      </Screen>
      <RadialNav items={places} />
    </View>
  );
}

/**
 * Today, as the desk's one bright card: the cards still due, the streak, a ring
 * for the daily goal, and the week's habit underneath.
 */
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
  const share = goal > 0 ? done / goal : 0;
  const ink = t.onHero;
  const dim = tint(ink, 0.82);
  const faint = tint(ink, 0.28);
  return (
    <HeroCard>
      <View style={styles.todayTop}>
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={[styles.todayEyebrow, { color: dim }]}>TODAY</Text>
          <Text style={[styles.todayTitle, { color: ink }]}>
            {due > 0 ? `${due} ${due === 1 ? 'card' : 'cards'} to review` : met ? 'Goal met!' : 'All caught up!'}
          </Text>
          <Pressable
            onPress={() => router.push('/goal')}
            accessibilityRole="button"
            accessibilityLabel={`${streak} day streak. Daily goal and reminders`}
            hitSlop={8}
            style={[styles.streak, { backgroundColor: tint(ink, 0.22) }]}
          >
            <Feather name="zap" size={14} color={ink} />
            <Text style={[styles.streakText, { color: ink }]}>{streak > 0 ? `${streak}-day streak` : 'Start a streak'}</Text>
          </Pressable>
        </View>
        <Ring share={share} color={ink} track={faint} size={96} stroke={9}>
          <Text style={[styles.ringNum, { color: ink }]}>{done}</Text>
          <Text style={[styles.ringOf, { color: dim }]}>of {goal}</Text>
        </Ring>
      </View>

      <WeekDots week={week} goal={goal} />

      {due > 0 && (
        <Pressable
          onPress={() => router.push('/study/due')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.review, { backgroundColor: ink, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
        >
          <Text style={[styles.reviewText, { color: t.heroTo }]}>Start review</Text>
          <Feather name="arrow-right" size={18} color={t.heroTo} />
        </Pressable>
      )}
    </HeroCard>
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
  head: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 16, marginBottom: 4 },
  date: { fontFamily: font.uiBold, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase' },
  hello: { fontFamily: font.display, fontSize: 34, lineHeight: 42, letterSpacing: -0.4 },
  helloName: { fontFamily: font.display },
  avatar: { borderRadius: 26, borderWidth: 3, marginTop: 2 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: 24, paddingHorizontal: 18, borderWidth: 1 },
  searchText: { fontFamily: font.ui, fontSize: 15 },
  todayTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  todayEyebrow: { fontFamily: font.uiBold, fontSize: 11, letterSpacing: 1.6 },
  todayTitle: { fontFamily: font.display, fontSize: 26, lineHeight: 32 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, height: 30, borderRadius: 15 },
  streakText: { fontFamily: font.uiBold, fontSize: 13 },
  ringNum: { fontFamily: font.display, fontSize: 28, lineHeight: 32 },
  ringOf: { fontFamily: font.uiMedium, fontSize: 11 },
  review: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 25 },
  reviewText: { fontFamily: font.uiBold, fontSize: 16 },
  quickRow: { flexDirection: 'row', gap: 10 },
  shelfOuter: { marginHorizontal: -24 },
  shelf: { gap: 16, paddingHorizontal: 24, paddingVertical: 10 },
  emptyTitle: { fontFamily: font.display, fontSize: 20 },
});
