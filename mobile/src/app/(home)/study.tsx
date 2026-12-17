import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { Deck, dueByDeck, generatorLabel, listDecks, progress } from '../../lib/data';
import { getGoal } from '../../lib/goal';
import { listSubjects, Subject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { Chip, PillButton } from '../../ui/Buttons';
import { Eyebrow, HeroCard, List, Ring, WeekDots } from '../../ui/Desk';
import { Illustration } from '../../ui/Illustration';
import { Screen, TopBar } from '../../ui/Screen';
import { Muted, Title } from '../../ui/Text';
import { font, tagColor, tint, useTheme } from '../../ui/theme';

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
  const empty = !!data && data.decks.length === 0;

  return (
    <Screen fill={empty} refreshing={refreshing} onRefresh={refresh}>
      <TopBar />
      <View style={{ gap: 6 }}>
        <Title>Study</Title>
        <Muted>
          {!data
            ? ' '
            : data.dueTotal > 0
              ? `${data.dueTotal} ${data.dueTotal === 1 ? 'card is' : 'cards are'} due today.`
              : data.decks.length
                ? 'All caught up. Nicely done.'
                : 'Your flashcard decks will live here.'}
        </Muted>
      </View>

      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
      {!data && !error && <ActivityIndicator color={t.text} />}

      {empty && (
        // No decks yet: the invitation sits in the middle of the screen.
        <View style={styles.empty}>
          <Illustration name="books" width={Math.min(width - 48, 320)} />
          <Text style={[styles.emptyTitle, { color: t.text }]}>No decks yet</Text>
          <Muted style={{ textAlign: 'center', maxWidth: 380 }}>
            Open any note and use its study tools, or photograph a page and Qono will make the cards.
          </Muted>
          <View style={{ width: '100%', maxWidth: 420, marginTop: 8 }}>
            <PillButton label="Flashcards from a photo" icon="camera" onPress={() => router.push('/photo-deck')} />
          </View>
        </View>
      )}

      {data && !empty && (
        <>
          <HeroCard>
            <View style={styles.heroTop}>
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={[styles.eyebrow, { color: tint(t.onHero, 0.82) }]}>TODAY</Text>
                <Text style={[styles.heroTitle, { color: t.onHero }]}>
                  {data.dueTotal > 0 ? `${data.dueTotal} ${data.dueTotal === 1 ? 'card' : 'cards'} due` : 'All caught up!'}
                </Text>
                <Pressable
                  onPress={() => router.push('/goal')}
                  accessibilityRole="button"
                  accessibilityLabel={`${data.prog.streak} day streak. Daily goal`}
                  style={[styles.streak, { backgroundColor: tint(t.onHero, 0.22) }]}
                >
                  <Feather name="zap" size={14} color={t.onHero} />
                  <Text style={[styles.streakText, { color: t.onHero }]}>
                    {data.prog.streak > 0 ? `${data.prog.streak}-day streak` : 'Start a streak'}
                  </Text>
                </Pressable>
              </View>
              <Ring share={data.goal > 0 ? data.prog.reviewedToday / data.goal : 0} color={t.onHero} track={tint(t.onHero, 0.28)} size={92} stroke={9}>
                <Text style={[styles.ringNum, { color: t.onHero }]}>{data.prog.reviewedToday}</Text>
                <Text style={[styles.ringOf, { color: tint(t.onHero, 0.82) }]}>of {data.goal}</Text>
              </Ring>
            </View>
            <WeekDots week={data.prog.week} goal={data.goal} />
            {data.dueTotal > 0 && (
              <Pressable
                onPress={() => router.push('/study/due')}
                accessibilityRole="button"
                style={({ pressed }) => [styles.review, { backgroundColor: t.onHero, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
              >
                <Text style={[styles.reviewText, { color: t.heroTo }]}>Study the {data.dueTotal} due</Text>
                <Feather name="arrow-right" size={18} color={t.heroTo} />
              </Pressable>
            )}
          </HeroCard>
          <PillButton kind="secondary" label="Flashcards from a photo" icon="camera" onPress={() => router.push('/photo-deck')} />

          <Eyebrow title={`Your decks · ${data.decks.length}`} />
          {data.subjects.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsOuter} contentContainerStyle={styles.chips}>
              <Chip label="All" on={!subject} onPress={() => setSubject(null)} />
              {data.subjects.map((s) => (
                <Chip key={s.id} label={s.name} dot={s.color} on={subject === s.id} onPress={() => setSubject(subject === s.id ? null : s.id)} />
              ))}
            </ScrollView>
          )}
          {decks.length === 0 ? (
            <Muted>No decks in this subject yet. Make one from any of its notes.</Muted>
          ) : (
            <List>
              {decks.map((d) => (
                <DeckRow key={d.id} deck={d} due={data.due.get(d.id) ?? 0} subject={d.subjectId ? subjectById.get(d.subjectId) : undefined} />
              ))}
            </List>
          )}
        </>
      )}
    </Screen>
  );
}

function DeckRow({ deck, due, subject }: { deck: Deck; due: number; subject?: Subject }) {
  const t = useTheme();
  const color = subject?.color ?? tagColor(deck.subject || deck.title);
  const where = subject?.name ?? deck.subject ?? '';
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/deck/[id]', params: { id: deck.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${deck.title}, ${deck.cardCount} cards${due ? `, ${due} due` : ''}`}
      style={({ pressed }) => [styles.deck, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
    >
      <View style={[styles.deckIcon, { backgroundColor: tint(color, 0.16) }]}>
        <Feather name="layers" size={17} color={color} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.deckTitle, { color: t.text }]} numberOfLines={1}>
          {deck.title}
        </Text>
        <Text style={[styles.deckSub, { color: t.muted }]} numberOfLines={1}>
          {deck.cardCount} cards{where ? ` · ${where}` : ''} · {generatorLabel(deck.generator)}
        </Text>
      </View>
      {due > 0 ? (
        <View style={[styles.due, { backgroundColor: tint(t.coral, 0.16) }]}>
          <Text style={[styles.dueText, { color: t.coral }]}>{due} due</Text>
        </View>
      ) : (
        <Feather name="check-circle" size={18} color={t.leaf} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 40 },
  emptyTitle: { fontFamily: font.display, fontSize: 24, marginTop: 4 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  eyebrow: { fontFamily: font.uiBold, fontSize: 11, letterSpacing: 1.6 },
  heroTitle: { fontFamily: font.display, fontSize: 26, lineHeight: 32 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 12, height: 30, borderRadius: 15 },
  streakText: { fontFamily: font.uiBold, fontSize: 13 },
  ringNum: { fontFamily: font.display, fontSize: 28, lineHeight: 32 },
  ringOf: { fontFamily: font.uiMedium, fontSize: 11 },
  review: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 50, borderRadius: 25 },
  reviewText: { fontFamily: font.uiBold, fontSize: 16 },
  chipsOuter: { marginHorizontal: -24 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 24 },
  deck: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  deckIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  deckTitle: { fontFamily: font.display, fontSize: 17 },
  deckSub: { fontFamily: font.ui, fontSize: 13 },
  due: { borderRadius: 10, paddingHorizontal: 8, height: 24, justifyContent: 'center' },
  dueText: { fontFamily: font.uiBold, fontSize: 12 },
});
