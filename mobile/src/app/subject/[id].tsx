import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { dueByDeck, listDecks } from '../../lib/data';
import { message } from '../../lib/errors';
import { listNotes, NoteKind } from '../../lib/notes';
import { deleteSource, listSources, Source, sourceSize } from '../../lib/sources';
import { finishedQuizzes, makeQuiz } from '../../lib/quizzes';
import { getSubject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, startNote } from '../../notes/actions';
import { BookCover } from '../../ui/BookCover';
import { IconButton } from '../../ui/Buttons';
import { Eyebrow, List, shortDate } from '../../ui/Desk';
import { CaptureTile, NoteRow } from '../../ui/Rows';
import { Screen, TopBar } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, lift, shade, tint, useTheme } from '../../ui/theme';
import { Alert } from '../../ui/Popup';

async function load(id: string) {
  const [subject, notes, decks, due, sources] = await Promise.all([getSubject(id), listNotes(), listDecks(), dueByDeck(), listSources(id)]);
  const mine = decks.filter((d) => d.subjectId === id);
  return {
    subject,
    notes: notes.filter((n) => n.subjectId === id),
    decks: mine,
    due: mine.reduce((n, d) => n + (due.get(d.id) ?? 0), 0),
    dueByDeck: due,
    sources,
  };
}

/** One subject: its notes, decks and documents, and new notes filed under it. */
export default function SubjectScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, refreshing, refresh } = useLoad(() => load(id), [id]);
  const [starting, setStarting] = useState<NoteKind | null>(null);
  const pastQuizzes = useLoad(() => finishedQuizzes(id), [id]);
  const [quizzing, setQuizzing] = useState(false);

  // Quiz yourself: pick how many questions, and the AI writes them from the
  // subject's notes and resources.
  const quiz = async (n: 5 | 10 | 20) => {
    setQuizzing(true);
    try {
      const made = await makeQuiz(id, n);
      router.push({ pathname: '/subject-quiz/[id]', params: { id: made } });
    } catch (err) {
      Alert.alert('Couldn’t make a quiz', message(err));
    } finally {
      setQuizzing(false);
    }
  };
  const askQuiz = () => {
    const last = pastQuizzes.data?.[0];
    Alert.alert(
      'Quiz yourself',
      `How many questions? They come from your notes and resources here.${last ? ` Last time you got ${last.score ?? 0} of ${last.total} (${shortDate(last.finishedAt ?? last.createdAt)}).` : ''}`,
      [
        { text: '5 questions', onPress: () => quiz(5) },
        { text: '10 questions', onPress: () => quiz(10) },
        { text: '20 questions', onPress: () => quiz(20) },
        { text: 'Cancel', style: 'cancel' },
      ],
    );
  };

  const start = async (kind: NoteKind) => {
    setStarting(kind);
    try {
      await startNote(kind, id);
    } catch (err) {
      Alert.alert('Couldn’t make the note', message(err));
    } finally {
      setStarting(null);
    }
  };

  if (!data) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}
      </Screen>
    );
  }
  const { subject, notes, decks, due, sources } = data;

  const removeSource = (src: Source) =>
    Alert.alert(`Remove “${src.title}”?`, 'It leaves the shelf, and Qono stops reading it in this subject. Your notes stay.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => deleteSource(src.id).then(refresh, (err) => Alert.alert('Couldn’t remove it', message(err))),
      },
    ]);
  const ink = t.onHero;
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <TopBar
        right={
          <IconButton icon="edit-2" label="Edit subject" onPress={() => router.push({ pathname: '/subject/edit', params: { id } })} />
        }
      />

      {/* The notebook's cover: cloth in the subject's colour, a darker spine and an elastic band. */}
      <View style={[styles.cover, lift(t, 2)]}>
        <LinearGradient colors={[subject.color, shade(subject.color, 0.28)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={[styles.glow, { backgroundColor: tint(ink, 0.1) }]} />
        <View style={styles.spine} />
        <View style={styles.band} />
        <View style={styles.coverBody}>
          <Text style={[styles.eyebrow, { color: tint(ink, 0.8) }]}>SUBJECT</Text>
          <Text style={[styles.name, { color: ink }]} accessibilityRole="header" numberOfLines={3}>
            {subject.name}
          </Text>
          <View style={styles.stats}>
            <Stat icon="file-text" label={plural(notes.length, 'note')} />
            <Stat icon="layers" label={plural(decks.length, 'deck')} />
            {sources.length > 0 && <Stat icon="book" label={plural(sources.length, 'resource')} />}
            {due > 0 && <Stat icon="clock" label={`${due} due`} />}
          </View>
          {due > 0 && (
            <Pressable
              onPress={() => router.push({ pathname: '/study/[id]', params: { id: `subject:${id}` } })}
              accessibilityRole="button"
              accessibilityLabel={`Review ${due} due cards in ${subject.name}`}
              style={({ pressed }) => [styles.review, { backgroundColor: ink, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
            >
              <Feather name="play" size={16} color={subject.color} />
              <Text style={[styles.reviewText, { color: subject.color }]}>Review {plural(due, 'card')}</Text>
            </Pressable>
          )}
        </View>
      </View>

      <Eyebrow title="Add or practise" />
      <View style={styles.quickRow}>
        <CaptureTile icon="type" label="Type" busy={starting === 'typed'} color={t.navy} onPress={() => start('typed')} />
        <CaptureTile icon="pen-tool" label="Write" busy={starting === 'handwritten'} color={t.coral} onPress={() => start('handwritten')} />
        <CaptureTile icon="mic" label="Record" color={t.leaf} onPress={() => start('lecture')} />
        <CaptureTile icon="file-text" label="Import" color={t.sun} onPress={() => importDocument(id)} />
        <CaptureTile icon="help-circle" label="Quiz" color={t.sky} busy={quizzing} onPress={askQuiz} a11yLabel="Quiz yourself on this subject" />
      </View>

      <Eyebrow title="Notes" />
      {notes.length === 0 ? (
        <View style={[styles.empty, { borderColor: t.line }]}>
          <View style={[styles.emptyIcon, { backgroundColor: tint(subject.color, 0.14) }]}>
            <Feather name="edit-3" size={22} color={subject.color} />
          </View>
          <Text style={[styles.emptyTitle, { color: t.text }]}>A fresh notebook</Text>
          <Muted style={{ textAlign: 'center', fontSize: 14 }}>Start a note above, or file an existing one here from its menu.</Muted>
        </View>
      ) : (
        <List>
          {notes.map((n) => (
            <NoteRow key={n.id} note={n} subject={subject} showSubject={false} onChanged={refresh} />
          ))}
        </List>
      )}

      <Eyebrow title="Resources" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.shelfOuter} contentContainerStyle={styles.shelf}>
        {sources.map((src) => (
          <Pressable
            key={src.id}
            onPress={() => router.push({ pathname: '/book/[id]', params: { id: src.id } })}
            onLongPress={() => removeSource(src)}
            accessibilityRole="button"
            accessibilityLabel={`${src.title}, ${sourceSize(src)}`}
            accessibilityHint="Opens it to read. Long press to remove it."
            accessibilityActions={[{ name: 'remove', label: 'Remove' }]}
            onAccessibilityAction={() => removeSource(src)}
            style={({ pressed }) => [styles.shelfBook, { transform: [{ scale: pressed ? 0.97 : 1 }] }]}
          >
            <BookCover source={src} color={subject.color} />
            <Text style={[styles.bookTitle, { color: t.text }]} numberOfLines={2}>
              {src.title}
            </Text>
            <Text style={[styles.bookSub, { color: t.muted }]}>{sourceSize(src)}</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={() => importDocument(id)}
          accessibilityRole="button"
          accessibilityLabel="Add a resource"
          style={({ pressed }) => [styles.shelfBook, { opacity: pressed ? 0.7 : 1 }]}
        >
          <View style={[styles.addBook, { borderColor: t.faint }]}>
            <Feather name="plus" size={24} color={t.muted} />
            <Text style={[styles.addBookText, { color: t.muted }]}>Add a PDF or slides</Text>
          </View>
        </Pressable>
      </ScrollView>
      {sources.length === 0 && (
        <Muted style={{ fontSize: 14 }}>Resources you add here are yours to read, and Qono reads them too when you ask questions or make study guides in {subject.name}.</Muted>
      )}

      {decks.length > 0 && (
        <>
          <Eyebrow title="Decks" />
          <List>
            {decks.map((d) => {
              const dueHere = data.dueByDeck.get(d.id) ?? 0;
              return (
                <Pressable
                  key={d.id}
                  onPress={() => router.push({ pathname: '/deck/[id]', params: { id: d.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={d.title}
                  style={({ pressed }) => [styles.deckRow, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
                >
                  <View style={[styles.deckIcon, { backgroundColor: tint(subject.color, 0.16) }]}>
                    <Feather name="layers" size={17} color={subject.color} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[styles.deckTitle, { color: t.text }]} numberOfLines={1}>
                      {d.title}
                    </Text>
                    <Text style={[styles.deckSub, { color: t.muted }]}>{plural(d.cardCount, 'card')}</Text>
                  </View>
                  {dueHere > 0 && (
                    <View style={[styles.dueBadge, { backgroundColor: tint(t.coral, 0.16) }]}>
                      <Text style={[styles.dueBadgeText, { color: t.coral }]}>{dueHere} due</Text>
                    </View>
                  )}
                  <Feather name="chevron-right" size={18} color={t.faint} />
                </Pressable>
              );
            })}
          </List>
        </>
      )}
    </Screen>
  );
}

function Stat({ icon, label }: { icon: 'file-text' | 'layers' | 'clock' | 'book'; label: string }) {
  const t = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: tint(t.onHero, 0.2) }]}>
      <Feather name={icon} size={12} color={t.onHero} />
      <Text style={[styles.statText, { color: t.onHero }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { borderTopRightRadius: 26, borderBottomRightRadius: 26, borderTopLeftRadius: 8, borderBottomLeftRadius: 8, overflow: 'hidden', minHeight: 190 },
  glow: { position: 'absolute', width: 240, height: 240, borderRadius: 120, top: -110, right: -60 },
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 16, backgroundColor: 'rgba(0,0,0,0.2)' },
  band: { position: 'absolute', right: 26, top: 0, bottom: 0, width: 6, backgroundColor: 'rgba(0,0,0,0.22)' },
  coverBody: { paddingLeft: 36, paddingRight: 52, paddingVertical: 24, gap: 10 },
  eyebrow: { fontFamily: font.uiBold, fontSize: 11, letterSpacing: 1.6 },
  name: { fontFamily: font.display, fontSize: 30, lineHeight: 36 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 10, height: 26 },
  statText: { fontFamily: font.uiBold, fontSize: 12 },
  review: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: 23, marginTop: 6 },
  reviewText: { fontFamily: font.uiBold, fontSize: 15 },
  quickRow: { flexDirection: 'row', gap: 10 },
  empty: { alignItems: 'center', gap: 8, borderRadius: 22, borderWidth: 1.5, borderStyle: 'dashed', paddingVertical: 28, paddingHorizontal: 24 },
  shelfOuter: { marginHorizontal: -24 },
  shelf: { flexDirection: 'row', gap: 16, paddingHorizontal: 24, paddingBottom: 4 },
  shelfBook: { width: 112, gap: 4 },
  bookTitle: { fontFamily: font.uiBold, fontSize: 13, lineHeight: 17, marginTop: 6 },
  bookSub: { fontFamily: font.ui, fontSize: 12 },
  addBook: { width: 112, height: 152, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10 },
  addBookText: { fontFamily: font.uiMedium, fontSize: 12, textAlign: 'center' },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontFamily: font.display, fontSize: 18 },
  deckRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  deckIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  deckTitle: { fontFamily: font.display, fontSize: 17 },
  deckSub: { fontFamily: font.ui, fontSize: 13 },
  dueBadge: { borderRadius: 10, paddingHorizontal: 8, height: 22, justifyContent: 'center' },
  dueBadgeText: { fontFamily: font.uiBold, fontSize: 11 },
});
