import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import Animated, { cancelAnimation, withSpring, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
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
import type { IconName } from '../ui/Buttons';
import { Screen, TopBar } from '../ui/Screen';
import { font, lift, tint, useTheme } from '../ui/theme';
import { VoiceOrb } from '../ui/VoiceOrb';
import { clock } from '../notes/LectureNote';
import { Alert } from '../ui/Popup';
import { getAllowance } from '../lib/allowance';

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

// What happens after Finish, in order; the stage names show as steps.
const STAGES = ['Saving the recording', 'Writing it out'];

export default function Record() {
  const t = useTheme();
  const { subject } = useLocalSearchParams<{ subject?: string }>();
  const [phase, setPhase] = useState<Phase>('ready');
  const [seconds, setSeconds] = useState(0);
  // How loud it is now, 0–1, eased so the orb moves smoothly.
  const level = useSharedValue(0);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const onStatus = (s: RecordingStatus) => {
    if (s.hasError) setError(s.error ?? 'The recording stopped.');
  };
  const recorder = useAudioRecorder(speech, onStatus);
  const stopping = useRef(false);
  const { width, height } = useWindowDimensions();
  // The orb fills a good share of the screen on a phone or an iPad.
  const orb = Math.min(width - 48, height * 0.45, 460);
  useKeepAwake();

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

      const allowance = await getAllowance().catch(() => null);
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

  // Tick the clock and the level meter while recording.
  useEffect(() => {
    if (phase !== 'recording') return;
    const h = setInterval(() => {
      const st = recorder.getStatus();
      const secs = Math.floor(st.durationMillis / 1000);
      setSeconds(secs);
      const db = st.metering ?? -60;
      // Quiet rooms sit around -50 dB and speech around -20, so stretch that range.
      level.set(withSpring(Math.max(0, Math.min(1, (db + 50) / 35)), { damping: 18, stiffness: 140 }));
      if (secs >= MAX_SECONDS) finish();
    }, 80);
    return () => {
      clearInterval(h);
      level.set(withTiming(0, { duration: 400 }));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, recorder]);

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

  const pause = () => {
    Haptics.selectionAsync().catch(() => {});
    if (phase === 'recording') {
      recorder.pause();
      setPhase('paused');
    } else {
      recorder.record();
      setPhase('recording');
    }
  };

  const live = phase === 'recording';
  const status = phase === 'ready' ? 'Ready' : phase === 'paused' ? 'Paused' : phase === 'saving' ? 'Saving' : 'Recording';

  return (
    <Screen scroll={false}>
      <TopBar onBack={cancel} />
      <View style={styles.page}>
        <View style={{ alignItems: 'center' }}>
          <View style={[styles.status, { backgroundColor: live ? tint(t.coral, 0.14) : t.surfaceStrong }]}>
            <Blink on={live} color={live ? t.coral : t.faint} />
            <Text style={[styles.statusText, { color: live ? t.coral : t.muted }]}>{status}</Text>
          </View>
        </View>

        <View style={{ alignItems: 'center', gap: 14 }}>
          <Pressable
            onPress={phase === 'ready' ? start : undefined}
            disabled={phase !== 'ready'}
            accessibilityRole={phase === 'ready' ? 'button' : undefined}
            accessibilityLabel={phase === 'ready' ? 'Start recording' : undefined}
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}
          >
            <VoiceOrb size={orb} level={level} active={live}>
              {phase === 'ready' ? (
                <View style={{ alignItems: 'center', gap: 10 }}>
                  <Feather name="mic" size={orb * 0.14} color={t.onHero} />
                  <Text style={[styles.tap, { color: t.onHero }]}>Tap to start</Text>
                </View>
              ) : (
                <Text style={[styles.clock, { color: t.onHero, fontSize: orb * 0.2, lineHeight: orb * 0.23 }]} accessibilityLiveRegion="polite">
                  {clock(seconds)}
                </Text>
              )}
            </VoiceOrb>
          </Pressable>
          <Text style={[styles.limit, { color: t.faint }]}>{phase === 'ready' ? 'Up to 1:30:00' : `of up to ${clock(MAX_SECONDS)}`}</Text>
        </View>

        {error && (
          <View style={[styles.error, { backgroundColor: t.dangerSoft }]}>
            <Feather name="alert-circle" size={16} color={t.danger} />
            <Text style={[styles.errorText, { color: t.danger }]}>{error}</Text>
          </View>
        )}

        {phase === 'ready' ? (
          <View style={styles.tips}>
            <Tip icon="mic" label="Near the speaker" />
            <Tip icon="clock" label="Up to 90 minutes" />
            <Tip icon="sun" label="Screen stays on" />
          </View>
        ) : phase === 'saving' ? (
          <View style={[styles.saving, lift(t), { backgroundColor: t.surface }]}>
            <Text style={[styles.savingTitle, { color: t.text }]}>{stage || 'Saving'}…</Text>
            <View style={styles.steps}>
              {STAGES.map((st, i) => {
                const at = Math.max(0, STAGES.indexOf(stage));
                const on = i <= at;
                return (
                  <View key={st} style={styles.step}>
                    <View style={[styles.stepBar, { backgroundColor: on ? t.coral : t.surfaceStrong, opacity: i === at ? 0.6 : 1 }]} />
                    <Text style={[styles.stepText, { color: on ? t.text : t.faint }]}>{st}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        ) : (
          <View style={styles.controls}>
            <Control icon="trash-2" label="Discard" onPress={cancel} tone="quiet" />
            <Control icon={live ? 'pause' : 'mic'} label={live ? 'Pause' : 'Resume'} onPress={pause} tone="main" />
            <Control icon="check" label="Finish" onPress={finish} tone="done" />
          </View>
        )}
      </View>
    </Screen>
  );
}

/** A small dot that blinks while recording. */
function Blink({ on, color }: { on: boolean; color: string }) {
  const o = useSharedValue(1);
  useEffect(() => {
    if (on) o.set(withRepeat(withTiming(0.2, { duration: 700 }), -1, true));
    else {
      cancelAnimation(o);
      o.set(1);
    }
  }, [on, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

function Tip({ icon, label }: { icon: IconName; label: string }) {
  const t = useTheme();
  return (
    <View style={[styles.tip, { backgroundColor: t.surface }]}>
      <Feather name={icon} size={14} color={t.muted} />
      <Text style={[styles.tipText, { color: t.muted }]}>{label}</Text>
    </View>
  );
}

/** A round control with its word under it. */
function Control({ icon, label, onPress, tone }: { icon: IconName; label: string; onPress: () => void; tone: 'quiet' | 'main' | 'done' }) {
  const t = useTheme();
  const size = tone === 'main' ? 84 : 64;
  const look = tone === 'main' ? { bg: t.button, fg: t.onButton } : tone === 'done' ? { bg: t.coral, fg: t.onHero } : { bg: t.surfaceStrong, fg: t.text };
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: look.bg },
          tone !== 'quiet' && lift(t),
          { transform: [{ scale: pressed ? 0.94 : 1 }] },
        ]}
      >
        <Feather name={icon} size={tone === 'main' ? 32 : 24} color={look.fg} />
      </Pressable>
      <Text style={[styles.controlText, { color: t.muted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'space-evenly' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16, paddingHorizontal: 14, height: 32 },
  statusText: { fontFamily: font.uiBold, fontSize: 13, letterSpacing: 0.4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  clock: { fontFamily: font.display, fontVariant: ['tabular-nums'] },
  tap: { fontFamily: font.uiBold, fontSize: 17 },
  limit: { fontFamily: font.uiMedium, fontSize: 14 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  errorText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14 },
  tips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 14, paddingHorizontal: 12, height: 32 },
  tipText: { fontFamily: font.uiMedium, fontSize: 13 },
  controls: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: 36 },
  controlText: { fontFamily: font.uiBold, fontSize: 13 },
  saving: { borderRadius: 24, padding: 20, gap: 14, alignSelf: 'center', width: '100%', maxWidth: 520 },
  savingTitle: { fontFamily: font.display, fontSize: 19, textAlign: 'center' },
  steps: { flexDirection: 'row', gap: 8 },
  step: { flex: 1, gap: 6 },
  stepBar: { height: 5, borderRadius: 3 },
  stepText: { fontFamily: font.uiBold, fontSize: 12 },
});
