import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { deckQuestions, getDeck } from '../../lib/data';
import { useLoad } from '../../lib/useLoad';
import { Button } from '../../ui/Button';
import { Paper } from '../../ui/Paper';
import { Room } from '../../ui/Room';
import { Stamp } from '../../ui/Stamp';
import { Body, Display, Em, Eyebrow, Muted } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { color, font } from '../../ui/theme';

const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function QuizScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useLoad(async () => {
    const [deck, questions] = await Promise.all([getDeck(id), deckQuestions(id)]);
    return { deck, questions };
  }, [id]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);

  if (!data) {
    return (
      <Room>
        <TopBar back />
        {error ? <Body style={{ color: color.stopBright }}>{error}</Body> : <ActivityIndicator color={color.lamp} />}
      </Room>
    );
  }

  const { deck, questions } = data;
  const q = questions[index];

  if (!q) {
    const pct = questions.length ? score / questions.length : 0;
    return (
      <Room footer={<Button label="Back to the deck" onPress={() => router.back()} />}>
        <TopBar back="Deck" />
        <Paper stack={2} tilt={1.5} style={{ gap: 12, minHeight: 240 }}>
          <Eyebrow onPaper>{deck.title}</Eyebrow>
          <Display onPaper style={{ fontSize: 64, lineHeight: 66 }}>
            {score}/{questions.length}
          </Display>
          <Text style={styles.verdict}>
            {pct === 1 ? 'Every one. Brilliant.' : pct >= 0.7 ? 'Solid work.' : pct >= 0.4 ? 'Getting there.' : 'Worth another look.'}
          </Text>
          <Stamp
            label={pct >= 0.7 ? 'Pass' : 'Retry'}
            tone={pct >= 0.7 ? 'go' : 'stop'}
            size="lg"
            tilt={-12}
            style={{ position: 'absolute', right: 18, top: 40 }}
          />
        </Paper>
        <Muted style={{ textAlign: 'center' }}>Quiz scores aren’t saved; your flashcard reviews are.</Muted>
      </Room>
    );
  }

  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const right = i === q.answerIndex;
    if (right) setScore((s) => s + 1);
    Haptics.notificationAsync(right ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(
      () => {},
    );
  };

  const next = () => {
    setPicked(null);
    setIndex((i) => i + 1);
  };

  return (
    <Room footer={picked !== null ? <Button label={index + 1 < questions.length ? 'Next question' : 'See my score'} onPress={next} /> : undefined}>
      <TopBar back="Deck" right={<Eyebrow>{`${index + 1} / ${questions.length}`}</Eyebrow>} />
      <View style={{ gap: 8 }}>
        <Eyebrow style={{ color: color.lamp }}>Quiz · {deck.title}</Eyebrow>
        <Display style={styles.prompt}>{q.prompt}</Display>
      </View>

      <View style={{ gap: 12 }}>
        {q.choices.map((choice, i) => {
          const isAnswer = i === q.answerIndex;
          const state = picked === null ? 'open' : isAnswer ? 'right' : i === picked ? 'wrong' : 'dim';
          return (
            <Pressable
              key={i}
              onPress={() => choose(i)}
              disabled={picked !== null}
              accessibilityRole="button"
              accessibilityLabel={`${letters[i]}: ${choice}${state === 'right' ? ', correct answer' : state === 'wrong' ? ', your answer, wrong' : ''}`}
              style={({ pressed }) => [
                styles.choice,
                state === 'right' && styles.right,
                state === 'wrong' && styles.wrong,
                state === 'dim' && { opacity: 0.45 },
                pressed && { transform: [{ translateY: 2 }] },
              ]}
            >
              <Text style={[styles.letter, state === 'right' && { color: color.go }, state === 'wrong' && { color: color.stop }]}>
                {letters[i]}
              </Text>
              <Text style={styles.choiceText}>{choice}</Text>
              {state === 'right' && <Stamp label={picked === i ? 'Correct' : 'Answer'} tone="go" size="sm" tilt={-6} />}
              {state === 'wrong' && <Stamp label="Wrong" tone="stop" size="sm" tilt={6} />}
            </Pressable>
          );
        })}
      </View>

      {picked !== null && q.explanation ? (
        <View style={styles.why}>
          <Eyebrow style={{ color: color.lamp }}>Why</Eyebrow>
          <Body>{q.explanation}</Body>
        </View>
      ) : null}
      {picked === null && (
        <Muted style={{ textAlign: 'center' }}>
          Pick one. <Em>No pressure.</Em>
        </Muted>
      )}
    </Room>
  );
}

const styles = StyleSheet.create({
  prompt: { fontSize: 27, lineHeight: 32, letterSpacing: -0.4 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: color.ink,
    backgroundColor: color.paper,
  },
  right: { backgroundColor: '#e3f4e8' },
  wrong: { backgroundColor: '#fbe3df' },
  letter: { fontFamily: font.monoBold, fontSize: 15, color: color.inkMuted, width: 18 },
  choiceText: { flex: 1, fontFamily: font.uiMedium, fontSize: 16, lineHeight: 22, color: color.ink },
  why: { gap: 8, padding: 18, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.raised },
  verdict: { fontFamily: font.displayItalic, fontSize: 24, color: color.accent },
});
