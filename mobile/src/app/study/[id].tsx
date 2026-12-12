import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { api } from '../../api';
import { Card, deckCards, dueCards, listDecks } from '../../lib/data';
import { message } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import { Button } from '../../ui/Button';
import { Paper } from '../../ui/Paper';
import { Room } from '../../ui/Room';
import { Stamp } from '../../ui/Stamp';
import { Body, Display, Em, Eyebrow, Muted } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { color, font } from '../../ui/theme';

type Grade = 'again' | 'hard' | 'good' | 'easy';

const grades: { grade: Grade; label: string; stamp: string; tone: 'stop' | 'ink' | 'go' | 'accent' }[] = [
  { grade: 'again', label: 'Again', stamp: 'Again', tone: 'stop' },
  { grade: 'hard', label: 'Hard', stamp: 'Hard', tone: 'ink' },
  { grade: 'good', label: 'Good', stamp: 'Got it', tone: 'go' },
  { grade: 'easy', label: 'Easy', stamp: 'Easy', tone: 'accent' },
];

/** id is a deck ID, or "due" for every due card across decks. */
async function load(id: string) {
  const [decks, allowance] = await Promise.all([listDecks(), api.study.GetAllowance()]);
  const titles = new Map(decks.map((d) => [d.id, d.title]));
  if (id === 'due') return { cards: await dueCards(), practice: false, titles, ai: allowance.ai };
  const due = await dueCards(id);
  if (due.length > 0) return { cards: due, practice: false, titles, ai: allowance.ai };
  return { cards: await deckCards(id), practice: true, titles, ai: allowance.ai };
}

export default function StudyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Load once: a session works through the cards it started with.
  const { data, error } = useLoad(() => load(id), [id]);
  const [session, setSession] = useState<Awaited<ReturnType<typeof load>> | null>(null);
  useEffect(() => {
    if (data && !session) setSession(data);
  }, [data, session]);

  if (!session) {
    return (
      <Room>
        <TopBar back="Stop" />
        {error ? <Body style={{ color: color.stopBright }}>{error}</Body> : <ActivityIndicator color={color.lamp} />}
      </Room>
    );
  }
  if (session.cards.length === 0) {
    return (
      <Room>
        <TopBar back="Desk" />
        <Display>
          Nothing due. <Em>Go and rest.</Em>
        </Display>
      </Room>
    );
  }
  return <Session {...session} />;
}

function Session({ cards, practice, titles, ai }: Awaited<ReturnType<typeof load>>) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [stamp, setStamp] = useState<(typeof grades)[number] | null>(null);
  const [tally, setTally] = useState<Record<Grade, number>>({ again: 0, hard: 0, good: 0, easy: 0 });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<{ text?: string; error?: string; loading: boolean } | null>(null);
  const flip = useRef(new Animated.Value(0)).current;
  const thud = useRef(new Animated.Value(0)).current;
  const pending = useRef<Promise<unknown>[]>([]);

  const card: Card | undefined = cards[index];
  const done = index >= cards.length;

  const turn = () => {
    if (stamp) return;
    Haptics.selectionAsync().catch(() => {});
    Animated.timing(flip, {
      toValue: flipped ? 0 : 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    setFlipped(!flipped);
  };

  const grade = (g: (typeof grades)[number]) => {
    if (!card || stamp) return;
    setStamp(g);
    Haptics.impactAsync(g.grade === 'again' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Medium).catch(
      () => {},
    );
    thud.setValue(0);
    Animated.spring(thud, { toValue: 1, friction: 5, tension: 160, useNativeDriver: true }).start();
    setTally((t) => ({ ...t, [g.grade]: t[g.grade] + 1 }));
    if (!practice) {
      const p = api.study.ReviewCard(card.id, { grade: g.grade }).catch((err) => setSaveError(message(err)));
      pending.current.push(p);
    }
    setTimeout(() => {
      flip.setValue(0);
      setFlipped(false);
      setStamp(null);
      setExplanation(null);
      setIndex((i) => i + 1);
    }, 650);
  };

  const explain = async () => {
    if (!card) return;
    setExplanation({ loading: true });
    try {
      const res = await api.study.ExplainCard(card.id, { confusion: '' });
      setExplanation({ loading: false, text: res.explanation });
    } catch (err) {
      setExplanation({ loading: false, error: message(err) });
    }
  };

  if (done) return <Finished tally={tally} practice={practice} saveError={saveError} pending={pending.current} />;

  const frontSpin = flip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backSpin = flip.interpolate({ inputRange: [0, 1], outputRange: ['-180deg', '0deg'] });
  const stampScale = thud.interpolate({ inputRange: [0, 1], outputRange: [1.8, 1] });

  return (
    <Room
      footer={
        flipped ? (
          <View style={styles.grades}>
            {grades.map((g) => (
              <GradeButton key={g.grade} g={g} onPress={() => grade(g)} disabled={!!stamp} />
            ))}
          </View>
        ) : (
          <Button label="Show answer" variant="paper" onPress={turn} />
        )
      }
    >
      <TopBar back="Stop" right={<Eyebrow>{`${index + 1} / ${cards.length}`}</Eyebrow>} />
      <Progress value={index / cards.length} />
      {practice && <Eyebrow style={{ color: color.lamp }}>Practice · reviews aren’t scheduled</Eyebrow>}

      <Pressable onPress={turn} accessibilityRole="button" accessibilityLabel={flipped ? `Answer: ${card.back}` : `Question: ${card.front}. Tap to show the answer.`}>
        <View style={styles.cardArea}>
          <Animated.View style={[styles.face, { transform: [{ perspective: 1200 }, { rotateY: frontSpin }] }]}>
            <Paper ruled stack={cards.length - index > 1 ? 2 : 0} style={styles.paper}>
              <Eyebrow onPaper style={styles.deckName} numberOfLines={1}>
                {titles.get(card.deckId) ?? ''}
              </Eyebrow>
              <Text style={styles.front}>{card.front}</Text>
              <Eyebrow onPaper style={styles.hint}>
                Tap to turn over
              </Eyebrow>
            </Paper>
          </Animated.View>
          <Animated.View style={[styles.face, styles.backFace, { transform: [{ perspective: 1200 }, { rotateY: backSpin }] }]}>
            <Paper ruled stack={cards.length - index > 1 ? 2 : 0} style={styles.paper}>
              <Eyebrow onPaper style={styles.deckName} numberOfLines={2}>
                {card.front}
              </Eyebrow>
              <Text style={styles.back}>{card.back}</Text>
            </Paper>
          </Animated.View>
          {stamp && (
            <Animated.View pointerEvents="none" style={[styles.stamp, { opacity: thud, transform: [{ scale: stampScale }] }]}>
              <Stamp label={stamp.stamp} tone={stamp.tone} size="lg" tilt={-14} />
            </Animated.View>
          )}
        </View>
      </Pressable>

      {flipped && ai && !explanation && (
        <Pressable onPress={explain} accessibilityRole="button" style={styles.explainLink}>
          <Text style={styles.explainText}>Don’t get it? Explain it another way →</Text>
        </Pressable>
      )}
      {explanation && (
        <View style={styles.explanation}>
          <Eyebrow style={{ color: color.lamp }}>Another way to see it</Eyebrow>
          {explanation.loading ? (
            <ActivityIndicator color={color.lamp} style={{ alignSelf: 'flex-start' }} />
          ) : explanation.error ? (
            <Body style={{ color: color.stopBright }}>{explanation.error}</Body>
          ) : (
            <Body>{explanation.text}</Body>
          )}
        </View>
      )}
    </Room>
  );
}

function GradeButton({ g, onPress, disabled }: { g: (typeof grades)[number]; onPress: () => void; disabled: boolean }) {
  const tint = { stop: color.stop, ink: color.ink, go: color.go, accent: color.accent }[g.tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={g.label}
      style={({ pressed }) => [styles.grade, pressed && { transform: [{ translateY: 3 }] }]}
    >
      <View style={[styles.gradeDot, { backgroundColor: tint }]} />
      <Text style={styles.gradeText}>{g.label}</Text>
    </Pressable>
  );
}

function Progress({ value }: { value: number }) {
  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={[styles.fill, { width: `${Math.max(value * 100, 2)}%` }]} />
    </View>
  );
}

function Finished({
  tally,
  practice,
  saveError,
  pending,
}: {
  tally: Record<Grade, number>;
  practice: boolean;
  saveError: string | null;
  pending: Promise<unknown>[];
}) {
  const [saving, setSaving] = useState(pending.length > 0);
  useEffect(() => {
    Promise.allSettled(pending).then(() => setSaving(false));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [pending]);
  const total = tally.again + tally.hard + tally.good + tally.easy;
  const remembered = tally.hard + tally.good + tally.easy;

  return (
    <Room footer={<Button label="Back to the desk" onPress={() => router.replace('/')} busy={saving} />}>
      <View style={{ height: 30 }} />
      <Paper ruled stack={2} tilt={-1.5} style={{ minHeight: 280, gap: 16 }}>
        <Eyebrow onPaper>{practice ? 'Practice done' : 'Session done'}</Eyebrow>
        <Display onPaper style={{ fontSize: 44, lineHeight: 46 }}>
          {remembered} of {total}
        </Display>
        <Text style={styles.finishedLine}>remembered</Text>
        <View style={styles.tally}>
          {grades.map((g) => (
            <View key={g.grade} style={{ alignItems: 'center', gap: 2 }}>
              <Text style={styles.tallyNum}>{tally[g.grade]}</Text>
              <Eyebrow onPaper style={{ fontSize: 9.5 }}>
                {g.label}
              </Eyebrow>
            </View>
          ))}
        </View>
        <Stamp label="Done" tone="go" size="lg" tilt={-12} style={styles.doneStamp} />
      </Paper>
      {!practice && (
        <Muted style={{ textAlign: 'center' }}>
          {tally.again > 0
            ? tally.again === 1
              ? 'The one you missed comes back tomorrow.'
              : `The ${tally.again} you missed come back tomorrow.`
            : 'Each card comes back just before you’d forget it.'}
        </Muted>
      )}
      {saveError && <Body style={{ color: color.stopBright, textAlign: 'center' }}>Some reviews weren’t saved: {saveError}</Body>}
    </Room>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, backgroundColor: color.line, overflow: 'hidden', marginTop: -8 },
  fill: { height: 4, backgroundColor: color.lamp },
  cardArea: { minHeight: 380 },
  face: { backfaceVisibility: 'hidden' },
  backFace: { position: 'absolute', left: 0, right: 0, top: 0 },
  paper: { minHeight: 360, paddingTop: 14 },
  deckName: { height: 30, fontSize: 10 },
  front: {
    marginTop: 18,
    fontFamily: font.display,
    fontSize: 27,
    lineHeight: 30,
    color: color.ink,
    letterSpacing: -0.4,
  },
  back: { marginTop: 18, fontFamily: font.serif, fontSize: 22, lineHeight: 30, color: color.ink },
  hint: { position: 'absolute', bottom: 16, alignSelf: 'center', fontSize: 9.5 },
  stamp: { position: 'absolute', top: '40%', alignSelf: 'center' },
  grades: { flexDirection: 'row', gap: 8 },
  grade: {
    flex: 1,
    minHeight: 58,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: color.ink,
    backgroundColor: color.paper,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  gradeDot: { width: 9, height: 9, borderRadius: 5 },
  gradeText: { fontFamily: font.uiBold, fontSize: 15, color: color.ink },
  explainLink: { paddingVertical: 4 },
  explainText: { fontFamily: font.uiMedium, fontSize: 15, color: color.lamp },
  explanation: { gap: 10, padding: 18, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.raised },
  finishedLine: { fontFamily: font.displayItalic, fontSize: 24, color: color.accent, marginTop: -12 },
  tally: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 10 },
  tallyNum: { fontFamily: font.display, fontSize: 26, color: color.ink },
  doneStamp: { position: 'absolute', right: 18, top: 20 },
});
