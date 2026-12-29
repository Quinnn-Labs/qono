import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { api } from '../../api';
import { message } from '../../lib/errors';
import { listSources, Source } from '../../lib/sources';
import { getSavedSummary, removeSavedSummary, saveSummary } from '../../lib/summaries';
import { useLoad } from '../../lib/useLoad';
import { AskWindow } from '../../notes/AskWindow';
import { Chip, PillButton } from '../../ui/Buttons';
import { Illustration } from '../../ui/Illustration';
import { QonoMark } from '../../ui/Logo';
import { Markdown } from '../../ui/Markdown';
import { Screen, TopBar } from '../../ui/Screen';
import { Body, Muted, Title } from '../../ui/Text';
import { font, useTheme } from '../../ui/theme';

export default function SummarizeResourcesScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: resources, error } = useLoad(() => listSources(id).catch((err) => {
    console.warn('[summarize] could not load subject resources', { subjectId: id, error: err });
    throw err;
  }), [id]);
  const [selected, setSelected] = useState<string[]>([]);
  const [summary, setSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let current = true;
    getSavedSummary(id).then((saved) => {
      if (!current || !saved) return;
      setSummary(saved.text);
      setSelected(saved.sourceIds);
    }).catch((err) => console.warn('[summarize] could not restore saved summary', { subjectId: id, error: err }));
    return () => { current = false; };
  }, [id]);

  const toggle = (source: Source) => setSelected((ids) => ids.includes(source.id) ? ids.filter((x) => x !== source.id) : [...ids, source.id]);
  const make = async () => {
    if (!selected.length || busy) return;
    setBusy(true); setFailure(null);
    try {
      const text = (await api.study.SummarizeResources(id, { source_ids: selected })).guide;
      setSummary(text);
      try { await saveSummary(id, { text, sourceIds: selected, updatedAt: new Date().toISOString() }); }
      catch (err) { console.warn('[summarize] could not persist generated summary', { subjectId: id, error: err }); }
    }
    catch (err) {
      console.warn('[summarize] summary generation failed', { subjectId: id, sourceIds: selected, error: err });
      setFailure(message(err));
    }
    finally { setBusy(false); }
  };

  const clear = async () => {
    setAsking(false);
    setSummary('');
    try { await removeSavedSummary(id); }
    catch (err) { console.warn('[summarize] could not clear saved summary', { subjectId: id, error: err }); }
  };

  const allSelected = !!resources?.length && selected.length === resources.length;

  return <Screen overlay={summary ? (asking ? <AskWindow context={summary} onClose={() => setAsking(false)} /> : <Pressable onPress={() => setAsking(true)} accessibilityRole="button" accessibilityLabel="Ask Qono about this summary" style={({ pressed }) => [styles.askFab, { backgroundColor: t.button, bottom: insets.bottom + 18, opacity: pressed ? 0.85 : 1 }]}><QonoMark size={13} gap={2} /><Text style={[styles.askFabText, { color: t.onButton }]}>Ask</Text></Pressable>) : null}>
    <TopBar />
    <View style={{ gap: 8 }}>
      <Title>Summarize</Title>
      <Body>Pull the important points out of your lecture materials and make a clear, quick study summary.</Body>
    </View>
    {!summary && <View style={[styles.hero, { backgroundColor: t.heroFrom }]}>
      <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.heroCopy}>
        <Text style={[styles.heroEyebrow, { color: t.onHero }]}>A LITTLE CLARITY</Text>
        <Text style={[styles.heroTitle, { color: t.onHero }]}>Big ideas, made easier to remember.</Text>
        <View style={styles.heroTag}><MaterialCommunityIcons name="flask" size={16} color={t.onHero} /><Text style={[styles.heroTagText, { color: t.onHero }]}>Your materials, distilled</Text></View>
      </View>
      <Illustration name="reading" width={132} style={styles.heroArt} />
      <View pointerEvents="none" style={[styles.heroOrb, { backgroundColor: t.onHero }]} />
    </View>}
    {!resources ? (error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />) : resources.length === 0 ? (
      <View style={[styles.empty, { backgroundColor: t.surface, borderColor: t.line }]}>
        <View style={[styles.icon, { backgroundColor: t.successSoft }]}><Feather name="book-open" size={24} color={t.leaf} /></View>
        <Text style={[styles.name, { color: t.text }]}>Your shelf is empty</Text>
        <Muted style={{ textAlign: 'center' }}>Add lecture slides, a handout, or a reading to this subject first.</Muted>
      </View>
    ) : <>
      <View style={styles.sectionHead}>
        <Text style={[styles.sectionLabel, { color: t.muted }]}>CHOOSE MATERIAL</Text>
        <Chip label={allSelected ? 'Clear all' : 'Select all'} icon={allSelected ? 'x' : 'check'} on={false} onPress={() => setSelected(allSelected ? [] : resources.map((r) => r.id))} />
      </View>
      {selected.length > 0 && <View style={[styles.selectionNote, { backgroundColor: t.successSoft }]}><Feather name="check-circle" size={16} color={t.leaf} /><Text style={[styles.selectionText, { color: t.success }]}>{selected.length} {selected.length === 1 ? 'resource' : 'resources'} ready to summarize</Text></View>}
      <View style={styles.list}>
        {resources.map((source) => {
          const on = selected.includes(source.id);
          return <Pressable key={source.id} onPress={() => toggle(source)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={({ pressed }) => [styles.row, { backgroundColor: t.surface, borderColor: on ? t.leaf : t.surface, transform: [{ scale: pressed ? 0.99 : 1 }] }]}>
            <View style={[styles.check, { backgroundColor: on ? t.leaf : t.bg, borderColor: on ? t.leaf : t.line }]}>{on && <Feather name="check" size={16} color={t.onHero} />}</View>
            <View style={{ flex: 1, gap: 2 }}><Text style={[styles.name, { color: t.text }]} numberOfLines={2}>{source.title}</Text><Muted>{source.sections} {source.kind === 'slides' ? 'slides' : 'pages'}</Muted></View>
            <Feather name={source.kind === 'slides' ? 'monitor' : 'file-text'} size={20} color={on ? t.leaf : t.faint} />
          </Pressable>;
        })}
      </View>
      <View style={[styles.hint, { backgroundColor: t.surfaceStrong }]}><MaterialCommunityIcons name="lightbulb-on-outline" size={20} color={t.coral} /><Muted style={{ flex: 1 }}>Key ideas, useful terms, and the details worth remembering.</Muted></View>
      <PillButton label={busy ? 'Summarizing…' : selected.length ? `Summarize ${selected.length} selected` : 'Choose materials to summarize'} icon="align-left" busy={busy} disabled={!selected.length} onPress={make} />
    </>}
    {failure && <Text style={{ color: t.danger, fontFamily: font.uiMedium }}>{failure}</Text>}
    {summary ? <>
      <View style={[styles.summary, { backgroundColor: t.surface }]}>
        <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.summaryHero}>
          <View style={{ flex: 1, gap: 6 }}><Text style={[styles.heroEyebrow, { color: t.onHero }]}>YOUR QUICK READ</Text><Text style={[styles.summaryHeroTitle, { color: t.onHero }]}>The important bits.</Text><Text style={[styles.summaryHeroSub, { color: t.onHero }]}>{selected.length} {selected.length === 1 ? 'resource' : 'resources'} brought together</Text></View>
          <View style={styles.summaryHeroIcon}><Feather name="bookmark" size={25} color={t.onHero} /></View>
        </LinearGradient>
        <Markdown text={summary} />
        <View style={styles.summaryActions}>
          <PillButton kind="secondary" label="Summarize again" icon="refresh-cw" busy={busy} onPress={make} style={{ flex: 1 }} />
          <Pressable onPress={clear} accessibilityRole="button" accessibilityLabel="Clear saved summary" style={({ pressed }) => [styles.clearSummary, { borderColor: t.line, opacity: pressed ? 0.6 : 1 }]}><Feather name="trash-2" size={17} color={t.muted} /><Text style={[styles.clearSummaryText, { color: t.muted }]}>Clear</Text></Pressable>
        </View>
      </View>
    </> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: { fontFamily: font.uiBold, fontSize: 13, letterSpacing: 1.1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 22, borderWidth: 1.5 },
  check: { width: 28, height: 28, borderWidth: 1.5, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: font.uiMedium, fontSize: 17, lineHeight: 23 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 18 },
  empty: { alignItems: 'center', gap: 10, padding: 28, borderRadius: 24, borderWidth: 1.5 },
  icon: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  hero: { minHeight: 220, borderRadius: 28, padding: 22, overflow: 'hidden', flexDirection: 'row', alignItems: 'center' },
  heroCopy: { flex: 1, zIndex: 2, gap: 12, maxWidth: '65%' },
  heroEyebrow: { fontFamily: font.uiBold, fontSize: 12, letterSpacing: 1.3 },
  heroTitle: { fontFamily: font.display, fontSize: 25, lineHeight: 30 },
  heroTag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.20)' },
  heroTagText: { fontFamily: font.uiMedium, fontSize: 12 },
  heroArt: { position: 'absolute', right: 10, bottom: 12, zIndex: 1 },
  heroOrb: { position: 'absolute', width: 205, height: 205, borderRadius: 103, opacity: 0.12, right: -72, top: -92 },
  selectionNote: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
  selectionText: { fontFamily: font.uiMedium, fontSize: 13 },
  summary: { padding: 14, borderRadius: 28, gap: 20 },
  summaryActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  clearSummary: { minHeight: 56, borderRadius: 999, borderWidth: 1, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  clearSummaryText: { fontFamily: font.uiMedium, fontSize: 15 },
  summaryHero: { minHeight: 142, padding: 20, borderRadius: 22, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  summaryHeroTitle: { fontFamily: font.display, fontSize: 27, lineHeight: 32 },
  summaryHeroSub: { fontFamily: font.ui, fontSize: 14, opacity: 0.9 },
  summaryHeroIcon: { width: 58, height: 58, borderRadius: 29, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  askFab: { position: 'absolute', right: 20, minHeight: 54, paddingHorizontal: 20, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, elevation: 6 },
  askFabText: { fontFamily: font.uiBold, fontSize: 16 },
});
