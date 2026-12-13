import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '../api';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { Note, noteDate, updateNote } from '../lib/notes';
import { useLoad } from '../lib/useLoad';
import { PillButton, RoundButton } from '../ui/Buttons';
import { Muted } from '../ui/Text';
import { font, useTheme } from '../ui/theme';
import { NoteBar } from './NoteBar';

/** A lecture: its recording, and its transcript once Qono has heard it. */
export function LectureNote({ note }: { note: Note }) {
  const t = useTheme();
  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(note.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowance = useLoad(() => api.study.GetAllowance(), []);
  const audio = useLoad(
    async () => (note.audioFileId ? ((await interlude.storage.get(note.audioFileId)).downloadUrl ?? null) : null),
    [note.audioFileId],
  );

  const transcribe = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.study.TranscribeLecture(note.id);
      setText(res.text);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.column}>
        <NoteBar note={note} />
        <TextInput
          value={title}
          onChangeText={setTitle}
          onBlur={() => updateNote(note.id, { title: title.trim() }).catch((err) => setError(message(err)))}
          placeholder="Lecture title"
          placeholderTextColor={t.faint}
          multiline
          style={[styles.title, { color: t.text }]}
          accessibilityLabel="Title"
        />
        <Text style={[styles.date, { color: t.muted }]}>
          {noteDate(note.createdAt)}
          {note.durationSeconds ? ` · ${clock(note.durationSeconds)}` : ''}
        </Text>

        {audio.data && <Player url={audio.data} />}

        {text ? (
          <Text style={[styles.transcript, { color: t.text }]} selectable>
            {text}
          </Text>
        ) : (
          <View style={[styles.empty, { backgroundColor: t.surface }]}>
            <Muted>
              {allowance.data?.transcription
                ? 'Qono hasn’t written this lecture out yet.'
                : 'To turn lectures into text, add an OpenAI, Groq or Gemini key in Settings → AI keys.'}
            </Muted>
            {allowance.data?.transcription && (
              <PillButton label={busy ? 'Listening…' : 'Transcribe the lecture'} icon="file-text" busy={busy} onPress={transcribe} />
            )}
          </View>
        )}
        {error && <Text style={[styles.error, { color: t.danger }]}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

function Player({ url }: { url: string }) {
  const t = useTheme();
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  useEffect(() => () => player.pause(), [player]);

  const pos = status.currentTime;
  const dur = status.duration || 0;
  return (
    <View style={[styles.player, { backgroundColor: t.surface }]}>
      <RoundButton
        icon={status.playing ? 'pause' : 'play'}
        label={status.playing ? 'Pause' : 'Play'}
        size={52}
        onPress={() => (status.playing ? player.pause() : player.play())}
      />
      <View style={{ flex: 1, gap: 8 }}>
        <View style={[styles.track, { backgroundColor: t.line }]}>
          <View style={[styles.fill, { backgroundColor: t.text, width: `${dur ? (pos / dur) * 100 : 0}%` }]} />
        </View>
        <View style={styles.times}>
          <Text style={[styles.time, { color: t.muted }]}>{clock(pos)}</Text>
          <Text style={[styles.time, { color: t.muted }]}>{clock(dur)}</Text>
        </View>
      </View>
      <RoundButton
        icon="rotate-ccw"
        label="Back 15 seconds"
        size={40}
        onPress={() => player.seekTo(Math.max(0, pos - 15))}
      />
    </View>
  );
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 760, alignSelf: 'center', paddingHorizontal: 24, paddingBottom: 40, gap: 6 },
  title: { fontFamily: font.display, fontSize: 36, lineHeight: 42, padding: 0 },
  date: { fontFamily: font.ui, fontSize: 15, marginBottom: 18 },
  transcript: { fontFamily: font.ui, fontSize: 17, lineHeight: 28, marginTop: 18 },
  empty: { borderRadius: 24, padding: 20, gap: 16, marginTop: 18 },
  error: { fontFamily: font.uiMedium, marginTop: 12 },
  player: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 24, padding: 16 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontFamily: font.ui, fontSize: 12 },
});
