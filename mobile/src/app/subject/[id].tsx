import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { dueByDeck, listDecks } from '../../lib/data';
import { message } from '../../lib/errors';
import { listNotes, NoteKind } from '../../lib/notes';
import { getSubject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, startNote } from '../../notes/actions';
import { IconButton } from '../../ui/Buttons';
import { Eyebrow, List } from '../../ui/Desk';
import { CaptureTile, NoteRow } from '../../ui/Rows';
import { Screen, TopBar } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, lift, shade, tint, useTheme } from '../../ui/theme';
import { Alert } from '../../ui/Popup';

async function load(id: string) {
  const [subject, notes, decks, due] = await Promise.all([getSubject(id), listNotes(), listDecks(), dueByDeck()]);
  const mine = decks.filter((d) => d.subjectId === id);
  return {
    subject,
    notes: notes.filter((n) => n.subjectId === id),
    decks: mine,
    due: mine.reduce((n, d) => n + (due.get(d.id) ?? 0), 0),
    dueByDeck: due,
  };
}

/** One subject: its notes and decks, and new notes filed under it. */
export default function SubjectScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, refreshing, refresh } = useLoad(() => load(id), [id]);
  const [starting, setStarting] = useState<NoteKind | null>(null);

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
  const { subject, notes, decks, due } = data;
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

      <Eyebrow title="Add to this subject" />
      <View style={styles.quickRow}>
        <CaptureTile icon="type" label="Type" busy={starting === 'typed'} color={t.navy} onPress={() => start('typed')} />
        <CaptureTile icon="pen-tool" label="Write" busy={starting === 'handwritten'} color={t.coral} onPress={() => start('handwritten')} />
        <CaptureTile icon="mic" label="Record" color={t.leaf} onPress={() => start('lecture')} />
        <CaptureTile icon="file-text" label="Import" color={t.sun} onPress={() => importDocument(id)} />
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

function Stat({ icon, label }: { icon: 'file-text' | 'layers' | 'clock'; label: string }) {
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
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontFamily: font.display, fontSize: 18 },
  deckRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  deckIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  deckTitle: { fontFamily: font.display, fontSize: 17 },
  deckSub: { fontFamily: font.ui, fontSize: 13 },
  dueBadge: { borderRadius: 10, paddingHorizontal: 8, height: 22, justifyContent: 'center' },
  dueBadgeText: { fontFamily: font.uiBold, fontSize: 11 },
});
