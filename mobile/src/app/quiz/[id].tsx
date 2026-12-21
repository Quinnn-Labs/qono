import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { deckQuestions, getDeck } from '../../lib/data';
import { useLoad } from '../../lib/useLoad';
import { PillButton } from '../../ui/Buttons';
import { Illustration } from '../../ui/Illustration';
import { Screen, TopBar } from '../../ui/Screen';
import { Body, Display, Muted, Title } from '../../ui/Text';
import { withSymbols } from '../../ui/math';
import { font, useTheme } from '../../ui/theme';

const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function Quiz() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useLoad(async () => ({ deck: await getDeck(id), questions: await deckQuestions(id) }), [id], { once: true });
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);

  if (!data) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}
      </Screen>
    );
  }
  const { deck, questions } = data;
  const q = questions[index];

  if (!q) {
    const pct = questions.length ? score / questions.length : 0;
    return (
      <Screen footer={<PillButton label="Done" onPress={() => router.back()} />}>
        <TopBar />
        <Illustration name="trophy" width={Math.min(width - 48, 320)} />
        <Muted>{deck.title}</Muted>
        <Display>
          {score} of {questions.length}.
        </Display>
        <Body>{pct === 1 ? 'Every one. Brilliant.' : pct >= 0.7 ? 'Solid work.' : pct >= 0.4 ? 'Getting there.' : 'Worth another look at the note.'}</Body>
      </Screen>
    );
  }

  const choose = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const right = i === q.answerIndex;
    if (right) setScore((s) => s + 1);
    Haptics.notificationAsync(right ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
  };

  return (
    <Screen
      footer={
        picked !== null ? (
          <PillButton
            label={index + 1 < questions.length ? 'Next question' : 'See my score'}
            onPress={() => {
              setPicked(null);
              setIndex((i) => i + 1);
            }}
          />
        ) : undefined
      }
    >
      <TopBar right={<Muted>{`${index + 1} of ${questions.length}`}</Muted>} />
      <Title>{withSymbols(q.prompt)}</Title>
      <View style={{ gap: 10 }}>
        {q.choices.map((choice, i) => {
          const state = picked === null ? 'open' : i === q.answerIndex ? 'right' : i === picked ? 'wrong' : 'dim';
          return (
            <Pressable
              key={i}
              onPress={() => choose(i)}
              disabled={picked !== null}
              accessibilityRole="button"
              accessibilityLabel={`${letters[i]}: ${choice}${state === 'right' ? ', correct' : state === 'wrong' ? ', wrong' : ''}`}
              style={[
                styles.choice,
                { backgroundColor: state === 'right' ? t.successSoft : state === 'wrong' ? t.dangerSoft : t.surface },
                state === 'dim' && { opacity: 0.45 },
              ]}
            >
              <Text style={[styles.letter, { color: state === 'open' ? t.muted : state === 'right' ? t.leaf : t.danger }]}>{letters[i]}</Text>
              <Text style={[styles.text, { color: state === 'right' ? t.success : t.text }]}>{withSymbols(choice)}</Text>
              {state === 'right' && <Feather name="check" size={18} color={t.leaf} />}
              {state === 'wrong' && <Feather name="x" size={18} color={t.danger} />}
            </Pressable>
          );
        })}
      </View>
      {picked !== null && q.explanation ? <Body style={{ color: t.muted }}>{withSymbols(q.explanation)}</Body> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 20 },
  letter: { fontFamily: font.uiBold, fontSize: 15, width: 18 },
  text: { flex: 1, fontFamily: font.ui, fontSize: 16, lineHeight: 22 },
});
