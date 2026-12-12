import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { api } from '../../api';
import { Card, deckCards, dueCards, generatorLabel, getDeck, renameDeck } from '../../lib/data';
import { interlude } from '../../lib/interlude';
import { message } from '../../lib/errors';
import { useLoad } from '../../lib/useLoad';
import { Button } from '../../ui/Button';
import { Paper } from '../../ui/Paper';
import { Room } from '../../ui/Room';
import { Stamp } from '../../ui/Stamp';
import { Body, Eyebrow, Muted } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { color, font, tabColor } from '../../ui/theme';

async function load(id: string) {
  const deck = await getDeck(id);
  const [cards, due, photoUrl] = await Promise.all([
    deckCards(id),
    dueCards(id),
    deck.sourceFileId
      ? interlude.storage
          .get(deck.sourceFileId)
          .then((o) => o.downloadUrl ?? null)
          .catch(() => null)
      : Promise.resolve(null),
  ]);
  return { deck, cards, due: due.length, photoUrl };
}

export default function DeckScreen() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const { data, error, refreshing, refresh } = useLoad(() => load(id), [id]);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const saveTitle = async () => {
    const t = title.trim();
    setEditing(false);
    if (!data || !t || t === data.deck.title) return;
    try {
      await renameDeck(id, t);
      refresh();
    } catch (err) {
      Alert.alert('Couldn’t rename the deck', message(err));
    }
  };

  const remove = () => {
    Alert.alert('Delete this deck?', 'Its cards, quiz and review history go with it.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await api.study.DeleteDeck(id);
            router.replace('/');
          } catch (err) {
            setBusy(false);
            Alert.alert('Couldn’t delete the deck', message(err));
          }
        },
      },
    ]);
  };

  if (!data) {
    return (
      <Room>
        <TopBar back />
        {error ? <Body style={{ color: color.stopBright }}>{error}</Body> : <ActivityIndicator color={color.lamp} />}
      </Room>
    );
  }

  const { deck, cards, due, photoUrl } = data;

  return (
    <Room refreshing={refreshing} onRefresh={refresh}>
      <TopBar
        back="Desk"
        right={
          <Pressable onPress={remove} disabled={busy} accessibilityRole="button" accessibilityLabel="Delete deck" hitSlop={10}>
            <Text style={styles.delete}>{busy ? 'Deleting…' : 'Delete'}</Text>
          </Pressable>
        }
      />

      <View>
        {deck.subject ? (
          <View style={[styles.tab, { backgroundColor: tabColor(deck.subject) }]}>
            <Text style={styles.tabText}>{deck.subject}</Text>
          </View>
        ) : null}
        <Paper stack={2} style={styles.sheet}>
          {editing ? (
            <TextInput
              value={title}
              onChangeText={setTitle}
              onBlur={saveTitle}
              onSubmitEditing={saveTitle}
              autoFocus
              maxLength={80}
              returnKeyType="done"
              style={[styles.title, styles.titleInput]}
              accessibilityLabel="Deck title"
            />
          ) : (
            <Pressable
              onPress={() => {
                setTitle(deck.title);
                setEditing(true);
              }}
              accessibilityRole="button"
              accessibilityHint="Rename the deck"
            >
              <Text style={styles.title}>{deck.title}</Text>
            </Pressable>
          )}
          {deck.summary ? <Text style={styles.summary}>{deck.summary}</Text> : null}
          {photoUrl && (
            <Image source={{ uri: photoUrl }} style={styles.photo} resizeMode="cover" accessibilityLabel="The page this deck came from" />
          )}
          <View style={styles.meta}>
            <Eyebrow onPaper>
              {deck.cardCount} cards · {deck.questionCount} quiz questions
            </Eyebrow>
            <Eyebrow onPaper>{generatorLabel(deck.generator)}</Eyebrow>
          </View>
          {fresh && <Stamp label="Fresh" tone="accent" tilt={10} style={styles.freshStamp} />}
        </Paper>
      </View>

      <View style={styles.actions}>
        <Button
          label={due > 0 ? `Study ${due} due` : 'Practise all cards'}
          onPress={() => router.push({ pathname: '/study/[id]', params: { id } })}
          style={{ flex: 1.4 }}
        />
        {deck.questionCount > 0 && (
          <Button
            variant="paper"
            label="Quiz"
            onPress={() => router.push({ pathname: '/quiz/[id]', params: { id } })}
            style={{ flex: 1 }}
          />
        )}
      </View>
      {due === 0 && <Muted style={styles.note}>Nothing due here. Practice doesn’t change when cards come back.</Muted>}

      <View style={{ gap: 14, marginTop: 6 }}>
        <Eyebrow>The cards</Eyebrow>
        {cards.map((c) => (
          <CardRow key={c.id} card={c} />
        ))}
      </View>
    </Room>
  );
}

function CardRow({ card }: { card: Card }) {
  const due = new Date(card.dueAt).getTime() <= Date.now();
  return (
    <View style={styles.row}>
      <Text style={styles.front}>{card.front}</Text>
      <Text style={styles.back}>{card.back}</Text>
      <Eyebrow style={styles.rowMeta}>{due ? 'Due now' : `Back ${whenLabel(card.dueAt)}`}</Eyebrow>
    </View>
  );
}

function whenLabel(iso: string): string {
  const days = Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (days <= 1) return 'tomorrow';
  if (days < 30) return `in ${days} days`;
  return 'on ' + new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  delete: { fontFamily: font.uiMedium, fontSize: 15, color: color.stopBright },
  tab: {
    alignSelf: 'flex-start',
    marginLeft: 20,
    marginBottom: -2,
    paddingHorizontal: 11,
    paddingTop: 5,
    paddingBottom: 7,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: color.ink,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    zIndex: 1,
  },
  tabText: { fontFamily: font.monoBold, fontSize: 11, letterSpacing: 1.3, textTransform: 'uppercase', color: color.ink },
  sheet: { gap: 14, padding: 22 },
  title: { fontFamily: font.display, fontSize: 32, lineHeight: 35, color: color.ink, letterSpacing: -0.8 },
  titleInput: { padding: 0, borderBottomWidth: 2, borderColor: color.accent },
  summary: { fontFamily: font.serif, fontSize: 17, lineHeight: 25, color: color.ink },
  photo: { height: 160, borderRadius: 8, borderWidth: 1.5, borderColor: color.ink },
  meta: { gap: 6, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: color.paperDeep, paddingTop: 12 },
  freshStamp: { position: 'absolute', right: 14, top: 12 },
  actions: { flexDirection: 'row', gap: 14 },
  note: { fontSize: 13.5, marginTop: -8 },
  row: {
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  front: { fontFamily: font.uiBold, fontSize: 16, lineHeight: 22, color: color.text },
  back: { fontFamily: font.ui, fontSize: 15, lineHeight: 21, color: color.muted },
  rowMeta: { fontSize: 9.5, color: color.lamp },
});
