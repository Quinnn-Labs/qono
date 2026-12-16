import { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { dueByDeck, listDecks } from '../../lib/data';
import { message } from '../../lib/errors';
import { listNotes, NoteKind, preview } from '../../lib/notes';
import { getSubject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { importDocument, startNote } from '../../notes/actions';
import { IconButton } from '../../ui/Buttons';
import { Card, QuickAction, Section } from '../../ui/Desk';
import { Screen, TopBar } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, tint, useTheme } from '../../ui/theme';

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

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <TopBar
        right={
          <IconButton icon="edit-2" label="Edit subject" onPress={() => router.push({ pathname: '/subject/edit', params: { id } })} />
        }
      />
      <View style={[styles.cover, { backgroundColor: subject.color }]}>
        <View style={styles.spine} />
        <View style={styles.label}>
          <Text style={styles.name} accessibilityRole="header" numberOfLines={2}>
            {subject.name}
          </Text>
          <Text style={styles.counts}>
            {notes.length} {notes.length === 1 ? 'note' : 'notes'} · {decks.length} {decks.length === 1 ? 'deck' : 'decks'}
          </Text>
        </View>
      </View>

      {due > 0 && (
        <Card
          color={subject.color}
          onPress={() => router.push({ pathname: '/study/[id]', params: { id: `subject:${id}` } })}
          label={`Review ${due} due cards in ${subject.name}`}
        >
          <View style={styles.dueRow}>
            <Feather name="play-circle" size={22} color={t.text} />
            <Text style={[styles.dueText, { color: t.text }]}>
              Review {due} due {due === 1 ? 'card' : 'cards'}
            </Text>
          </View>
        </Card>
      )}

      <View style={styles.quickRow}>
        <QuickAction icon="type" label={starting === 'typed' ? '…' : 'Type'} color={subject.color} onPress={() => start('typed')} />
        <QuickAction icon="pen-tool" label={starting === 'handwritten' ? '…' : 'Write'} color={subject.color} onPress={() => start('handwritten')} />
        <QuickAction icon="mic" label="Record" color={subject.color} onPress={() => start('lecture')} />
        <QuickAction icon="file-text" label="Import" color={subject.color} onPress={() => importDocument(id)} />
      </View>

      <Section title="Notes" />
      {notes.length === 0 && <Muted>No notes here yet. Start one above, or file an existing note from its menu.</Muted>}
      {notes.map((n) => (
        <Card key={n.id} onPress={() => router.push({ pathname: '/note/[id]', params: { id: n.id } })} label={n.title || 'Untitled'}>
          <Text style={[styles.itemTitle, { color: t.text }]} numberOfLines={1}>
            {n.title || 'Untitled'}
          </Text>
          {!!preview(n) && (
            <Text style={[styles.itemBody, { color: t.muted }]} numberOfLines={2}>
              {preview(n)}
            </Text>
          )}
        </Card>
      ))}

      {decks.length > 0 && <Section title="Decks" />}
      {decks.map((d) => {
        const dueHere = data.dueByDeck.get(d.id) ?? 0;
        return (
          <Card key={d.id} onPress={() => router.push({ pathname: '/deck/[id]', params: { id: d.id } })} label={d.title}>
            <View style={styles.deckRow}>
              <View style={[styles.deckIcon, { backgroundColor: tint(subject.color, 0.18) }]}>
                <Feather name="layers" size={18} color={subject.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: t.text }]} numberOfLines={1}>
                  {d.title}
                </Text>
                <Muted style={{ fontSize: 13 }}>
                  {d.cardCount} cards{dueHere ? ` · ${dueHere} due` : ''}
                </Muted>
              </View>
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cover: { height: 170, borderTopRightRadius: 18, borderBottomRightRadius: 18, borderTopLeftRadius: 6, borderBottomLeftRadius: 6, overflow: 'hidden', justifyContent: 'center' },
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 16, backgroundColor: 'rgba(0,0,0,0.18)' },
  label: { marginLeft: 36, marginRight: 36, backgroundColor: '#FBF6EC', borderRadius: 8, padding: 14, gap: 4 },
  name: { fontFamily: font.display, fontSize: 26, lineHeight: 31, color: '#2B2520' },
  counts: { fontFamily: font.ui, fontSize: 13, color: '#7A6D60' },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dueText: { fontFamily: font.uiMedium, fontSize: 16 },
  quickRow: { flexDirection: 'row', justifyContent: 'space-between' },
  itemTitle: { fontFamily: font.display, fontSize: 18 },
  itemBody: { fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
  deckRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  deckIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
