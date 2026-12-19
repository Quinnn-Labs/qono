import { useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import { message } from '../../lib/errors';
import { localPdf } from '../../lib/pdfFiles';
import { getSource, listPassages, Passage, Source, sourceSize } from '../../lib/sources';
import { getSubject } from '../../lib/subjects';
import { useLoad } from '../../lib/useLoad';
import { AskWindow } from '../../notes/AskWindow';
import { NotesWindow } from '../../notes/NotesWindow';
import { IconButton } from '../../ui/Buttons';
import { QonoMark } from '../../ui/Logo';
import { blocks, withSymbols } from '../../ui/math';
import { MathBlock } from '../../ui/MathBlock';
import { MathPages } from '../../notes/MathPages';
import { Screen, TopBar } from '../../ui/Screen';
import { Muted } from '../../ui/Text';
import { font, lift, tint, useTheme } from '../../ui/theme';

// react-native-pdf is native code, missing on the web build and in Expo Go:
// there, every book opens in its text view.
const Pdf: typeof import('react-native-pdf').default | null =
  Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient
    ? null
    : // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('react-native-pdf').default;

type View_ = 'pages' | 'text';

async function load(id: string) {
  const source = await getSource(id);
  const [subject, url] = await Promise.all([getSubject(source.subjectId), localPdf(source)]);
  return { source, subject, url };
}

/**
 * Reads a textbook: a PDF's real pages, or its text, which is what the AI
 * reads too. Slides open as text, slide by slide, since phones can't show a
 * .pptx. A floating window keeps the learner's notes in the subject at hand.
 */
export default function BookScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id, page } = useLocalSearchParams<{ id: string; page?: string }>();
  const { data, error } = useLoad(() => load(id), [id], { once: true });
  const [view, setView] = useState<View_ | null>(null);
  // One window at a time floats over the resource: notes, or Ask.
  const [panel, setPanel] = useState<'notes' | 'ask' | null>(null);
  const passages = useLoad(() => listPassages(id), [id], { once: true });

  if (!data) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}
      </Screen>
    );
  }
  const { source, subject, url } = data;
  // A PDF that printed its formulas as LaTeX source would show them as code;
  // its pages are drawn by MathPages instead, which typesets them in place.
  const codeMaths = !!passages.data?.some((p) => blocks(p.text.split('\n')).some((b) => b.kind === 'math'));
  // Pages need a viewer: the native one, or MathPages for a maths PDF.
  const canShowPages = !!url && (!!Pdf || codeMaths);
  const shown: View_ = canShowPages ? (view ?? 'pages') : 'text';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View
        style={[
          styles.bar,
          {
            paddingTop: insets.top + 6,
            backgroundColor: t.bg,
            borderBottomColor: t.line,
          },
        ]}
      >
        <IconButton icon="chevron-left" label="Back" onPress={() => router.back()} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: t.text }]} numberOfLines={1}>
            {source.title}
          </Text>
          <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
            {subject.name} · {sourceSize(source)}
          </Text>
        </View>
        {canShowPages && (
          <View style={[styles.toggle, { backgroundColor: t.surfaceStrong }]}>
            <Seg label="Pages" on={shown === 'pages'} onPress={() => setView('pages')} />
            <Seg label="Text" on={shown === 'text'} onPress={() => setView('text')} />
          </View>
        )}
      </View>

      {shown === 'pages' && url && !passages.data && !passages.error ? (
        // Which viewer depends on the text, so wait for it rather than flash one.
        <View style={styles.centered}>
          <ActivityIndicator color={t.text} />
        </View>
      ) : shown === 'pages' && url && codeMaths ? (
        <MathPages url={url} page={page ? Number(page) : undefined} />
      ) : shown === 'pages' && url && Pdf ? (
        <Pages id={source.id} url={url} />
      ) : (
        <TextView source={source} />
      )}

      {panel === 'notes' ? (
        <NotesWindow subjectId={source.subjectId} color={subject.color} onClose={() => setPanel(null)} />
      ) : panel === 'ask' ? (
        <AskWindow sourceId={source.id} kind={source.kind} onClose={() => setPanel(null)} />
      ) : (
        <View style={[styles.fabs, { bottom: insets.bottom + 20 }]}>
          <Pressable
            onPress={() => setPanel('ask')}
            accessibilityRole="button"
            accessibilityLabel="Ask Qono about this resource"
            style={({ pressed }) => [styles.fab, lift(t, 2), { backgroundColor: t.text, transform: [{ scale: pressed ? 0.95 : 1 }] }]}
          >
            <QonoMark size={13} gap={2} />
            <Text style={[styles.fabText, { color: t.bg }]}>Ask</Text>
          </Pressable>
          <Pressable
            onPress={() => setPanel('notes')}
            accessibilityRole="button"
            accessibilityLabel="Open your notes beside this resource"
            style={({ pressed }) => [styles.fab, lift(t, 2), { backgroundColor: subject.color, transform: [{ scale: pressed ? 0.95 : 1 }] }]}
          >
            <Feather name="edit-3" size={20} color={t.onHero} />
            <Text style={[styles.fabText, { color: t.onHero }]}>Notes</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function Pages({ id, url }: { id: string; url: string }) {
  const t = useTheme();
  const [page, setPage] = useState<{ at: number; of: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (!Pdf) return null;
  if (failed) {
    return (
      <View style={styles.centered}>
        <Muted style={{ color: t.danger, textAlign: 'center' }}>{failed}</Muted>
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <Pdf
        // The link expires; the cache is keyed by the book, so it opens
        // offline once read.
        source={{ uri: url, cache: true, cacheFileName: `book-${id}` }}
        style={{ flex: 1, backgroundColor: t.surfaceStrong }}
        onLoadComplete={(of) => setPage({ at: 1, of })}
        onPageChanged={(at, of) => setPage({ at, of })}
        onError={(err) => setFailed(`Couldn’t open the pages: ${message(err)}. The text view still works.`)}
        renderActivityIndicator={() => <ActivityIndicator color={t.text} />}
        trustAllCerts={false}
        enableAnnotationRendering
      />
      {page && (
        <View style={[styles.pageBadge, { backgroundColor: tint(t.text, 0.75) }]} pointerEvents="none">
          <Text style={[styles.pageBadgeText, { color: t.bg }]}>
            {page.at} / {page.of}
          </Text>
        </View>
      )}
    </View>
  );
}

function TextView({ source }: { source: Source }) {
  const t = useTheme();
  const { data, error } = useLoad(() => listPassages(source.id), [source.id], {
    once: true,
  });
  if (!data) {
    return <View style={styles.centered}>{error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}</View>;
  }
  return (
    <FlatList
      data={data}
      keyExtractor={(p) => p.id}
      contentContainerStyle={styles.text}
      ListHeaderComponent={
        <Muted style={{ fontSize: 13, marginBottom: 8 }}>
          The words Qono read from {source.kind === 'slides' ? 'these slides' : 'this document'}: what it draws on when you ask questions.
        </Muted>
      }
      renderItem={({ item, index }) => <PassageBlock passage={item} showPlace={index === 0 || item.place !== data[index - 1]?.place} />}
    />
  );
}

function PassageBlock({ passage, showPlace }: { passage: Passage; showPlace: boolean }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {showPlace && !!passage.place && <Text style={[styles.place, { color: t.muted }]}>{passage.place.toUpperCase()}</Text>}
      {blocks(passage.text.split('\n')).map((b, i) =>
        b.kind === 'math' ? (
          <MathBlock key={i} tex={b.tex} />
        ) : b.text.startsWith('Speaker notes: ') ? (
          <Text key={i} style={[styles.speaker, { color: t.muted, borderLeftColor: t.line }]}>
            {withSymbols(b.text.slice('Speaker notes: '.length))}
          </Text>
        ) : (
          <Text key={i} style={[styles.para, { color: t.text }]}>
            {withSymbols(b.text)}
          </Text>
        ),
      )}
    </View>
  );
}

function Seg({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={[styles.seg, on && [{ backgroundColor: t.surface }, lift(t)]]}
    >
      <Text style={[styles.segText, { color: on ? t.text : t.muted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { fontFamily: font.display, fontSize: 18 },
  sub: { fontFamily: font.ui, fontSize: 12 },
  toggle: { flexDirection: 'row', borderRadius: 14, padding: 3 },
  seg: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 11,
    justifyContent: 'center',
  },
  segText: { fontFamily: font.uiBold, fontSize: 13 },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  text: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 140,
    gap: 22,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  place: { fontFamily: font.uiBold, fontSize: 11, letterSpacing: 1.4 },
  para: { fontFamily: font.ui, fontSize: 17, lineHeight: 27 },
  speaker: {
    fontFamily: font.ui,
    fontSize: 15,
    lineHeight: 23,
    fontStyle: 'italic',
    borderLeftWidth: 3,
    paddingLeft: 12,
  },
  pageBadge: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pageBadgeText: { fontFamily: font.uiBold, fontSize: 12 },
  fabs: { position: 'absolute', right: 20, flexDirection: 'row', gap: 10 },
  fab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 52,
    paddingHorizontal: 20,
    borderRadius: 26,
  },
  fabText: { fontFamily: font.uiBold, fontSize: 15 },
});
