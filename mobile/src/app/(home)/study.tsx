import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { Deck, dueByDeck, generatorLabel, listDecks, progress } from '../../lib/data';
import { getGoal } from '../../lib/goal';
import { listSubjects, Subject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { Chip, PillButton } from '../../ui/Buttons';
import { GoalBar } from '../../ui/Desk';
import { Illustration } from '../../ui/Illustration';
import { Screen, TopBar } from '../../ui/Screen';
import { Display, Label, Muted } from '../../ui/Text';
import { font, lift, tagColor, useTheme } from '../../ui/theme';

async function load() {
  const [decks, due, prog, goal, subjects] = await Promise.all([listDecks(), dueByDeck(), progress(), getGoal(), listSubjects()]);
  const dueTotal = decks.reduce((n, d) => n + (due.get(d.id) ?? 0), 0);
  return { decks, due, prog, dueTotal, goal, subjects };
}

/** Flashcard decks, what's due today, and the learner's streak. */
export default function StudyScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { data, error, refreshing, refresh } = useLoad(load, []);
  const [subject, setSubject] = useState<string | null>(null);
  const subjectById = new Map((data?.subjects ?? []).map((s) => [s.id, s]));
  const decks = (data?.decks ?? []).filter((d) => !subject || d.subjectId === subject);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <TopBar />
      <View style={{ gap: 4, marginTop: 12 }}>
        <Display>Study</Display>
        <Muted>
          {!data
            ? ' '
            : data.dueTotal > 0
              ? `${data.dueTotal} ${data.dueTotal === 1 ? 'card is' : 'cards are'} due today.`
              : data.decks.length
                ? 'All caught up. Nicely done.'
                : 'Make flashcards from any note with its study tools.'}
        </Muted>
      </View>

      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
      {!data && !error && <ActivityIndicator color={t.text} />}

      {data && data.dueTotal === 0 && <Illustration name="books" width={Math.min(width - 48, 320)} />}

      {data && data.decks.length > 0 && (
        <Pressable
          onPress={() => router.push('/goal')}
          accessibilityRole="button"
          accessibilityLabel="Daily goal and streak"
          style={[styles.stats, lift(t), { backgroundColor: t.surface }]}
        >
          <View style={styles.statRow}>
            <Stat label="Day streak" value={data.prog.streak} />
            <Stat label={`Of ${data.goal} today`} value={data.prog.reviewedToday} />
            <Stat label="Decks" value={data.decks.length} />
          </View>
          <View style={{ paddingHorizontal: 16, paddingBottom: 16 }}>
            <GoalBar done={data.prog.reviewedToday} goal={data.goal} />
          </View>
        </Pressable>
      )}

      {data && data.dueTotal > 0 && (
        <PillButton label={`Study the ${data.dueTotal} due`} icon="play" onPress={() => router.push('/study/due')} />
      )}
      <PillButton
        kind={data && data.dueTotal > 0 ? 'secondary' : 'primary'}
        label="Flashcards from a photo"
        icon="camera"
        onPress={() => router.push('/photo-deck')}
      />

      {data && data.decks.length > 0 && (
        <View style={{ gap: 12 }}>
          <Label>Your decks</Label>
          {data.subjects.length > 0 && (
            <View style={styles.chips}>
              <Chip label="All" on={!subject} onPress={() => setSubject(null)} />
              {data.subjects.map((s) => (
                <Chip key={s.id} label={s.name} dot={s.color} on={subject === s.id} onPress={() => setSubject(subject === s.id ? null : s.id)} />
              ))}
            </View>
          )}
          {decks.length === 0 && <Muted>No decks in this subject yet. Make one from any of its notes.</Muted>}
          {decks.map((d) => (
            <DeckRow key={d.id} deck={d} due={data.due.get(d.id) ?? 0} subject={d.subjectId ? subjectById.get(d.subjectId) : undefined} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  const t = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, { color: t.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: t.muted }]}>{label}</Text>
    </View>
  );
}

function DeckRow({ deck, due, subject }: { deck: Deck; due: number; subject?: Subject }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/deck/[id]', params: { id: deck.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${deck.title}, ${deck.cardCount} cards${due ? `, ${due} due` : ''}`}
      style={({ pressed }) => [styles.deck, lift(t), { backgroundColor: t.surface, opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={[styles.tag, { backgroundColor: subject?.color ?? tagColor(deck.subject || deck.title) }]} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.deckTitle, { color: t.text }]} numberOfLines={2}>
          {deck.title}
        </Text>
        <Muted style={{ fontSize: 13 }}>
          {deck.cardCount} cards · {subject?.name ?? deck.subject ?? ''}
          {subject || deck.subject ? ' · ' : ''}
          {generatorLabel(deck.generator)}
        </Muted>
      </View>
      {due > 0 ? (
        <View style={[styles.due, { backgroundColor: t.button }]}>
          <Text style={[styles.dueText, { color: t.onButton }]}>{due}</Text>
        </View>
      ) : (
        <Feather name="check-circle" size={20} color={t.leaf} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stats: { borderRadius: 22 },
  statRow: { flexDirection: 'row' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flex: 1, padding: 16, gap: 2 },
  statValue: { fontFamily: font.display, fontSize: 30 },
  statLabel: { fontFamily: font.ui, fontSize: 12 },
  deck: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, padding: 16 },
  tag: { width: 6, alignSelf: 'stretch', borderRadius: 3 },
  deckTitle: { fontFamily: font.display, fontSize: 20, lineHeight: 25 },
  due: { minWidth: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  dueText: { fontFamily: font.uiBold, fontSize: 14 },
});
