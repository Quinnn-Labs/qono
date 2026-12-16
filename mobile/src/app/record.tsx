import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AudioModule,
  IOSOutputFormat,
  AudioQuality,
  RecordingOptions,
  RecordingStatus,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';

import { api } from '../api';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { createNote } from '../lib/notes';
import { PillButton, RoundButton } from '../ui/Buttons';
import { Screen, TopBar } from '../ui/Screen';
import { Display, Muted } from '../ui/Text';
import { font, useTheme } from '../ui/theme';
import { clock } from '../notes/LectureNote';
import { Alert } from '../ui/Popup';

// Speech needs little: mono AAC at 32 kbps keeps 90 minutes under the 25 MB
// that hosted Whisper accepts in one request.
const MAX_SECONDS = 90 * 60;
const speech: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 32000,
  isMeteringEnabled: true,
  android: { extension: '.m4a', outputFormat: 'mpeg4', audioEncoder: 'aac' },
  ios: { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.MEDIUM },
  web: { mimeType: 'audio/webm', bitsPerSecond: 32000 },
};

type Phase = 'ready' | 'recording' | 'paused' | 'saving';

export default function Record() {
  const t = useTheme();
  const { subject } = useLocalSearchParams<{ subject?: string }>();
  const [phase, setPhase] = useState<Phase>('ready');
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const onStatus = (s: RecordingStatus) => {
    if (s.hasError) setError(s.error ?? 'The recording stopped.');
  };
  const recorder = useAudioRecorder(speech, onStatus);
  const stopping = useRef(false);
  useKeepAwake();

  // Tick the clock and the level meter while recording.
  useEffect(() => {
    if (phase !== 'recording') return;
    const h = setInterval(() => {
      const st = recorder.getStatus();
      const secs = Math.floor(st.durationMillis / 1000);
      setSeconds(secs);
      const db = st.metering ?? -60;
      setLevels((l) => [...l.slice(-47), Math.max(0.05, Math.min(1, (db + 60) / 60))]);
      if (secs >= MAX_SECONDS) finish();
    }, 200);
    return () => clearInterval(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, recorder]);

  const start = async () => {
    setError(null);
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (!perm.granted) return setError('Qono needs the microphone to record. Allow it in Settings.');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setPhase('recording');
  };

  const finish = async () => {
    if (stopping.current) return;
    stopping.current = true;
    setPhase('saving');
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri;
      if (!uri) throw new Error('The recording is empty.');
      const duration = Math.max(1, seconds);

      setStage('Saving the recording');
      const blob = await (await fetch(uri)).blob();
      const audio = blob.type ? blob : new Blob([blob], { type: 'audio/mp4' });
      const ext = audio.type.includes('webm') ? '.webm' : '.m4a';
      const file = await interlude.storage.upload(audio, { fileName: `lecture${ext}` });

      const title = `Lecture, ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
      const note = await createNote('lecture', {
        title,
        audio_file_id: file.id,
        duration_seconds: duration,
        ...(subject ? { subject_id: subject } : {}),
      });

      const allowance = await api.study.GetAllowance().catch(() => null);
      if (allowance?.transcription) {
        setStage('Writing it out');
        await api.study.TranscribeLecture(note.id).catch(() => {
          // The note offers a retry.
        });
      }
      router.replace({ pathname: '/note/[id]', params: { id: note.id } });
    } catch (err) {
      stopping.current = false;
      setPhase('paused');
      setError(message(err));
    }
  };

  const cancel = () => {
    if (phase === 'ready') return router.back();
    Alert.alert('Throw this recording away?', undefined, [
      { text: 'Keep recording', style: 'cancel' },
      {
        text: 'Throw away',
        style: 'destructive',
        onPress: async () => {
          await recorder.stop().catch(() => {});
          router.back();
        },
      },
    ]);
  };

  return (
    <Screen scroll={false}>
      <TopBar onBack={cancel} />
      <View style={styles.page}>
        <View style={{ alignItems: 'center', gap: 10 }}>
          <Muted>{phase === 'ready' ? 'Lecture' : phase === 'paused' ? 'Paused' : phase === 'saving' ? stage : 'Recording'}</Muted>
          <Display style={styles.clock} accessibilityLiveRegion="polite">
            {clock(seconds)}
          </Display>
        </View>

        <View style={styles.meter} accessibilityElementsHidden>
          {Array.from({ length: 48 }, (_, i) => {
            const v = levels[levels.length - 48 + i] ?? 0.05;
            return <View key={i} style={[styles.bar, { height: 6 + v * 90, backgroundColor: i % 7 === 0 ? t.coral : t.text }]} />;
          })}
        </View>

        {error && <Text style={[styles.error, { color: t.danger }]}>{error}</Text>}

        {phase === 'ready' ? (
          <View style={{ alignItems: 'center', gap: 16 }}>
            <RoundButton icon="mic" label="Start recording" size={88} onPress={start} />
            <Muted style={{ textAlign: 'center', maxWidth: 320 }}>
              Put your phone near the speaker. Up to 90 minutes; the screen stays on.
            </Muted>
          </View>
        ) : phase === 'saving' ? (
          <PillButton label={stage || 'Saving'} busy onPress={() => {}} />
        ) : (
          <View style={styles.controls}>
            <RoundButton
              icon={phase === 'recording' ? 'pause' : 'play'}
              label={phase === 'recording' ? 'Pause' : 'Resume'}
              size={64}
              onPress={() => {
                if (phase === 'recording') {
                  recorder.pause();
                  setPhase('paused');
                } else {
                  recorder.record();
                  setPhase('recording');
                }
              }}
            />
            <PillButton label="Finish" icon="check" onPress={finish} style={{ flex: 1 }} />
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'space-evenly' },
  clock: { fontSize: 72, lineHeight: 80, fontVariant: ['tabular-nums'] },
  meter: { height: 100, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  bar: { width: 4, borderRadius: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  error: { textAlign: 'center', fontFamily: font.uiMedium },
});
