import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { api } from '../../api';
import { deckCards, dueCards, generatorLabel, getDeck, renameDeck } from '../../lib/data';
import { message } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import { IconButton, PillButton } from '../../ui/Buttons';
import { Screen, TopBar } from '../../ui/Screen';
import { Body, Label, Muted } from '../../ui/Text';
import { font, useTheme } from '../../ui/theme';
import { Alert } from '../../ui/Popup';

async function load(id: string) {
  const [deck, cards, due] = await Promise.all([getDeck(id), deckCards(id), dueCards(id)]);
  return { deck, cards, due: due.length };
}

export default function DeckScreen() {
  const t = useTheme();
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const { data, error, refreshing, refresh } = useLoad(() => load(id), [id]);
  const [title, setTitle] = useState<string | null>(null);

  const remove = () =>
    Alert.alert('Delete this deck?', 'Its cards, quiz and review history go with it. The note stays.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.study.DeleteDeck(id);
            router.back();
          } catch (err) {
            Alert.alert('Couldn’t delete the deck', message(err));
          }
        },
      },
    ]);

  if (!data) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}
      </Screen>
    );
  }
  const { deck, cards, due } = data;

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={refresh}
      footer={
        <View style={styles.actions}>
          <PillButton
            label={due > 0 ? `Study ${due} due` : 'Practise all'}
            icon="play"
            onPress={() => router.push({ pathname: '/study/[id]', params: { id } })}
            style={{ flex: 1.3 }}
          />
          {deck.questionCount > 0 && (
            <PillButton kind="secondary" label="Quiz" icon="help-circle" onPress={() => router.push({ pathname: '/quiz/[id]', params: { id } })} style={{ flex: 1 }} />
          )}
        </View>
      }
    >
      <TopBar right={<IconButton icon="trash-2" label="Delete deck" onPress={remove} />} />
      {fresh && <Muted style={{ color: t.leaf }}>Your flashcards are ready.</Muted>}
      <TextInput
        value={title ?? deck.title}
        onChangeText={setTitle}
        onBlur={() => {
          const next = title?.trim();
          if (next && next !== deck.title) renameDeck(id, next).then(refresh, (err) => Alert.alert('Couldn’t rename', message(err)));
          setTitle(null);
        }}
        multiline
        style={[styles.title, { color: t.text }]}
        accessibilityLabel="Deck title"
      />
      {deck.summary ? <Body>{deck.summary}</Body> : null}
      <Muted style={{ fontSize: 13 }}>
        {deck.cardCount} cards · {deck.questionCount} quiz questions · {generatorLabel(deck.generator)}
      </Muted>
      {due === 0 && <Muted>Nothing due. Practice doesn’t change when cards come back.</Muted>}

      <Label>The cards</Label>
      {cards.map((c) => (
        <View key={c.id} style={[styles.card, { backgroundColor: t.surface }]}>
          <Text style={[styles.front, { color: t.text }]}>{c.front}</Text>
          <Text style={[styles.back, { color: t.muted }]}>{c.back}</Text>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: font.display, fontSize: 36, lineHeight: 42, padding: 0 },
  actions: { flexDirection: 'row', gap: 12 },
  card: { borderRadius: 20, padding: 18, gap: 6 },
  front: { fontFamily: font.uiMedium, fontSize: 16, lineHeight: 22 },
  back: { fontFamily: font.ui, fontSize: 15, lineHeight: 21 },
});
