import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import { dueByDeck, listDecks, progress } from '../../lib/data';
import { message } from '../../lib/errors';
import { getGoal } from '../../lib/goal';
import { listNotes, Note, NoteKind, preview } from '../../lib/notes';
import { useSession } from '../../lib/session';
import { listSubjects, Subject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, startNote } from '../../notes/actions';
import type { IconName } from '../../ui/Buttons';
import { Card, Eyebrow, List, NewNotebook, Notebook, Ring, shortDate } from '../../ui/Desk';
import { NAV_CLEARANCE, NavItem, RadialNav } from '../../ui/RadialNav';
import { Screen } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, lift, tint, useTheme } from '../../ui/theme';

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

  const name = user?.displayName?.trim() ?? '';
  const firstName = name.split(' ')[0];
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  const subjectOf = (n: Note) => data?.subjects.find((s) => s.id === n.subjectId);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Screen wide refreshing={refreshing} onRefresh={refresh}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.date, { color: t.muted }]}>
              {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
            <Text style={[styles.hello, { color: t.text }]} accessibilityRole="header">
              {greeting()}
              {firstName ? ',' : ''}
              {firstName ? (
                <Text style={[styles.helloName, { color: t.muted }]}>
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
            style={({ pressed }) => [styles.avatar, { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}
          >
            {initials ? (
              <Text style={[styles.avatarText, { color: t.text }]}>{initials}</Text>
            ) : (
              <Feather name="user" size={18} color={t.text} />
            )}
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
              <Capture icon="type" label="Type" busy={starting === 'typed'} color={t.navy} onPress={() => start('typed')} />
              <Capture icon="pen-tool" label="Write" busy={starting === 'handwritten'} color={t.coral} onPress={() => start('handwritten')} />
              <Capture icon="mic" label="Record" color={t.leaf} onPress={() => start('lecture')} />
              <Capture icon="file-text" label="Import" color={t.sun} onPress={() => importDocument()} />
            </View>

            <Eyebrow title="Subjects" action={data.subjects.length ? 'All notes' : undefined} onAction={() => router.push('/notes')} />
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
            {data.subjects.length === 0 && <Muted>Make a subject for each course, and file notes and decks under it.</Muted>}

            <Eyebrow title="Recent" action={data.notes.length > 5 ? 'See all' : undefined} onAction={() => router.push('/notes')} />
            {data.notes.length === 0 ? (
              <Card>
                <Text style={[styles.emptyTitle, { color: t.text }]}>Your desk is clear.</Text>
                <Muted>Type a note, write one with your pencil, record a lecture, or import a PDF or slides.</Muted>
              </Card>
            ) : (
              <List>
                {data.notes.slice(0, 5).map((n) => (
                  <NoteRow key={n.id} note={n} subject={subjectOf(n)} />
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
 * Today, as the desk's one dark card: the cards still due, the streak, a ring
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
  const ink = t.onSheet;
  const dim = tint(ink, 0.55);
  const faint = tint(ink, 0.14);
  return (
    <View style={[styles.today, lift(t, 2)]}>
      <LinearGradient colors={[t.sheetHigh, t.sheet]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.todayTop}>
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={[styles.todayEyebrow, { color: dim }]}>TODAY</Text>
          <Text style={[styles.todayTitle, { color: ink }]}>
            {due > 0 ? `${due} ${due === 1 ? 'card' : 'cards'} to review` : met ? 'Goal met.' : 'All caught up.'}
          </Text>
          <Pressable
            onPress={() => router.push('/goal')}
            accessibilityRole="button"
            accessibilityLabel={`${streak} day streak. Daily goal and reminders`}
            hitSlop={8}
            style={styles.streak}
          >
            <Feather name="zap" size={14} color={streak > 0 ? t.sun : dim} />
            <Text style={[styles.streakText, { color: streak > 0 ? ink : dim }]}>
              {streak > 0 ? `${streak}-day streak` : 'Start a streak today'}
            </Text>
            <Feather name="chevron-right" size={14} color={dim} />
          </Pressable>
        </View>
        <Ring share={share} color={met ? t.leaf : t.sun} track={faint}>
          <Text style={[styles.ringNum, { color: ink }]}>{done}</Text>
          <Text style={[styles.ringOf, { color: dim }]}>of {goal}</Text>
        </Ring>
      </View>

      <View style={styles.week}>
        {week.map(({ day, count }, i) => {
          const today = i === week.length - 1;
          const hit = goal > 0 && count >= goal;
          return (
            <View key={i} style={styles.weekDay} accessibilityLabel={`${day.toLocaleDateString(undefined, { weekday: 'long' })}: ${count} cards`}>
              <View
                style={[
                  styles.weekDot,
                  { backgroundColor: hit ? t.leaf : count > 0 ? t.sun : faint },
                  today && { borderWidth: 2, borderColor: ink },
                ]}
              />
              <Text style={[styles.weekLabel, { color: today ? ink : dim }]}>{day.toLocaleDateString(undefined, { weekday: 'narrow' })}</Text>
            </View>
          );
        })}
      </View>

      {due > 0 && (
        <Pressable
          onPress={() => router.push('/study/due')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.review, { backgroundColor: ink, opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={[styles.reviewText, { color: t.sheet }]}>Start review</Text>
          <Feather name="arrow-right" size={17} color={t.sheet} />
        </Pressable>
      )}
    </View>
  );
}

/** A way to start a note: a tile with the kind's colour. */
function Capture({ icon, label, color, busy, onPress }: { icon: IconName; label: string; color: string; busy?: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`${label} a note`}
      style={({ pressed }) => [styles.capture, lift(t), { backgroundColor: t.surface, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
    >
      <View style={[styles.captureIcon, { backgroundColor: tint(color, 0.14) }]}>
        {busy ? <ActivityIndicator size="small" color={color} /> : <Feather name={icon} size={20} color={color} />}
      </View>
      <Text style={[styles.captureLabel, { color: t.text }]}>{label}</Text>
    </Pressable>
  );
}

function NoteRow({ note, subject }: { note: Note; subject: Subject | undefined }) {
  const t = useTheme();
  const icon: IconName = note.kind === 'lecture' ? 'mic' : note.kind === 'handwritten' ? 'pen-tool' : 'type';
  const text = preview(note);
  const color = subject?.color ?? t.muted;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      accessibilityRole="button"
      accessibilityLabel={note.title || 'Untitled'}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
    >
      <View style={[styles.rowIcon, { backgroundColor: tint(color, 0.14) }]}>
        <Feather name={icon} size={17} color={color} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.rowTop}>
          <Text style={[styles.rowTitle, { color: t.text }]} numberOfLines={1}>
            {note.title || 'Untitled'}
          </Text>
          <Text style={[styles.rowDate, { color: t.faint }]}>{shortDate(note.updatedAt)}</Text>
        </View>
        <Text style={[styles.rowSub, { color: t.muted }]} numberOfLines={1}>
          {subject ? `${subject.name} · ` : ''}
          {text || 'Empty note'}
        </Text>
      </View>
    </Pressable>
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
  hello: { fontFamily: font.display, fontSize: 38, lineHeight: 44, letterSpacing: -0.6 },
  helloName: { fontFamily: font.displayItalic },
  avatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  avatarText: { fontFamily: font.uiBold, fontSize: 15, letterSpacing: 0.5 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: 24, paddingHorizontal: 18, borderWidth: 1 },
  searchText: { fontFamily: font.ui, fontSize: 15 },
  today: { borderRadius: 28, padding: 22, gap: 22, overflow: 'hidden' },
  todayTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  todayEyebrow: { fontFamily: font.uiBold, fontSize: 11, letterSpacing: 1.6 },
  todayTitle: { fontFamily: font.display, fontSize: 27, lineHeight: 32, letterSpacing: -0.3 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  streakText: { fontFamily: font.uiMedium, fontSize: 14 },
  ringNum: { fontFamily: font.display, fontSize: 26, lineHeight: 28 },
  ringOf: { fontFamily: font.uiMedium, fontSize: 11 },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  weekDay: { alignItems: 'center', gap: 8, flex: 1 },
  weekDot: { width: 14, height: 14, borderRadius: 7 },
  weekLabel: { fontFamily: font.uiMedium, fontSize: 12 },
  review: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 25 },
  reviewText: { fontFamily: font.uiBold, fontSize: 16 },
  quickRow: { flexDirection: 'row', gap: 10 },
  capture: { flex: 1, alignItems: 'center', gap: 10, paddingVertical: 16, borderRadius: 20 },
  captureIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  captureLabel: { fontFamily: font.uiMedium, fontSize: 13 },
  shelfOuter: { marginHorizontal: -24 },
  shelf: { gap: 16, paddingHorizontal: 24, paddingVertical: 10 },
  emptyTitle: { fontFamily: font.display, fontSize: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  rowTitle: { flex: 1, fontFamily: font.display, fontSize: 17 },
  rowDate: { fontFamily: font.ui, fontSize: 12 },
  rowSub: { fontFamily: font.ui, fontSize: 14 },
});
