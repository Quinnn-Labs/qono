import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { message } from '../../lib/errors';
import { finishQuiz, getQuiz, makeQuiz, Quiz } from '../../lib/quizzes';
import { getSubject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { PillButton } from '../../ui/Buttons';
import { Eyebrow, HeroCard, Ring } from '../../ui/Desk';
import { Markdown } from '../../ui/Markdown';
import { withSymbols } from '../../ui/math';
import { Alert } from '../../ui/Popup';
import { Screen, TopBar } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, lift, tint, useTheme } from '../../ui/theme';

const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

/** Takes a quiz on a subject: one question at a time, each explained once answered, then the score and what to revisit. */
export default function SubjectQuiz() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useLoad(
    async () => {
      const quiz = await getQuiz(id);
      return { quiz, subject: await getSubject(quiz.subjectId) };
    },
    [id],
    { once: true },
  );
  const [answers, setAnswers] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  if (!data) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} style={{ marginTop: 40 }} />}
      </Screen>
    );
  }
  const { quiz, subject } = data;
  const total = quiz.questions.length;

  if (done || quiz.finishedAt) {
    return <Results quiz={quiz} answers={quiz.finishedAt ? (quiz.answers ?? []) : answers} subjectName={subject.name} />;
  }

  return (
    <Question
      quiz={quiz}
      saving={saving}
      onPick={(i) => setAnswers((a) => [...a, i])}
      onNext={async () => {
        if (answers.length < total) return;
        setSaving(true);
        try {
          const score = answers.filter((a, i) => a === quiz.questions[i].answer).length;
          await finishQuiz(quiz.id, answers, score);
        } catch (err) {
          // The result still shows; only the history misses it.
          Alert.alert('Couldn’t save your score', message(err));
        } finally {
          setSaving(false);
          setDone(true);
        }
      }}
    />
  );
}

/** The questions in turn; each answer is handed up as it's picked. */
function Question({ quiz, saving, onPick, onNext }: { quiz: Quiz; saving: boolean; onPick: (i: number) => void; onNext: () => void }) {
  const t = useTheme();
  const [shown, setShown] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const total = quiz.questions.length;
  const q = quiz.questions[shown];

  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    onPick(i);
    Haptics.notificationAsync(i === q.answer ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
  };
  const next = () => {
    if (shown + 1 < total) {
      setShown((s) => s + 1);
      setPicked(null);
    } else onNext();
  };

  return (
    <Screen
      footer={
        picked !== null ? (
          <PillButton label={shown + 1 < total ? 'Next question' : 'See my score'} icon="arrow-right" busy={saving} onPress={next} />
        ) : undefined
      }
    >
      <TopBar right={<Muted>{`${shown + 1} of ${total}`}</Muted>} />
      <View style={[styles.track, { backgroundColor: t.surfaceStrong }]}>
        <View style={[styles.fill, { backgroundColor: t.coral, width: `${((shown + (picked !== null ? 1 : 0)) / total) * 100}%` }]} />
      </View>
      <Text style={[styles.prompt, { color: t.text }]}>{withSymbols(q.prompt)}</Text>
      <View style={{ gap: 10 }}>
        {q.choices.map((choice, i) => {
          const state = picked === null ? 'open' : i === q.answer ? 'right' : i === picked ? 'wrong' : 'dim';
          return (
            <Pressable
              key={i}
              onPress={() => choose(i)}
              disabled={picked !== null}
              accessibilityRole="button"
              accessibilityLabel={`${letters[i]}: ${choice}${state === 'right' ? ', correct' : state === 'wrong' ? ', wrong' : ''}`}
              style={({ pressed }) => [
                styles.choice,
                lift(t),
                {
                  backgroundColor: state === 'right' ? t.successSoft : state === 'wrong' ? t.dangerSoft : t.surface,
                  opacity: state === 'dim' ? 0.45 : 1,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <View style={[styles.letterBox, { backgroundColor: state === 'open' ? t.surfaceStrong : 'transparent' }]}>
                <Text style={[styles.letter, { color: state === 'open' ? t.muted : state === 'right' ? t.leaf : t.danger }]}>{letters[i]}</Text>
              </View>
              <Text style={[styles.choiceText, { color: state === 'right' ? t.success : t.text }]}>{withSymbols(choice)}</Text>
              {state === 'right' && <Feather name="check" size={18} color={t.leaf} />}
              {state === 'wrong' && <Feather name="x" size={18} color={t.danger} />}
            </Pressable>
          );
        })}
      </View>
      {picked !== null && !!q.explanation && (
        <View style={[styles.why, { backgroundColor: tint(picked === q.answer ? t.leaf : t.sun, 0.12) }]}>
          <Text style={[styles.whyTitle, { color: picked === q.answer ? t.success : t.text }]}>{picked === q.answer ? 'Right!' : 'Not quite'}</Text>
          <Markdown text={q.explanation} />
        </View>
      )}
    </Screen>
  );
}

function Results({ quiz, answers, subjectName }: { quiz: Quiz; answers: number[]; subjectName: string }) {
  const t = useTheme();
  const total = quiz.questions.length;
  const score = answers.filter((a, i) => a === quiz.questions[i]?.answer).length;
  const share = total ? score / total : 0;
  const missed = quiz.questions.map((q, i) => ({ q, i, mine: answers[i] })).filter(({ q, mine }) => mine !== q.answer);
  const [again, setAgain] = useState(false);

  const retake = async () => {
    setAgain(true);
    try {
      const next = await makeQuiz(quiz.subjectId, total <= 5 ? 5 : total <= 10 ? 10 : 20);
      router.replace({ pathname: '/subject-quiz/[id]', params: { id: next } });
    } catch (err) {
      Alert.alert('Couldn’t make a new quiz', message(err));
      setAgain(false);
    }
  };

  return (
    <Screen
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <PillButton kind="secondary" label="Done" onPress={() => router.back()} style={{ flex: 1 }} />
          <PillButton label="New quiz" icon="refresh-cw" busy={again} onPress={retake} style={{ flex: 1 }} />
        </View>
      }
    >
      <TopBar />
      <HeroCard>
        <View style={styles.resultRow}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[styles.resultEyebrow, { color: tint(t.onHero, 0.8) }]}>{subjectName.toUpperCase()}</Text>
            <Text style={[styles.resultTitle, { color: t.onHero }]}>
              {share === 1 ? 'Every one!' : share >= 0.7 ? 'Solid work.' : share >= 0.4 ? 'Getting there.' : 'Worth another look.'}
            </Text>
            <Text style={[styles.resultSub, { color: tint(t.onHero, 0.9) }]}>
              {missed.length === 0 ? 'Nothing to revisit.' : missed.length === 1 ? '1 question to revisit below.' : `${missed.length} questions to revisit below.`}
            </Text>
          </View>
          <Ring share={share} size={104} stroke={9} color={t.onHero} track={tint(t.onHero, 0.25)}>
            <Text style={[styles.ringBig, { color: t.onHero }]}>{score}</Text>
            <Text style={[styles.ringSmall, { color: tint(t.onHero, 0.85) }]}>of {total}</Text>
          </Ring>
        </View>
      </HeroCard>

      {missed.length > 0 && (
        <>
          <Eyebrow title="To revisit" />
          {missed.map(({ q, i, mine }) => (
            <View key={i} style={[styles.miss, lift(t), { backgroundColor: t.surface }]}>
              <Text style={[styles.missPrompt, { color: t.text }]}>{withSymbols(q.prompt)}</Text>
              <View style={styles.missRow}>
                <Feather name="x" size={15} color={t.danger} />
                <Text style={[styles.missText, { color: t.muted, textDecorationLine: 'line-through' }]}>{withSymbols(q.choices[mine] ?? 'No answer')}</Text>
              </View>
              <View style={styles.missRow}>
                <Feather name="check" size={15} color={t.leaf} />
                <Text style={[styles.missText, { color: t.success }]}>{withSymbols(q.choices[q.answer] ?? '')}</Text>
              </View>
              {!!q.explanation && <Markdown text={q.explanation} />}
            </View>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: -4 },
  fill: { height: 6, borderRadius: 3 },
  prompt: { fontFamily: font.display, fontSize: 24, lineHeight: 31, marginVertical: 6 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 20 },
  letterBox: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: font.uiBold, fontSize: 14 },
  choiceText: { flex: 1, fontFamily: font.uiMedium, fontSize: 16, lineHeight: 22 },
  why: { borderRadius: 18, padding: 16, gap: 6 },
  whyTitle: { fontFamily: font.uiBold, fontSize: 15 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  resultEyebrow: { fontFamily: font.uiBold, fontSize: 12, letterSpacing: 1.4 },
  resultTitle: { fontFamily: font.display, fontSize: 28, lineHeight: 34 },
  resultSub: { fontFamily: font.uiMedium, fontSize: 15 },
  ringBig: { fontFamily: font.display, fontSize: 30, lineHeight: 34 },
  ringSmall: { fontFamily: font.uiMedium, fontSize: 12 },
  miss: { borderRadius: 20, padding: 16, gap: 8 },
  missPrompt: { fontFamily: font.uiBold, fontSize: 16, lineHeight: 22 },
  missRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  missText: { flex: 1, fontFamily: font.uiMedium, fontSize: 15 },
});
