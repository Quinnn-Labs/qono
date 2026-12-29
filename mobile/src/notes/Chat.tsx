import { ComponentRef, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { api } from '../api';
import { message } from '../lib/errors';
import { listMessages, Message, MessageSource } from '../lib/notes';
import type { IconName } from '../ui/Buttons';
import { ArtName, Illustration } from '../ui/Illustration';
import { Markdown } from '../ui/Markdown';
import { Muted } from '../ui/Text';
import { font, lift, tint, useTheme } from '../ui/theme';
import { QonoMark } from '../ui/Logo';

/**
 * A chat with Qono about the learner's notes: one note (noteId) or all of
 * them. Answers cite the notes they came from; tapping one opens it.
 */
export function Chat({
  noteId,
  sourceId = null,
  sourceIds,
  context,
  suggestions,
  empty,
  art,
  title,
}: {
  noteId: string | null;
  /** Asks about one resource the learner is reading, instead of notes. */
  sourceId?: string | null;
  /** A selected set of resources for an exam summary conversation. */
  sourceIds?: string[];
  /** A generated summary to use as the only source for follow-up answers. */
  context?: string;
  suggestions: string[];
  empty: string;
  /** A big headline over the empty chat. */
  title?: string;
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
    if (context) {
      setMessages([]);
      return;
    }
    listMessages(noteId, sourceId).then(setMessages, (err) => setError(message(err)));
  }, [noteId, sourceId, context]);

  const send = async (q = draft) => {
    const question = q.trim();
    if (!question || thinking) return;
    Haptics.selectionAsync().catch(() => {});
    setDraft('');
    setError(null);
    const mine: Message = { id: `local-${Date.now()}`, role: 'learner', text: question, sources: [], createdAt: new Date().toISOString() };
    setMessages((m) => [...(m ?? []), mine]);
    setThinking(true);
    try {
      const res = await api.study.Ask({ question, note_id: noteId ?? '', source_id: sourceId ?? '', source_ids: sourceIds ?? [], context: context ?? '' });
      setMessages((m) => [
        ...(m ?? []),
        { id: `local-${Date.now()}-a`, role: 'qono', text: res.answer, sources: res.sources, createdAt: new Date().toISOString() },
      ]);
    } catch (err) {
      console.warn('[ask] answer request failed', { noteId, sourceId, sourceIds, error: err });
      setError(message(err));
    } finally {
      setThinking(false);
    }
  };

  const canSend = !!draft.trim() && !thinking;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        // An empty chat sits in the middle of the space; a conversation starts at the top.
        contentContainerStyle={[styles.list, messages?.length === 0 && styles.listEmpty]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!messages && !error && <ActivityIndicator color={t.text} />}
        {messages?.length === 0 && (
          <View style={styles.empty}>
            {art ? <Illustration name={art} width={240} /> : <Orb size={72} />}
            {title && <Text style={[styles.emptyTitle, { color: t.text }]}>{title}</Text>}
            <Muted style={{ textAlign: 'center', maxWidth: 320 }}>{empty}</Muted>
            <View style={styles.suggestions}>
              {suggestions.map((s, i) => {
                const look = looks[i % looks.length]!;
                const color = t[look.color];
                return (
                  <Pressable
                    key={s}
                    onPress={() => send(s)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.suggestion, lift(t), { backgroundColor: t.surface, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
                  >
                    <View style={[styles.suggestionIcon, { backgroundColor: tint(color, 0.16) }]}>
                      <Feather name={look.icon} size={17} color={color} />
                    </View>
                    <Text style={[styles.suggestionText, { color: t.text }]}>{s}</Text>
                    <Feather name="arrow-up-right" size={17} color={t.faint} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
        {messages?.map((m) =>
          m.role === 'learner' ? (
            <View key={m.id} style={[styles.mine, { backgroundColor: t.coral }]}>
              <Text style={[styles.mineText, { color: t.onHero }]}>{m.text}</Text>
            </View>
          ) : (
            <View key={m.id} style={styles.theirs}>
              <View style={styles.who}>
                <Orb size={26} />
                <Text style={[styles.whoText, { color: t.muted }]}>Qono</Text>
              </View>
              <View style={[styles.answer, lift(t), { backgroundColor: t.surface }]}>
                <Markdown
                  text={m.text}
                  onCite={(n) => {
                    const src = m.sources[n - 1] ?? m.sources[0];
                    if (src) openSource(src, sourceId);
                  }}
                />
              </View>
              {/* In a note's chat the note itself goes without saying: only
                  the subject's documents it drew on are listed. */}
              {cited(m, noteId).length > 0 && (
                <View style={styles.sources}>
                  {cited(m, noteId).map((s, i) => (
                    <Pressable
                      key={s.id}
                      onPress={() => openSource(s, sourceId)}
                      accessibilityRole="link"
                      accessibilityLabel={`${s.kind === 'source' ? 'Document' : 'Source'} ${i + 1}: ${s.title}`}
                      style={({ pressed }) => [styles.source, { backgroundColor: t.surface, borderColor: t.line, opacity: pressed ? 0.7 : 1 }]}
                    >
                      <View style={[styles.sourceNum, { backgroundColor: tint(s.kind === 'source' ? t.sun : t.coral, 0.16) }]}>
                        {s.kind === 'source' ? (
                          <Feather name="file-text" size={12} color={t.sun} />
                        ) : (
                          <Text style={[styles.sourceNumText, { color: t.coral }]}>{i + 1}</Text>
                        )}
                      </View>
                      <Text style={[styles.sourceText, { color: t.text }]} numberOfLines={1}>
                        {s.title || 'Untitled'}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ),
        )}
        {thinking && (
          <View style={styles.theirs}>
            <View style={styles.who}>
              <Orb size={26} />
              <Text style={[styles.whoText, { color: t.muted }]}>Qono is thinking</Text>
            </View>
            <View style={[styles.answer, styles.typing, lift(t), { backgroundColor: t.surface }]}>
              <Dot delay={0} />
              <Dot delay={160} />
              <Dot delay={320} />
            </View>
          </View>
        )}
        {error && (
          <View style={[styles.error, { backgroundColor: t.dangerSoft }]}>
            <Feather name="alert-circle" size={16} color={t.danger} />
            <Text style={[styles.errorText, { color: t.danger }]}>{error}</Text>
          </View>
        )}
      </ScrollView>

      <View style={[styles.composer, lift(t, 2), { backgroundColor: t.surface, borderColor: t.line }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={context ? 'Ask about this summary' : noteId ? 'Ask about this note' : 'Ask about your notes'}
          placeholderTextColor={t.faint}
          multiline
          submitBehavior="submit"
          onSubmitEditing={() => send()}
          style={[styles.input, { color: t.text }]}
          accessibilityLabel="Your question"
        />
        <Pressable
          onPress={() => send()}
          disabled={!canSend}
          accessibilityRole="button"
          accessibilityLabel="Ask"
          hitSlop={6}
          style={({ pressed }) => [styles.send, { opacity: canSend ? 1 : 0.35, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
        >
          <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Feather name="arrow-up" size={20} color={t.onHero} />
        </Pressable>
      </View>
    </View>
  );
}

// Each suggestion gets a colour and an icon, in turn.
const looks: { icon: IconName; color: 'sun' | 'sky' | 'leaf' | 'coral' }[] = [
  { icon: 'compass', color: 'sun' },
  { icon: 'zap', color: 'sky' },
  { icon: 'target', color: 'leaf' },
  { icon: 'star', color: 'coral' },
];

/** Qono's badge: the two o’s, in their own colours, on black in both modes. */
function Orb({ size }: { size: number }) {
  const t = useTheme();
  return (
    <View style={[styles.orb, { width: size, height: size, borderRadius: size / 2, backgroundColor: t.sheet }]}>
      <QonoMark size={size * 0.26} gap={2} />
    </View>
  );
}

/** One of three dots that bob in turn while Qono thinks. */
function Dot({ delay }: { delay: number }) {
  const t = useTheme();
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(delay, withRepeat(withSequence(withTiming(-5, { duration: 280 }), withTiming(0, { duration: 280 })), -1));
  }, [delay, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }], opacity: 0.5 + (-y.value / 5) * 0.5 }));
  return <Animated.View style={[styles.dot, { backgroundColor: t.coral }, style]} />;
}

/** What an answer cites, less the note a note's chat is about. */
function cited(m: Message, noteId: string | null): MessageSource[] {
  return noteId ? m.sources.filter((s) => s.id !== noteId) : m.sources;
}

/**
 * Opens a cited note or resource. In the chat about a resource, citing that
 * same resource does nothing: the learner is reading it already.
 */
function openSource(s: MessageSource, chatSource: string | null) {
  if (s.kind === 'source') {
    // The chat about a resource floats over it already.
    if (s.id !== chatSource) router.push({ pathname: '/book/[id]', params: { id: s.id } });
    return;
  }
  router.push({ pathname: '/note/[id]', params: { id: s.id } });
}

const styles = StyleSheet.create({
  list: { gap: 18, paddingVertical: 16 },
  listEmpty: { flexGrow: 1, justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 12, paddingTop: 12 },
  emptyTitle: { fontFamily: font.display, fontSize: 28, lineHeight: 34, textAlign: 'center', marginTop: 4 },
  suggestions: { alignSelf: 'stretch', gap: 10, marginTop: 12 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 12 },
  suggestionIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  suggestionText: { flex: 1, fontFamily: font.uiMedium, fontSize: 15, lineHeight: 20 },
  mine: { alignSelf: 'flex-end', maxWidth: '82%', borderRadius: 22, borderBottomRightRadius: 6, paddingHorizontal: 16, paddingVertical: 11 },
  mineText: { fontFamily: font.uiMedium, fontSize: 16, lineHeight: 23 },
  theirs: { alignSelf: 'stretch', gap: 8 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  whoText: { fontFamily: font.uiBold, fontSize: 13 },
  answer: { borderRadius: 22, borderTopLeftRadius: 6, paddingHorizontal: 16, paddingVertical: 14 },
  typing: { flexDirection: 'row', gap: 6, alignSelf: 'flex-start', paddingVertical: 18 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  orb: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  source: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, borderWidth: 1, paddingLeft: 5, paddingRight: 12, height: 32, maxWidth: 240 },
  sourceNum: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  sourceNumText: { fontFamily: font.uiBold, fontSize: 12 },
  sourceText: { flexShrink: 1, fontFamily: font.uiMedium, fontSize: 13 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  errorText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderRadius: 26, borderWidth: 1, padding: 6, paddingLeft: 18, marginBottom: 4 },
  input: { flex: 1, minHeight: 40, maxHeight: 140, paddingTop: 10, paddingBottom: 10, fontFamily: font.ui, fontSize: 16 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
