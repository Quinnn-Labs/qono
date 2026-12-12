import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { api } from '../api';
import { Deck, dueByDeck, generatorLabel, listDecks, progress } from '../lib/data';
import { useSession } from '../lib/session';
import { useLoad } from '../lib/useLoad';
import { Button } from '../ui/Button';
import { Paper } from '../ui/Paper';
import { Room } from '../ui/Room';
import { Stamp } from '../ui/Stamp';
import { Body, Display, Em, Eyebrow, Muted } from '../ui/Text';
import { TopBar } from '../ui/TopBar';
import { color, font, tabColor } from '../ui/theme';

async function loadDesk() {
  const [decks, due, prog, allowance] = await Promise.all([
    listDecks(),
    dueByDeck(),
    progress(),
    api.study.GetAllowance(),
  ]);
  const dueTotal = decks.reduce((n, d) => n + (due.get(d.id) ?? 0), 0);
  return { decks, due, prog, allowance, dueTotal };
}

export default function DeskScreen() {
  const { user } = useSession();
  const { data, error, loading, refreshing, refresh } = useLoad(loadDesk, []);
  const firstName = user?.displayName?.split(' ')[0];

  return (
    <Room refreshing={refreshing} onRefresh={refresh}>
      <TopBar
        right={
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Account and settings"
            style={styles.avatar}
            hitSlop={8}
          >
            <Text style={styles.avatarText}>{(firstName ?? user?.email ?? '?').slice(0, 1).toUpperCase()}</Text>
          </Pressable>
        }
      />

      <View style={styles.head}>
        <Eyebrow>{today()}</Eyebrow>
        {loading ? (
          <ActivityIndicator color={color.lamp} style={{ alignSelf: 'flex-start', marginTop: 16 }} />
        ) : data && data.decks.length === 0 ? (
          <Display>
            {firstName ? `${firstName}, let’s ` : 'Let’s '}
            <Em>make your first deck.</Em>
          </Display>
        ) : data && data.dueTotal > 0 ? (
          <Display>
            {data.dueTotal} {data.dueTotal === 1 ? 'card' : 'cards'} <Em>due today.</Em>
          </Display>
        ) : (
          <Display>
            All caught up. <Em>Nicely done.</Em>
          </Display>
        )}
      </View>

      {error && <Body style={styles.error}>{error}</Body>}

      {data && data.decks.length > 0 && (
        <View style={styles.stats}>
          <Stat label="Day streak" value={data.prog.streak} />
          <Stat label="Reviewed today" value={data.prog.reviewedToday} />
          <Stat label="Decks" value={data.decks.length} />
        </View>
      )}

      {data && data.dueTotal > 0 && (
        <Button label={`Study the ${data.dueTotal} due`} onPress={() => router.push('/study/due')} />
      )}
      <Button
        variant={data && data.dueTotal > 0 ? 'paper' : 'lamp'}
        label="New deck from notes"
        onPress={() => router.push('/new')}
        icon={<Text style={[styles.plus, data && data.dueTotal > 0 ? { color: color.ink } : null]}>+</Text>}
      />

      {data && data.decks.length === 0 && <Welcome />}

      {data && data.decks.length > 0 && (
        <View style={styles.section}>
          <Eyebrow>Your decks</Eyebrow>
          {data.decks.map((deck, i) => (
            <DeckRow key={deck.id} deck={deck} due={data.due.get(deck.id) ?? 0} tilt={i % 2 ? 0.8 : -0.8} />
          ))}
        </View>
      )}

      {data && !data.allowance.ai && (
        <Muted style={styles.offline}>
          This server runs without an AI key, so decks are made offline from typed notes. Photos and explanations
          need AI.
        </Muted>
      )}
    </Room>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Eyebrow style={styles.statLabel}>{label}</Eyebrow>
    </View>
  );
}

function DeckRow({ deck, due, tilt }: { deck: Deck; due: number; tilt: number }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/deck/[id]', params: { id: deck.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${deck.title}, ${deck.cardCount} cards${due ? `, ${due} due` : ''}`}
    >
      {({ pressed }) => (
        <View style={{ transform: [{ translateY: pressed ? 2 : 0 }] }}>
          {deck.subject ? (
            <View style={[styles.tab, { backgroundColor: tabColor(deck.subject) }]}>
              <Text style={styles.tabText} numberOfLines={1}>
                {deck.subject}
              </Text>
            </View>
          ) : null}
          <Paper stack={deck.cardCount > 10 ? 2 : 1} tilt={tilt} style={styles.deck}>
            <Text style={styles.deckTitle} numberOfLines={2}>
              {deck.title}
            </Text>
            <View style={styles.deckMeta}>
              <Eyebrow onPaper>
                {deck.cardCount} cards{deck.questionCount ? ` · ${deck.questionCount} quiz` : ''}
              </Eyebrow>
              {due > 0 ? (
                <Stamp label={`${due} due`} tone="accent" size="sm" tilt={-4} />
              ) : (
                <Stamp label="Done" tone="go" size="sm" tilt={-4} />
              )}
            </View>
            {deck.generator === 'offline' && (
              <Eyebrow onPaper style={styles.made}>
                {generatorLabel(deck.generator)}
              </Eyebrow>
            )}
          </Paper>
        </View>
      )}
    </Pressable>
  );
}

function Welcome() {
  const steps = [
    ['Paste notes', 'or photograph a page from your notebook or textbook.'],
    ['Get a deck', 'Qono writes flashcards and a short quiz from it.'],
    ['Review daily', 'cards come back just before you’d forget them.'],
  ];
  return (
    <Paper ruled tilt={1}>
      <Eyebrow onPaper style={{ marginBottom: 18 }}>
        How it works
      </Eyebrow>
      <View style={{ gap: 12 }}>
        {steps.map(([title, body], i) => (
          <Text key={title} style={styles.step}>
            <Text style={styles.stepNum}>{i + 1}. </Text>
            <Text style={styles.stepTitle}>{title} </Text>
            {body}
          </Text>
        ))}
      </View>
    </Paper>
  );
}

function today(): string {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: color.paper,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.raised,
  },
  avatarText: { fontFamily: font.uiBold, fontSize: 16, color: color.text },
  head: { gap: 10, marginTop: 10 },
  error: { color: color.stopBright },
  stats: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 14,
    backgroundColor: color.raised + 'cc',
  },
  stat: { flex: 1, paddingVertical: 14, paddingHorizontal: 12, gap: 4 },
  statValue: { fontFamily: font.display, fontSize: 28, color: color.text },
  statLabel: { fontSize: 9.5 },
  plus: { fontFamily: font.uiBold, fontSize: 22, color: '#fff', marginTop: -2 },
  section: { gap: 18, marginTop: 8 },
  tab: {
    alignSelf: 'flex-start',
    marginLeft: 18,
    marginBottom: -2,
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 6,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: color.ink,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    maxWidth: 200,
    zIndex: 1,
  },
  tabText: { fontFamily: font.monoBold, fontSize: 10.5, letterSpacing: 1.2, textTransform: 'uppercase', color: color.ink },
  deck: { gap: 12 },
  deckTitle: { fontFamily: font.display, fontSize: 24, lineHeight: 27, color: color.ink, letterSpacing: -0.4 },
  deckMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  made: { fontSize: 9.5 },
  offline: { fontSize: 13.5, lineHeight: 19, textAlign: 'center', marginTop: 6 },
  step: { fontFamily: font.ui, fontSize: 16, lineHeight: 30, color: color.ink },
  stepNum: { fontFamily: font.monoBold, color: color.accent },
  stepTitle: { fontFamily: font.uiBold },
});
