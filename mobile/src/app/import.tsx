import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Feather } from '@expo/vector-icons';

import { api } from '../api';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { createSubject, listSubjects, nextColor } from '../lib/subjects';
import { useLoad } from '../lib/useLoad';
import { Chip, IconName, PillButton } from '../ui/Buttons';
import { Screen, TopBar } from '../ui/Screen';
import { Label, Muted, Title } from '../ui/Text';
import { font, lift, tint, useTheme } from '../ui/theme';
import { LinearGradient } from 'expo-linear-gradient';

const PDF = 'application/pdf';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const MAX_BYTES = 25 * 1024 * 1024;

// What happens after Add, in order.
const STAGES = ['Uploading', 'Reading it'] as const;

type Picked = { uri: string; name: string; type: string; size: number | null };

/**
 * Adds a PDF or PowerPoint slides to a subject as a textbook: kept to read,
 * shown on the subject's shelf with its cover, and read by the AI when the
 * learner asks questions or makes study guides in that subject. The file is
 * uploaded with the Interlude SDK; the backend reads its text and cover.
 */
export default function ImportScreen() {
  const t = useTheme();
  const params = useLocalSearchParams<{ subject?: string }>();
  const subjects = useLoad(listSubjects, [], { once: true });
  const [subject, setSubject] = useState<string | null>(params.subject ?? null);
  const [file, setFile] = useState<Picked | null>(null);
  const [stage, setStage] = useState<(typeof STAGES)[number] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A subject typed here, for learners who have none yet or want a new one.
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);

  // Only one picker at a time: a second tap while it opens makes iOS refuse.
  const picking = useRef(false);

  const pick = async () => {
    if (picking.current || stage) return;
    picking.current = true;
    setError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: [PDF, PPTX], copyToCacheDirectory: true, multiple: false });
      const a = res.canceled ? null : res.assets[0];
      if (!a) return;
      const type = a.mimeType ?? (a.name.toLowerCase().endsWith('.pptx') ? PPTX : PDF);
      if (type !== PDF && type !== PPTX) return setError('Choose a PDF or a PowerPoint (.pptx) file.');
      if (a.size && a.size > MAX_BYTES) return setError('That file is over 25 MB. Split it, or export fewer pages.');
      setFile({ uri: a.uri, name: a.name, type, size: a.size ?? null });
    } catch (err) {
      console.warn('[import] choosing a file failed', err);
      // expo-document-picker on iOS stays "in progress" if its sheet never
      // appeared, until the app is restarted.
      setError(
        String(err).includes('picking in progress')
          ? 'The file picker got stuck. Close Qono completely, open it again, and try once more.'
          : message(err),
      );
    } finally {
      picking.current = false;
    }
  };

  const addSubject = async () => {
    const name = newName.trim();
    if (!name || adding) return;
    setAdding(true);
    setError(null);
    try {
      const all = subjects.data ?? [];
      const s = await createSubject(name, nextColor(all), all.length);
      subjects.refresh();
      setSubject(s.id);
      setNaming(false);
      setNewName('');
    } catch (err) {
      setError(message(err));
    } finally {
      setAdding(false);
    }
  };

  const go = async () => {
    if (!file) return;
    if (!subject) return setError('Choose the subject this document belongs to.');
    setError(null);
    try {
      setStage(STAGES[0]);
      const blob = await (await fetch(file.uri)).blob();
      const typed = blob.type === file.type ? blob : new Blob([blob], { type: file.type });
      const upload = await interlude.storage.upload(typed, { fileName: file.name });
      setStage(STAGES[1]);
      const book = await api.study.ImportDocument({ file_id: upload.id, subject_id: subject });
      router.replace({ pathname: '/book/[id]', params: { id: book.id } });
    } catch (err) {
      console.warn('[import] importing failed', err);
      setStage(null);
      setError(message(err));
    }
  };

  const isPdf = file?.type === PDF;
  const kindColor = isPdf ? t.coral : t.sun;

  return (
    <Screen>
      <TopBar />
      <View style={{ gap: 6 }}>
        <Title>Add a textbook</Title>
        <Muted>Put slides, handouts or readings on a subject’s shelf, to read in Qono with your notes beside them. Qono reads them too, when you ask questions and make study guides there.</Muted>
      </View>

      {file ? (
        <View style={[styles.fileCard, lift(t, 2), { backgroundColor: t.surface }]}>
          <View style={styles.fileRow}>
            <View style={[styles.fileIcon, { backgroundColor: tint(kindColor, 0.16) }]}>
              <Feather name={isPdf ? 'file-text' : 'monitor'} size={24} color={kindColor} />
              <View style={[styles.fileTag, { backgroundColor: kindColor }]}>
                <Text style={[styles.fileTagText, { color: t.onHero }]}>{isPdf ? 'PDF' : 'PPTX'}</Text>
              </View>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.fileName, { color: t.text }]} numberOfLines={2}>
                {file.name}
              </Text>
              <Text style={[styles.fileMeta, { color: t.muted }]}>
                {isPdf ? 'PDF' : 'PowerPoint'}
                {file.size ? ` · ${size(file.size)}` : ''}
              </Text>
            </View>
            {!stage && (
              <Pressable onPress={() => setFile(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove file">
                <Feather name="x" size={20} color={t.muted} />
              </Pressable>
            )}
          </View>

          {stage ? (
            <View style={styles.steps}>
              {STAGES.map((st, i) => {
                const at = STAGES.indexOf(stage);
                const done = i < at;
                const now = i === at;
                return (
                  <View key={st} style={styles.step}>
                    <View style={[styles.stepBar, { backgroundColor: done || now ? t.coral : t.surfaceStrong, opacity: now ? 0.6 : 1 }]} />
                    <Text style={[styles.stepText, { color: done || now ? t.text : t.faint }]}>{st}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Pressable onPress={pick} accessibilityRole="button" style={({ pressed }) => [styles.change, { backgroundColor: t.surfaceStrong, opacity: pressed ? 0.7 : 1 }]}>
              <Feather name="refresh-cw" size={14} color={t.text} />
              <Text style={[styles.changeText, { color: t.text }]}>Choose another</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <Pressable
          onPress={pick}
          accessibilityRole="button"
          accessibilityLabel="Choose a PDF or PowerPoint file"
          style={({ pressed }) => [styles.drop, { borderColor: t.faint, backgroundColor: pressed ? t.surfaceStrong : t.surface }]}
        >
          <View style={styles.dropIcon}>
            <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <Feather name="upload" size={26} color={t.onHero} />
          </View>
          <Text style={[styles.dropTitle, { color: t.text }]}>Tap to choose a file</Text>
          <Text style={[styles.dropSub, { color: t.muted }]}>PDF or PowerPoint · up to 25 MB</Text>
        </Pressable>
      )}

      {!file && (
        <View style={styles.kinds}>
          <Kind icon="file-text" color={t.coral} title="PDF" text="Handouts, papers, slides saved as PDF" />
          <Kind icon="monitor" color={t.sun} title="PowerPoint" text="Slides with their speaker notes" />
        </View>
      )}

      <View style={{ gap: 10 }}>
        <Label>Subject</Label>
        {subjects.data && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsOuter} contentContainerStyle={styles.chips}>
            {subjects.data.map((s) => (
              <Chip key={s.id} label={s.name} dot={s.color} on={subject === s.id} onPress={() => setSubject(s.id)} />
            ))}
            <Chip label="New subject" icon="plus" on={naming} onPress={() => setNaming((n) => !n)} />
          </ScrollView>
        )}
        {naming && (
          <View style={[styles.newSubject, { backgroundColor: t.surface, borderColor: t.line }]}>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              onSubmitEditing={addSubject}
              placeholder="Biology, History 101…"
              placeholderTextColor={t.faint}
              autoFocus
              maxLength={40}
              returnKeyType="done"
              style={[styles.newSubjectInput, { color: t.text }]}
              accessibilityLabel="New subject’s name"
            />
            <PillButton label="Add" kind="secondary" busy={adding} disabled={!newName.trim()} onPress={addSubject} />
          </View>
        )}
        {file && !stage && <PillButton label="Add to shelf" icon="arrow-right" disabled={!subject} onPress={go} />}
      </View>

      <View style={{ gap: 10 }}>
        <Label>Then it’s there for</Label>
        <View style={styles.outcomes}>
          <Outcome icon="book-open" color={t.coral} label="Reading, with your notes" />
          <Outcome icon="message-circle" color={t.sky} label="Answers in chat" />
          <Outcome icon="file-text" color={t.navy} label="Study guides" />
        </View>
      </View>

      <View style={[styles.tip, { backgroundColor: tint(t.sky, 0.12) }]}>
        <Feather name="camera" size={16} color={t.sky} />
        <Text style={[styles.tipText, { color: t.text }]}>Scanned pages? Photograph them from Study instead, so Qono can read them.</Text>
      </View>

      {error && (
        <View style={[styles.tip, { backgroundColor: t.dangerSoft }]}>
          <Feather name="alert-circle" size={16} color={t.danger} />
          <Text style={[styles.tipText, { color: t.danger }]}>{error}</Text>
        </View>
      )}
    </Screen>
  );
}

function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Kind({ icon, color, title, text }: { icon: IconName; color: string; title: string; text: string }) {
  const t = useTheme();
  return (
    <View style={[styles.kind, lift(t), { backgroundColor: t.surface }]}>
      <View style={[styles.kindIcon, { backgroundColor: tint(color, 0.16) }]}>
        <Feather name={icon} size={18} color={color} />
      </View>
      <Text style={[styles.kindTitle, { color: t.text }]}>{title}</Text>
      <Text style={[styles.kindText, { color: t.muted }]}>{text}</Text>
    </View>
  );
}

function Outcome({ icon, color, label }: { icon: IconName; color: string; label: string }) {
  const t = useTheme();
  return (
    <View style={[styles.outcome, { backgroundColor: tint(color, 0.12) }]}>
      <Feather name={icon} size={14} color={color} />
      <Text style={[styles.outcomeText, { color: t.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  drop: { alignItems: 'center', gap: 6, borderRadius: 24, borderWidth: 1.5, borderStyle: 'dashed', paddingVertical: 32, paddingHorizontal: 20 },
  dropIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 8 },
  dropTitle: { fontFamily: font.display, fontSize: 19 },
  dropSub: { fontFamily: font.uiMedium, fontSize: 13 },
  kinds: { flexDirection: 'row', gap: 10 },
  kind: { flex: 1, borderRadius: 20, padding: 14, gap: 6 },
  kindIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  kindTitle: { fontFamily: font.uiBold, fontSize: 15 },
  kindText: { fontFamily: font.ui, fontSize: 13, lineHeight: 18 },
  outcomes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingHorizontal: 12, height: 32 },
  outcomeText: { fontFamily: font.uiBold, fontSize: 13 },
  chipsOuter: { marginHorizontal: -24 },
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 24 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 },
  tipText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14, lineHeight: 19 },
  fileCard: { borderRadius: 24, padding: 16, gap: 14 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  fileIcon: { width: 56, height: 64, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  fileTag: { position: 'absolute', bottom: -6, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  fileTagText: { fontFamily: font.uiBold, fontSize: 9, letterSpacing: 0.5 },
  fileName: { fontFamily: font.uiBold, fontSize: 16 },
  fileMeta: { fontFamily: font.ui, fontSize: 13 },
  change: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 14, height: 38 },
  changeText: { fontFamily: font.uiBold, fontSize: 13 },
  newSubject: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, borderWidth: 1, paddingLeft: 16, paddingRight: 6, paddingVertical: 6 },
  newSubjectInput: { flex: 1, fontFamily: font.uiMedium, fontSize: 16, paddingVertical: 8 },
  steps: { flexDirection: 'row', gap: 8 },
  step: { flex: 1, gap: 6 },
  stepBar: { height: 5, borderRadius: 3 },
  stepText: { fontFamily: font.uiBold, fontSize: 12 },
});
