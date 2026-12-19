import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { api } from '../../api';
import { Card, deckCards, dueCards, listDecks } from '../../lib/data';
import { message } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import { PillButton } from '../../ui/Buttons';
import { Markdown } from '../../ui/Markdown';
import { Screen, TopBar } from '../../ui/Screen';
import { Display, Muted, Title } from '../../ui/Text';
import { font, useTheme } from '../../ui/theme';
import { getAllowance } from '../../lib/allowance';

type Grade = 'again' | 'hard' | 'good' | 'easy';
const grades: { grade: Grade; label: string }[] = [
  { grade: 'again', label: 'Again' },
  { grade: 'hard', label: 'Hard' },
  { grade: 'good', label: 'Good' },
  { grade: 'easy', label: 'Easy' },
];

/** id is a deck ID, "due" for every due card across decks, or
 * "subject:<id>" for the due cards in one subject's decks. */
async function load(id: string) {
  const [decks, allowance] = await Promise.all([listDecks(), getAllowance()]);
  const titles = new Map(decks.map((d) => [d.id, d.title]));
  if (id === 'due') return { cards: await dueCards(), practice: false, titles, ai: allowance.ai };
  if (id.startsWith('subject:')) {
    const subjectId = id.slice('subject:'.length);
    const inSubject = new Set(decks.filter((d) => d.subjectId === subjectId).map((d) => d.id));
    const cards = (await dueCards()).filter((c) => inSubject.has(c.deckId));
    return { cards, practice: false, titles, ai: allowance.ai };
  }
  const due = await dueCards(id);
  if (due.length) return { cards: due, practice: false, titles, ai: allowance.ai };
  return { cards: await deckCards(id), practice: true, titles, ai: allowance.ai };
}

type Session = Awaited<ReturnType<typeof load>>;

export default function StudySession() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useLoad(() => load(id), [id], { once: true });

  if (!data) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}
      </Screen>
    );
  }
  if (data.cards.length === 0) {
    return (
      <Screen>
        <TopBar />
        <Display>Nothing due. Go and rest.</Display>
      </Screen>
    );
  }
  return <Cards {...data} />;
}

function Cards({ cards, practice, titles, ai }: Session) {
  const t = useTheme();
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState(false);
  const [tally, setTally] = useState<Record<Grade, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<{ text?: string; error?: string } | null>(null);
  const flip = useRef(new Animated.Value(0)).current;
  const pending = useRef<Promise<unknown>[]>([]);
  const card: Card | undefined = cards[index];

  const turn = () => {
    Haptics.selectionAsync().catch(() => {});
    Animated.timing(flip, { toValue: shown ? 0 : 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    setShown(!shown);
  };

  const grade = (g: Grade) => {
    if (!card) return;
    Haptics.impactAsync(g === 'again' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setTally((x) => ({ ...x, [g]: x[g] + 1 }));
    if (!practice) pending.current.push(api.study.ReviewCard(card.id, { grade: g }).catch((err) => setSaveError(message(err))));
    flip.setValue(0);
    setShown(false);
    setExplanation(null);
    setIndex((i) => i + 1);
  };

  const explain = async () => {
    if (!card) return;
    setExplanation({});
    try {
      setExplanation({ text: (await api.study.ExplainCard(card.id, { confusion: '' })).explanation });
    } catch (err) {
      setExplanation({ error: message(err) });
    }
  };

  if (!card) return <Done tally={tally} practice={practice} saveError={saveError} pending={pending.current} />;

  const front = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const back = flip.interpolate({ inputRange: [0, 1], outputRange: ['-180deg', '0deg'] });

  return (
    <Screen
      footer={
        shown ? (
          <View style={styles.grades}>
            {grades.map((g) => (
              <Pressable
                key={g.grade}
                onPress={() => grade(g.grade)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.grade,
                  { backgroundColor: g.grade === 'again' ? t.dangerSoft : t.surface, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={[styles.gradeText, { color: g.grade === 'again' ? t.danger : t.text }]}>{g.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <PillButton label="Show answer" onPress={turn} />
        )
      }
    >
      <TopBar right={<Muted>{`${index + 1} of ${cards.length}`}</Muted>} />
      <View style={[styles.track, { backgroundColor: t.line }]}>
        <View style={[styles.fill, { backgroundColor: t.text, width: `${(index / cards.length) * 100}%` }]} />
      </View>
      {practice && <Muted>Practice: these reviews don’t change when cards come back.</Muted>}

      <Pressable onPress={turn} accessibilityRole="button" accessibilityLabel={shown ? `Answer: ${card.back}` : `Question: ${card.front}`}>
        <View style={{ minHeight: 340 }}>
          <Animated.View style={[styles.face, { backgroundColor: t.surface, transform: [{ perspective: 1200 }, { rotateY: front }] }]}>
            <Muted numberOfLines={1}>{titles.get(card.deckId)}</Muted>
            <Title>{card.front}</Title>
            <Muted style={styles.hint}>Tap to turn over</Muted>
          </Animated.View>
          <Animated.View
            style={[styles.face, styles.backFace, { backgroundColor: t.surface, transform: [{ perspective: 1200 }, { rotateY: back }] }]}
          >
            <Muted numberOfLines={2}>{card.front}</Muted>
            <Text style={[styles.answer, { color: t.text }]}>{card.back}</Text>
          </Animated.View>
        </View>
      </Pressable>

      {shown && ai && !explanation && (
        <Pressable onPress={explain} accessibilityRole="button" style={styles.explain}>
          <Feather name="help-circle" size={16} color={t.link} />
          <Text style={[styles.explainText, { color: t.link }]}>Explain it another way</Text>
        </Pressable>
      )}
      {explanation && (
        <View style={[styles.explanation, { backgroundColor: t.surface }]}>
          {explanation.text ? (
            <Markdown text={explanation.text} />
          ) : explanation.error ? (
            <Muted style={{ color: t.danger }}>{explanation.error}</Muted>
          ) : (
            <ActivityIndicator color={t.text} />
          )}
        </View>
      )}
    </Screen>
  );
}

function Done({ tally, practice, saveError, pending }: { tally: Record<Grade, number>; practice: boolean; saveError: string | null; pending: Promise<unknown>[] }) {
  const t = useTheme();
  const [saving, setSaving] = useState(pending.length > 0);
  useEffect(() => {
    Promise.allSettled(pending).then(() => setSaving(false));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [pending]);
  const total = tally.again + tally.hard + tally.good + tally.easy;
  return (
    <Screen footer={<PillButton label="Done" busy={saving} onPress={() => router.back()} />}>
      <TopBar back={false} />
      <Display>
        {total - tally.again} of {total}
        {'\n'}remembered.
      </Display>
      <View style={styles.tally}>
        {grades.map((g) => (
          <View key={g.grade} style={[styles.tallyBox, { backgroundColor: t.surface }]}>
            <Text style={[styles.tallyNum, { color: t.text }]}>{tally[g.grade]}</Text>
            <Muted style={{ fontSize: 13 }}>{g.label}</Muted>
          </View>
        ))}
      </View>
      {!practice && (
        <Muted>
          {tally.again === 1
            ? 'The one you missed comes back tomorrow.'
            : tally.again > 1
              ? `The ${tally.again} you missed come back tomorrow.`
              : 'Each card comes back just before you’d forget it.'}
        </Muted>
      )}
      {saveError && <Muted style={{ color: t.danger }}>Some reviews weren’t saved: {saveError}</Muted>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4 },
  face: { borderRadius: 28, padding: 26, minHeight: 340, gap: 18, backfaceVisibility: 'hidden' },
  backFace: { position: 'absolute', left: 0, right: 0, top: 0 },
  hint: { position: 'absolute', bottom: 22, alignSelf: 'center', fontSize: 13 },
  answer: { fontFamily: font.ui, fontSize: 21, lineHeight: 31 },
  grades: { flexDirection: 'row', gap: 8 },
  grade: { flex: 1, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  gradeText: { fontFamily: font.uiMedium, fontSize: 15 },
  explain: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  explainText: { fontFamily: font.uiMedium, fontSize: 15 },
  explanation: { borderRadius: 20, padding: 18 },
  tally: { flexDirection: 'row', gap: 10 },
  tallyBox: { flex: 1, borderRadius: 18, padding: 14, alignItems: 'center', gap: 2 },
  tallyNum: { fontFamily: font.display, fontSize: 28 },
});
