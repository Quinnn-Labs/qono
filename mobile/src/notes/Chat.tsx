import { ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { api } from '../api';
import { message } from '../lib/errors';
import { listMessages, Message } from '../lib/notes';
import { RoundButton } from '../ui/Buttons';
import { ArtName, Illustration } from '../ui/Illustration';
import { Markdown } from '../ui/Markdown';
import { Muted } from '../ui/Text';
import { font, useTheme } from '../ui/theme';

/**
 * A chat with Qono about the learner's notes: one note (noteId) or all of
 * them. Answers cite the notes they came from; tapping one opens it.
 */
export function Chat({
  noteId,
  suggestions,
  empty,
  art,
}: {
  noteId: string | null;
  suggestions: string[];
  empty: string;
  /** An illustration above the empty chat. */
  art?: ArtName;
}) {
  const t = useTheme();
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    listMessages(noteId).then(setMessages, (err) => setError(message(err)));
  }, [noteId]);

  const send = async (q = draft) => {
    const question = q.trim();
    if (!question || thinking) return;
    setDraft('');
    setError(null);
    const mine: Message = { id: `local-${Date.now()}`, role: 'learner', text: question, sources: [], createdAt: new Date().toISOString() };
    setMessages((m) => [...(m ?? []), mine]);
    setThinking(true);
    try {
      const res = await api.study.Ask({ question, note_id: noteId ?? '' });
      setMessages((m) => [
        ...(m ?? []),
        { id: `local-${Date.now()}-a`, role: 'qono', text: res.answer, sources: res.sources, createdAt: new Date().toISOString() },
      ]);
    } catch (err) {
      setError(message(err));
    } finally {
      setThinking(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
      >
        {!messages && !error && <ActivityIndicator color={t.text} />}
        {messages?.length === 0 && (
          <View style={{ gap: 14 }}>
            {art && <Illustration name={art} width={260} />}
            <Muted>{empty}</Muted>
            {suggestions.map((s) => (
              <Pressable key={s} onPress={() => send(s)} accessibilityRole="button" style={[styles.suggestion, { backgroundColor: t.surface }]}>
                <Text style={[styles.suggestionText, { color: t.text }]}>{s}</Text>
                <Feather name="arrow-up-right" size={16} color={t.muted} />
              </Pressable>
            ))}
          </View>
        )}
        {messages?.map((m) =>
          m.role === 'learner' ? (
            <View key={m.id} style={[styles.mine, { backgroundColor: t.button }]}>
              <Text style={[styles.mineText, { color: t.onButton }]}>{m.text}</Text>
            </View>
          ) : (
            <View key={m.id} style={styles.theirs}>
              <Markdown
                text={m.text}
                onCite={(n) => {
                  const src = m.sources[n - 1] ?? m.sources[0];
                  if (src) router.push({ pathname: '/note/[id]', params: { id: src.id } });
                }}
              />
              {m.sources.length > 0 && !noteId && (
                <View style={styles.sources}>
                  {m.sources.map((s, i) => (
                    <Pressable
                      key={s.id}
                      onPress={() => router.push({ pathname: '/note/[id]', params: { id: s.id } })}
                      accessibilityRole="link"
                      style={[styles.source, { backgroundColor: t.surface }]}
                    >
                      <Text style={[styles.sourceText, { color: t.text }]} numberOfLines={1}>
                        {i + 1}. {s.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ),
        )}
        {thinking && <ActivityIndicator color={t.text} style={{ alignSelf: 'flex-start' }} />}
        {error && <Text style={[styles.error, { color: t.danger }]}>{error}</Text>}
      </ScrollView>

      <View style={[styles.composer, { borderColor: t.line }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={noteId ? 'Ask about this note' : 'Ask about your notes'}
          placeholderTextColor={t.faint}
          multiline
          submitBehavior="submit"
          onSubmitEditing={() => send()}
          style={[styles.input, { backgroundColor: t.surface, color: t.text }]}
          accessibilityLabel="Your question"
        />
        <RoundButton icon="arrow-up" label="Ask" onPress={() => send()} disabled={!draft.trim() || thinking} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16, paddingVertical: 12 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, paddingHorizontal: 18, paddingVertical: 14 },
  suggestionText: { flex: 1, fontFamily: font.ui, fontSize: 15 },
  mine: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 22, borderBottomRightRadius: 6, paddingHorizontal: 16, paddingVertical: 11 },
  mineText: { fontFamily: font.ui, fontSize: 16, lineHeight: 23 },
  theirs: { alignSelf: 'stretch', gap: 10 },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  source: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7, maxWidth: 240 },
  sourceText: { fontFamily: font.uiMedium, fontSize: 13 },
  error: { fontFamily: font.uiMedium },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontFamily: font.ui, fontSize: 16 },
});
