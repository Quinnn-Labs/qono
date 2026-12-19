import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api } from '../api';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { Note, noteDate, updateNote } from '../lib/notes';
import { useLoad } from '../lib/useLoad';
import { PillButton } from '../ui/Buttons';
import { Muted } from '../ui/Text';
import { font, lift, tint, useTheme } from '../ui/theme';
import { NoteBar } from './NoteBar';
import { getAllowance } from '../lib/allowance';

/** A lecture: its recording, and its transcript once Qono has heard it. */
export function LectureNote({ note }: { note: Note }) {
  const t = useTheme();
  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(note.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowance = useLoad(() => getAllowance(), []);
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
        <View style={styles.meta}>
          <Text style={[styles.date, { color: t.muted }]}>{noteDate(note.createdAt)}</Text>
          {!!note.durationSeconds && (
            <View style={[styles.chip, { backgroundColor: tint(t.leaf, 0.14) }]}>
              <Feather name="mic" size={12} color={t.leaf} />
              <Text style={[styles.chipText, { color: t.leaf }]}>{clock(note.durationSeconds)}</Text>
            </View>
          )}
        </View>

        {audio.data && <Player url={audio.data} />}

        <Text style={[styles.eyebrow, { color: t.muted }]}>TRANSCRIPT</Text>
        {text ? (
          <View style={[styles.card, lift(t), { backgroundColor: t.surface }]}>
            <Text style={[styles.transcript, { color: t.text }]} selectable>
              {text}
            </Text>
          </View>
        ) : (
          <View style={[styles.empty, { borderColor: t.line }]}>
            <View style={[styles.emptyIcon, { backgroundColor: tint(t.sky, 0.14) }]}>
              <Feather name="file-text" size={22} color={t.sky} />
            </View>
            <Text style={[styles.emptyTitle, { color: t.text }]}>No transcript yet</Text>
            <Muted style={{ textAlign: 'center', maxWidth: 420, fontSize: 14 }}>
              {allowance.data?.transcription
                ? 'Qono can write this lecture out, so you can read it, search it and make flashcards from it.'
                : 'To turn lectures into text, connect an OpenAI, Groq or Gemini key. Groq and Gemini are free to start.'}
            </Muted>
            <View style={{ width: '100%', maxWidth: 360, marginTop: 6 }}>
              {allowance.data?.transcription ? (
                <PillButton label={busy ? 'Listening…' : 'Transcribe the lecture'} icon="file-text" busy={busy} onPress={transcribe} />
              ) : (
                <PillButton label="Add an AI key" icon="key" onPress={() => router.push('/keys')} />
              )}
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
    </SafeAreaView>
  );
}

const SPEEDS = [1, 1.25, 1.5, 2];

/** The lecture's recording: play, skip 15 seconds either way, tap the track to jump, and change speed. */
function Player({ url }: { url: string }) {
  const t = useTheme();
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);
  const [speed, setSpeed] = useState(1);
  const [trackWidth, setTrackWidth] = useState(0);
  useEffect(() => () => player.pause(), [player]);

  const pos = status.currentTime;
  const dur = status.duration || 0;
  const share = dur ? Math.min(1, pos / dur) : 0;
  const seek = (to: number) => player.seekTo(Math.max(0, Math.min(dur, to)));

  return (
    <View style={[styles.player, lift(t), { backgroundColor: t.surface }]}>
      <Pressable
        onPress={(e) => trackWidth && dur && seek((e.nativeEvent.locationX / trackWidth) * dur)}
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        accessibilityRole="adjustable"
        accessibilityLabel="Position in the recording"
        accessibilityValue={{ min: 0, max: Math.round(dur), now: Math.round(pos), text: `${clock(pos)} of ${clock(dur)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => seek(pos + (e.nativeEvent.actionName === 'increment' ? 15 : -15))}
        style={styles.trackHit}
      >
        <View style={[styles.track, { backgroundColor: t.surfaceStrong }]}>
          <View style={[styles.fill, { backgroundColor: t.coral, width: `${share * 100}%` }]} />
        </View>
        <View style={[styles.knob, { backgroundColor: t.coral, borderColor: t.surface, left: `${share * 100}%` }]} />
      </Pressable>
      <View style={styles.times}>
        <Text style={[styles.time, { color: t.muted }]}>{clock(pos)}</Text>
        <Text style={[styles.time, { color: t.muted }]}>-{clock(Math.max(0, dur - pos))}</Text>
      </View>

      <View style={styles.buttons}>
        <Pressable
          onPress={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
            setSpeed(next);
            player.setPlaybackRate(next);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Speed ${speed} times. Change speed`}
          style={[styles.speed, { backgroundColor: t.surfaceStrong }]}
        >
          <Text style={[styles.speedText, { color: t.text }]}>{speed}×</Text>
        </Pressable>
        <Skip icon="rotate-ccw" label="Back 15 seconds" onPress={() => seek(pos - 15)} />
        <Pressable
          onPress={() => (status.playing ? player.pause() : player.play())}
          accessibilityRole="button"
          accessibilityLabel={status.playing ? 'Pause' : 'Play'}
          style={({ pressed }) => [styles.play, lift(t), { transform: [{ scale: pressed ? 0.95 : 1 }] }]}
        >
          <LinearGradient colors={[t.heroFrom, t.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Feather name={status.playing ? 'pause' : 'play'} size={28} color={t.onHero} style={status.playing ? null : { marginLeft: 3 }} />
        </Pressable>
        <Skip icon="rotate-cw" label="Forward 15 seconds" onPress={() => seek(pos + 15)} />
        <View style={styles.speed} />
      </View>
    </View>
  );
}

function Skip({ icon, label, onPress }: { icon: 'rotate-ccw' | 'rotate-cw'; label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={8} style={({ pressed }) => [styles.skip, { opacity: pressed ? 0.6 : 1 }]}>
      <Feather name={icon} size={24} color={t.text} />
      <Text style={[styles.skipText, { color: t.text }]}>15</Text>
    </Pressable>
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
  column: { width: '100%', paddingHorizontal: 24, paddingBottom: 40, gap: 6 },
  title: { fontFamily: font.display, fontSize: 36, lineHeight: 42, padding: 0 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  date: { fontFamily: font.ui, fontSize: 15 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 10, height: 24 },
  chipText: { fontFamily: font.uiBold, fontSize: 12 },
  eyebrow: { fontFamily: font.uiBold, fontSize: 12, letterSpacing: 1.4, marginTop: 24, marginBottom: 8 },
  card: { borderRadius: 22, padding: 20 },
  transcript: { fontFamily: font.ui, fontSize: 17, lineHeight: 28 },
  empty: { alignItems: 'center', gap: 8, borderRadius: 24, borderWidth: 1.5, borderStyle: 'dashed', paddingVertical: 28, paddingHorizontal: 24 },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontFamily: font.display, fontSize: 19 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginTop: 12 },
  errorText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14 },
  player: { borderRadius: 26, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 18, gap: 8 },
  trackHit: { height: 24, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
  knob: { position: 'absolute', width: 18, height: 18, borderRadius: 9, borderWidth: 3, marginLeft: -9, top: 3 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontFamily: font.uiMedium, fontSize: 12, fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  play: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  skip: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  skipText: { position: 'absolute', fontFamily: font.uiBold, fontSize: 8, top: 18 },
  speed: { width: 52, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  speedText: { fontFamily: font.uiBold, fontSize: 13 },
});
