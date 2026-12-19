import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { api } from '../../../api';
import { message } from '../../../lib/errors';
import { getAllowance } from '../../../lib/allowance';
import { getNote, Note } from '../../../lib/notes';
import { readTable } from '../../../lib/offline';
import { useLoad } from '../../../lib/useLoad';
import { readHandwriting } from '../../../notes/actions';
import { Chat } from '../../../notes/Chat';
import { Chip, PillButton } from '../../../ui/Buttons';
import { Markdown } from '../../../ui/Markdown';
import { Screen, TopBar } from '../../../ui/Screen';
import { Body, Muted, Title } from '../../../ui/Text';
import { font, useTheme } from '../../../ui/theme';

type Tab = 'guide' | 'cards' | 'ask';

async function load(id: string) {
  const [note, allowance, decks] = await Promise.all([
    getNote(id),
    getAllowance(),
    readTable('decks').list({
      filters: [
        { column: 'note_id', op: 'eq', value: id },
        { column: 'status', op: 'eq', value: 'ready' },
      ],
      orderBy: 'created_at',
      order: 'DESC',
    }),
  ]);
  return { note, allowance, decks };
}

/** A note's study tools: a study guide, flashcards and a quiz, and a chat. */
export default function NoteStudy() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, refresh } = useLoad(() => load(id), [id]);
  const [tab, setTab] = useState<Tab>('guide');

  if (!data) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}
      </Screen>
    );
  }
  const { note, allowance, decks } = data;
  const unread = note.kind !== 'typed' && !note.text.trim();

  const body =
    unread ? (
      <NeedsText note={note} vision={allowance.vision} transcription={allowance.transcription} onDone={refresh} />
    ) : tab === 'guide' ? (
      <Guide note={note} ai={allowance.ai} onDone={refresh} />
    ) : tab === 'cards' ? (
      <Cards note={note} decks={decks} />
    ) : null;

  return (
    <Screen scroll={tab !== 'ask' || unread}>
      <TopBar />
      <View style={{ gap: 4 }}>
        <Muted numberOfLines={1}>{note.title || 'Untitled note'}</Muted>
        <Title>Study tools</Title>
      </View>
      {!allowance.ai && (
        <Pressable onPress={() => router.push('/keys')} accessibilityRole="button" style={[styles.banner, { backgroundColor: t.surface }]}>
          <Feather name="key" size={18} color={t.text} />
          <Text style={[styles.bannerText, { color: t.text }]}>
            Add an AI key for better study guides, answers and flashcards. Without one, Qono works offline and simply.
          </Text>
        </Pressable>
      )}
      {!unread && (
        <View style={styles.tabs}>
          <Chip label="Study guide" icon="book-open" on={tab === 'guide'} onPress={() => setTab('guide')} />
          <Chip label="Flashcards" icon="layers" on={tab === 'cards'} onPress={() => setTab('cards')} />
          <Chip label="Ask" icon="message-circle" on={tab === 'ask'} onPress={() => setTab('ask')} />
        </View>
      )}
      {body}
      {!unread && tab === 'ask' && (
        <View style={{ flex: 1, minHeight: 400 }}>
          <Chat
            noteId={note.id}
            empty="Ask anything about this note. Qono answers from what it says."
            suggestions={['Explain the main idea simply', 'What should I remember from this?', 'Quiz me with three questions']}
          />
        </View>
      )}
    </Screen>
  );
}

/** A handwritten or lecture note that has no text for the AI yet. */
function NeedsText({ note, vision, transcription, onDone }: { note: Note; vision: boolean; transcription: boolean; onDone: () => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const can = note.kind === 'handwritten' ? vision : transcription;
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      if (note.kind === 'handwritten') await readHandwriting(note.id);
      else await api.study.TranscribeLecture(note.id);
      onDone();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[styles.card, { backgroundColor: t.surface }]}>
      <Body>
        {note.kind === 'handwritten'
          ? 'Qono needs to read your handwriting before it can help you study it.'
          : 'Qono needs to write this lecture out before it can help you study it.'}
      </Body>
      {can ? (
        <PillButton
          label={note.kind === 'handwritten' ? 'Read my handwriting' : 'Transcribe the lecture'}
          icon="zap"
          busy={busy}
          onPress={go}
        />
      ) : (
        <>
          <Muted>
            {note.kind === 'handwritten'
              ? 'Reading handwriting needs an AI key whose model can see images.'
              : 'Transcribing needs an OpenAI, Groq or Gemini key.'}
          </Muted>
          <PillButton label="Add an AI key" icon="key" onPress={() => router.push('/keys')} />
        </>
      )}
      {error && <Text style={{ color: t.danger, fontFamily: font.uiMedium }}>{error}</Text>}
    </View>
  );
}

function Guide({ note, ai, onDone }: { note: Note; ai: boolean; onDone: () => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.study.WriteStudyGuide(note.id);
      onDone();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 18 }}>
      {note.guide ? (
        <>
          <Markdown text={note.guide} />
          <Muted style={{ fontSize: 13 }}>Written by {note.guideBy === 'offline' ? 'Qono offline' : note.guideBy}</Muted>
          <PillButton kind="secondary" label="Write it again" icon="refresh-cw" busy={busy} onPress={write} />
        </>
      ) : (
        <View style={[styles.card, { backgroundColor: t.surface }]}>
          <Body>A study guide rewrites your note in a clear order, with the key terms in bold and questions to check yourself.</Body>
          <PillButton label="Write a study guide" icon="book-open" busy={busy} onPress={write} />
          {!ai && <Muted>Offline, the guide only reorganises your key terms and points.</Muted>}
        </View>
      )}
      {error && <Text style={{ color: t.danger, fontFamily: font.uiMedium }}>{error}</Text>}
    </View>
  );
}

function Cards({ note, decks }: { note: Note; decks: Record<string, unknown>[] }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const make = async () => {
    setBusy(true);
    setError(null);
    try {
      const deck = await api.study.CreateDeck({ note_id: note.id, notes: '', photo_id: '', subject: '', subject_id: '' });
      router.push({ pathname: '/deck/[id]', params: { id: deck.id, fresh: '1' } });
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      {decks.map((d) => (
        <Pressable
          key={String(d.id)}
          onPress={() => router.push({ pathname: '/deck/[id]', params: { id: String(d.id) } })}
          accessibilityRole="button"
          style={[styles.deck, { backgroundColor: t.surface }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.deckTitle, { color: t.text }]}>{String(d.title)}</Text>
            <Muted>
              {String(d.card_count)} cards · {String(d.question_count)} quiz questions
            </Muted>
          </View>
          <Feather name="chevron-right" size={20} color={t.muted} />
        </Pressable>
      ))}
      <View style={[styles.card, { backgroundColor: t.surface }]}>
        <Body>
          {decks.length
            ? 'Made changes to the note? Make a fresh set.'
            : 'Turn this note into flashcards that come back just before you’d forget them, and a short quiz.'}
        </Body>
        <PillButton label="Make flashcards and a quiz" icon="layers" busy={busy} onPress={make} />
      </View>
      {error && <Text style={{ color: t.danger, fontFamily: font.uiMedium }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  banner: { flexDirection: 'row', gap: 12, alignItems: 'center', borderRadius: 18, padding: 16 },
  bannerText: { flex: 1, fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
  card: { borderRadius: 24, padding: 20, gap: 16 },
  deck: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, padding: 18 },
  deckTitle: { fontFamily: font.display, fontSize: 20, lineHeight: 25, marginBottom: 4 },
});
