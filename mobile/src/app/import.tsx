import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Feather } from '@expo/vector-icons';

import { api } from '../api';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { listSubjects } from '../lib/subjects';
import { useLoad } from '../lib/useLoad';
import { Chip, PillButton } from '../ui/Buttons';
import { Card } from '../ui/Desk';
import { Screen, TopBar } from '../ui/Screen';
import { Body, Label, Muted, Title } from '../ui/Text';
import { font, tint, useTheme } from '../ui/theme';

const PDF = 'application/pdf';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const MAX_BYTES = 25 * 1024 * 1024;

type Picked = { uri: string; name: string; type: string; size: number | null };

/**
 * Imports a PDF or PowerPoint slides as a typed note. The file is uploaded
 * with the Interlude SDK; the backend reads its text into a note and then
 * deletes the upload.
 */
export default function ImportScreen() {
  const t = useTheme();
  const params = useLocalSearchParams<{ subject?: string }>();
  const subjects = useLoad(listSubjects, [], { once: true });
  const [subject, setSubject] = useState<string | null>(params.subject ?? null);
  const [file, setFile] = useState<Picked | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async () => {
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
      setError(message(err));
    }
  };

  const go = async () => {
    if (!file) return;
    setError(null);
    try {
      setStage('Uploading');
      const blob = await (await fetch(file.uri)).blob();
      const typed = blob.type === file.type ? blob : new Blob([blob], { type: file.type });
      const upload = await interlude.storage.upload(typed, { fileName: file.name });
      setStage('Reading it');
      const note = await api.study.ImportDocument({ file_id: upload.id, subject_id: subject ?? '' });
      router.replace({ pathname: '/note/[id]', params: { id: note.id } });
    } catch (err) {
      setStage(null);
      setError(message(err));
    }
  };

  return (
    <Screen
      footer={
        file ? (
          <PillButton label={stage ?? 'Make it a note'} icon="arrow-right" busy={!!stage} onPress={go} />
        ) : (
          <PillButton label="Choose a file" icon="folder" onPress={pick} />
        )
      }
    >
      <TopBar />
      <Title>Import a document</Title>
      <Body style={{ color: t.muted }}>
        Turn lecture slides, handouts or a reading into a note. Then make flashcards, a quiz or a study guide from it.
      </Body>

      {file ? (
        <Card color={t.sun}>
          <View style={styles.fileRow}>
            <View style={[styles.fileIcon, { backgroundColor: tint(t.sun, 0.25) }]}>
              <Feather name={file.type === PDF ? 'file-text' : 'monitor'} size={22} color={t.text} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fileName, { color: t.text }]} numberOfLines={2}>
                {file.name}
              </Text>
              <Muted style={{ fontSize: 13 }}>
                {file.type === PDF ? 'PDF' : 'PowerPoint'}
                {file.size ? ` · ${(file.size / 1024 / 1024).toFixed(1)} MB` : ''}
              </Muted>
            </View>
          </View>
          {!stage && <PillButton kind="ghost" label="Choose another" onPress={pick} />}
        </Card>
      ) : (
        <Card>
          <View style={styles.kinds}>
            <Kind icon="file-text" title="PDF" text="Handouts, papers, slides saved as PDF" />
            <Kind icon="monitor" title="PowerPoint" text="Slides (.pptx), with speaker notes" />
          </View>
          <Muted style={{ fontSize: 13 }}>
            Qono reads the text in the file. For scanned pages, photograph them from Study instead.
          </Muted>
        </Card>
      )}

      {subjects.data && subjects.data.length > 0 && (
        <View style={{ gap: 10 }}>
          <Label>File under</Label>
          <View style={styles.chips}>
            <Chip label="No subject" on={!subject} onPress={() => setSubject(null)} />
            {subjects.data.map((s) => (
              <Chip key={s.id} label={s.name} dot={s.color} on={subject === s.id} onPress={() => setSubject(s.id)} />
            ))}
          </View>
        </View>
      )}

      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
    </Screen>
  );
}

function Kind({ icon, title, text }: { icon: 'file-text' | 'monitor'; title: string; text: string }) {
  const t = useTheme();
  return (
    <View style={styles.kind}>
      <Feather name={icon} size={20} color={t.text} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.kindTitle, { color: t.text }]}>{title}</Text>
        <Muted style={{ fontSize: 13 }}>{text}</Muted>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  fileIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  fileName: { fontFamily: font.uiMedium, fontSize: 16 },
  kinds: { gap: 14 },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  kindTitle: { fontFamily: font.uiMedium, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
