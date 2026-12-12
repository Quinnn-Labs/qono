import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Haptics from 'expo-haptics';

import { api } from '../api';
import { interlude } from '../lib/interlude';
import { message } from '../lib/errors';
import { useLoad } from '../lib/useLoad';
import { Button } from '../ui/Button';
import { Paper } from '../ui/Paper';
import { Room } from '../ui/Room';
import { Body, Display, Em, Eyebrow, Muted } from '../ui/Text';
import { TopBar } from '../ui/TopBar';
import { color, font } from '../ui/theme';

type Mode = 'notes' | 'photo';
const MIN_NOTES = 40;
const MAX_NOTES = 40_000;
// Long edge of an uploaded page photo: sharp enough to read, small enough
// to stay well under the 5 MB limit.
const PHOTO_EDGE = 2000;

export default function NewDeck() {
  const allowance = useLoad(() => api.study.GetAllowance(), []);
  const ai = allowance.data?.ai ?? false;
  const [mode, setMode] = useState<Mode>('notes');
  const [notes, setNotes] = useState('');
  const [subject, setSubject] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const left = allowance.data ? allowance.data.daily_limit - allowance.data.decks_today : null;
  const ready = mode === 'notes' ? notes.trim().length >= MIN_NOTES : !!photo;

  const pick = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return setError('Qono needs the camera to photograph a page. Allow it in Settings.');
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const result =
        source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (result.canceled || !result.assets[0]) return;
      setPhoto(await shrink(result.assets[0]));
    } catch (err) {
      setError(message(err));
    }
  };

  const make = async () => {
    setError(null);
    try {
      let deck;
      if (mode === 'photo' && photo) {
        setStage('Sending the photo');
        const uploaded = await uploadPhoto(photo.uri);
        setStage('Reading your page');
        deck = await api.study.CreateDeck({ notes: '', photo_id: uploaded, subject: subject.trim() });
      } else {
        setStage('Reading your notes');
        deck = await api.study.CreateDeck({ notes: notes.trim(), photo_id: '', subject: subject.trim() });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      router.replace({ pathname: '/deck/[id]', params: { id: deck.id, fresh: '1' } });
    } catch (err) {
      setStage(null);
      setError(message(err));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  };

  if (stage) return <Writing stage={stage} />;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Room
        footer={
          <View style={{ gap: 10 }}>
            {error && (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {error}
              </Text>
            )}
            <Button label="Make my deck" onPress={make} disabled={!ready || left === 0} />
          </View>
        }
      >
        <TopBar back="Close" />
        <View style={{ gap: 8 }}>
          <Display>
            New <Em>deck.</Em>
          </Display>
          {left !== null && (
            <Eyebrow>
              {left > 0 ? `${left} of ${allowance.data!.daily_limit} decks left today` : 'No decks left today. Back tomorrow'}
            </Eyebrow>
          )}
        </View>

        <View style={styles.modes} accessibilityRole="tablist">
          <ModeTab label="Type notes" on={mode === 'notes'} onPress={() => setMode('notes')} />
          <ModeTab label="Photo of a page" on={mode === 'photo'} onPress={() => setMode('photo')} />
        </View>

        {mode === 'notes' ? (
          <Paper ruled style={styles.card}>
            <TextInput
              value={subject}
              onChangeText={setSubject}
              placeholder="Subject (optional)"
              placeholderTextColor={color.inkMuted + '99'}
              style={styles.subject}
              maxLength={40}
              accessibilityLabel="Subject"
            />
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder={'Paste or type your notes here.\n\nHeadings, bullet points and definitions like “Osmosis: …” all work.'}
              placeholderTextColor={color.inkMuted + '88'}
              multiline
              textAlignVertical="top"
              maxLength={MAX_NOTES}
              style={styles.notes}
              accessibilityLabel="Your notes"
            />
            <Eyebrow onPaper style={styles.count}>
              {notes.trim().length < MIN_NOTES
                ? `${MIN_NOTES - notes.trim().length} more characters`
                : `${notes.length.toLocaleString()} characters`}
            </Eyebrow>
          </Paper>
        ) : !ai ? (
          <Paper tilt={-1}>
            <Body onPaper style={{ fontFamily: font.uiBold }}>
              Photos need AI.
            </Body>
            <Muted onPaper style={{ marginTop: 6 }}>
              This Qono server runs without an AI key, so it can only make decks from typed notes.
            </Muted>
          </Paper>
        ) : (
          <View style={{ gap: 16 }}>
            {photo ? (
              <Paper tilt={-2} style={styles.polaroid}>
                <Image
                  source={{ uri: photo.uri }}
                  style={[styles.photo, { aspectRatio: photo.width / photo.height }]}
                  resizeMode="cover"
                  accessibilityLabel="The page you chose"
                />
                <TextInput
                  value={subject}
                  onChangeText={setSubject}
                  placeholder="Subject (optional)"
                  placeholderTextColor={color.inkMuted + '99'}
                  style={styles.caption}
                  maxLength={40}
                  accessibilityLabel="Subject"
                />
              </Paper>
            ) : (
              <Paper ruled style={styles.empty}>
                <Muted onPaper style={{ textAlign: 'center' }}>
                  One page at a time. Lay it flat in good light.
                </Muted>
              </Paper>
            )}
            <View style={styles.photoButtons}>
              <Button variant="paper" label={photo ? 'Retake' : 'Take photo'} onPress={() => pick('camera')} style={{ flex: 1 }} />
              <Button variant="ghost" label="Choose" onPress={() => pick('library')} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      </Room>
    </KeyboardAvoidingView>
  );
}

function ModeTab({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      style={[styles.mode, on && styles.modeOn]}
    >
      <Text style={[styles.modeText, on && styles.modeTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** Scales a photo down so its long edge is at most PHOTO_EDGE, as JPEG. */
async function shrink(asset: ImagePicker.ImagePickerAsset) {
  const scale = Math.min(1, PHOTO_EDGE / Math.max(asset.width, asset.height));
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (scale < 1) ctx.resize({ width: Math.round(asset.width * scale) });
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

/** Uploads a page photo as the learner, and returns its storage ID. */
async function uploadPhoto(uri: string): Promise<string> {
  const file = await (await fetch(uri)).blob();
  const jpeg = file.type === 'image/jpeg' ? file : new Blob([file], { type: 'image/jpeg' });
  const obj = await interlude.storage.upload(jpeg, { fileName: 'page.jpg' });
  return obj.id;
}

/** While the deck is written: index cards dealt onto the desk. */
function Writing({ stage }: { stage: string }) {
  const deal = useRef(new Animated.Value(0)).current;
  const [dots, setDots] = useState('');
  const [line, setLine] = useState(0);
  const lines = [stage, 'Picking out the key ideas', 'Writing the cards', 'Drafting quiz questions', 'Checking the answers'];

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(deal, { toValue: 1, duration: 2400, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
    );
    loop.start();
    const d = setInterval(() => setDots((s) => (s.length >= 3 ? '' : s + '.')), 450);
    const l = setInterval(() => setLine((n) => Math.min(n + 1, lines.length - 1)), 6000);
    return () => {
      loop.stop();
      clearInterval(d);
      clearInterval(l);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const card = (i: number) => {
    const start = i / 3;
    const t = deal.interpolate({
      inputRange: [0, start, Math.min(start + 0.33, 1), 1],
      outputRange: [0, 0, 1, 1],
    });
    return {
      opacity: t,
      transform: [
        { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [-60, i * 10] }) },
        { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', `${(i - 1) * 6}deg`] }) },
      ],
    };
  };

  return (
    <Room scroll={false}>
      <View style={styles.writing} accessibilityLiveRegion="polite" accessibilityLabel={`${lines[line]}. This takes up to a minute.`}>
        <View style={styles.dealt}>
          {[0, 1, 2].map((i) => (
            <Animated.View key={i} style={[styles.dealtCard, card(i)]}>
              <View style={styles.dealtLine} />
            </Animated.View>
          ))}
        </View>
        <Display style={{ textAlign: 'center', fontSize: 32, lineHeight: 36 }}>
          <Em>{lines[line]}</Em>
          {dots}
        </Display>
        <Muted style={{ textAlign: 'center' }}>This takes up to a minute. Keep the app open.</Muted>
      </View>
    </Room>
  );
}

const styles = StyleSheet.create({
  error: { fontFamily: font.uiMedium, fontSize: 15, color: color.stopBright, textAlign: 'center' },
  modes: { flexDirection: 'row', gap: 8 },
  mode: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: color.lineStrong,
  },
  modeOn: { backgroundColor: color.paper, borderColor: color.paper },
  modeText: { fontFamily: font.uiMedium, fontSize: 15, color: color.muted },
  modeTextOn: { color: color.ink, fontFamily: font.uiBold },
  card: { paddingTop: 10, minHeight: 420 },
  subject: {
    height: 34,
    fontFamily: font.displayItalic,
    fontSize: 20,
    color: color.ink,
    padding: 0,
  },
  notes: {
    marginTop: 14,
    minHeight: 330,
    fontFamily: font.ui,
    fontSize: 16,
    lineHeight: 30,
    color: color.ink,
    padding: 0,
  },
  count: { alignSelf: 'flex-end', fontSize: 9.5 },
  polaroid: { padding: 12, paddingBottom: 8 },
  photo: { width: '100%', borderRadius: 6, borderWidth: 1.5, borderColor: color.ink, maxHeight: 420 },
  caption: { fontFamily: font.displayItalic, fontSize: 20, color: color.ink, paddingVertical: 10, textAlign: 'center' },
  empty: { minHeight: 240, justifyContent: 'center' },
  photoButtons: { flexDirection: 'row', gap: 14 },
  writing: { flex: 1, justifyContent: 'center', gap: 22, paddingBottom: 60 },
  dealt: { height: 170, alignItems: 'center', justifyContent: 'center' },
  dealtCard: {
    position: 'absolute',
    width: 170,
    height: 110,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: color.ink,
    backgroundColor: color.paper,
    paddingTop: 22,
  },
  dealtLine: { height: 1.5, backgroundColor: color.margin },
});
