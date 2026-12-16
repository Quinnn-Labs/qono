import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';

import { hitCount, loadLibrary, search, Snippet } from '../lib/search';
import { useLoad } from '../lib/useLoad';
import { IconName } from '../ui/Buttons';
import { Section } from '../ui/Desk';
import { Muted } from '../ui/Text';
import { font, lift, useTheme } from '../ui/theme';

/** Search every note, transcript, deck and card at once. */
export default function SearchScreen() {
  const t = useTheme();
  const { data: lib, error } = useLoad(loadLibrary, [], { once: true });
  const [query, setQuery] = useState('');
  const hits = useMemo(() => (lib ? search(lib, query) : null), [lib, query]);
  const typed = query.trim().length > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right']}>
      <View style={styles.bar}>
        <View style={[styles.field, lift(t), { backgroundColor: t.surface }]}>
          <Feather name="search" size={18} color={t.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            autoFocus
            placeholder="Search notes, decks and cards"
            placeholderTextColor={t.faint}
            style={[styles.input, { color: t.text }]}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search"
          />
          {typed && (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear">
              <Feather name="x-circle" size={18} color={t.faint} />
            </Pressable>
          )}
        </View>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.cancel, { color: t.text }]}>Cancel</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
        {!lib && !error && <ActivityIndicator color={t.text} />}
        {lib && !typed && (
          <Muted style={styles.hint}>
            Search your typed notes, handwriting Qono has read, lecture transcripts, decks and flashcards.
          </Muted>
        )}
        {hits && typed && hitCount(hits) === 0 && <Muted style={styles.hint}>Nothing matches “{query.trim()}”.</Muted>}

        {hits && hits.subjects.length > 0 && (
          <>
            <Section title="Subjects" />
            {hits.subjects.map((s) => (
              <Hit
                key={s.id}
                icon="book"
                color={s.color}
                title={s.name}
                onPress={() => router.push({ pathname: '/subject/[id]', params: { id: s.id } })}
              />
            ))}
          </>
        )}

        {hits && hits.notes.length > 0 && (
          <>
            <Section title="Notes" />
            {hits.notes.map(({ note, snippet }) => (
              <Hit
                key={note.id}
                icon={note.kind === 'lecture' ? 'mic' : note.kind === 'handwritten' ? 'pen-tool' : 'type'}
                color={lib?.subjects.find((s) => s.id === note.subjectId)?.color ?? t.muted}
                title={note.title || 'Untitled'}
                snippet={snippet}
                onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
              />
            ))}
          </>
        )}

        {hits && hits.cards.length > 0 && (
          <>
            <Section title="Cards" />
            {hits.cards.map(({ card, deck }) => (
              <Hit
                key={card.id}
                icon="square"
                color={t.sky}
                title={card.front}
                detail={card.back}
                caption={deck?.title}
                onPress={() => router.push({ pathname: '/deck/[id]', params: { id: card.deckId } })}
              />
            ))}
          </>
        )}

        {hits && hits.decks.length > 0 && (
          <>
            <Section title="Decks" />
            {hits.decks.map((d) => (
              <Hit
                key={d.id}
                icon="layers"
                color={t.leaf}
                title={d.title}
                caption={`${d.cardCount} cards`}
                onPress={() => router.push({ pathname: '/deck/[id]', params: { id: d.id } })}
              />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Hit({
  icon,
  color,
  title,
  snippet,
  detail,
  caption,
  onPress,
}: {
  icon: IconName;
  color: string;
  title: string;
  snippet?: Snippet | null;
  detail?: string;
  caption?: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [styles.hit, { backgroundColor: t.surface, opacity: pressed ? 0.8 : 1 }]}
    >
      <Feather name={icon} size={18} color={color} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.hitTitle, { color: t.text }]} numberOfLines={2}>
          {title}
        </Text>
        {snippet && (
          <Text style={[styles.hitBody, { color: t.muted }]} numberOfLines={2}>
            {snippet.before}
            <Text style={{ backgroundColor: t.highlight, color: t.text }}>{snippet.match}</Text>
            {snippet.after}
          </Text>
        )}
        {detail && (
          <Text style={[styles.hitBody, { color: t.muted }]} numberOfLines={2}>
            {detail}
          </Text>
        )}
        {caption && <Text style={[styles.caption, { color: t.faint }]}>{caption}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: 16, paddingHorizontal: 14 },
  input: { flex: 1, fontFamily: font.ui, fontSize: 16, height: 48 },
  cancel: { fontFamily: font.uiMedium, fontSize: 16 },
  content: { paddingHorizontal: 20, paddingBottom: 60, gap: 10, width: '100%', maxWidth: 720, alignSelf: 'center' },
  hint: { textAlign: 'center', marginTop: 30, paddingHorizontal: 20 },
  hit: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16 },
  hitTitle: { fontFamily: font.uiMedium, fontSize: 16, lineHeight: 21 },
  hitBody: { fontFamily: font.ui, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: font.ui, fontSize: 12 },
});
