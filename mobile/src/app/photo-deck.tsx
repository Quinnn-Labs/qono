import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { api } from '../api';
import { message } from '../lib/errors';
import { interlude } from '../lib/interlude';
import { useLoad } from '../lib/useLoad';
import { PillButton, Row } from '../ui/Buttons';
import { Field } from '../ui/Field';
import { Screen, TopBar } from '../ui/Screen';
import { Body, Muted, Title } from '../ui/Text';
import { font, useTheme } from '../ui/theme';
import { getAllowance } from '../lib/allowance';

// Long edge of an uploaded page photo: sharp enough to read, well under the
// 5 MB limit.
const PHOTO_EDGE = 2000;

type Photo = { uri: string; width: number; height: number };

/** Photograph a page from a book or worksheet and get flashcards from it. */
export default function PhotoDeck() {
  const t = useTheme();
  const allowance = useLoad(() => getAllowance(), []);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [subject, setSubject] = useState('');
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pick = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        return setError('Qono needs the camera to photograph a page. Allow it in Settings.');
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (!res.canceled && res.assets[0]) setPhoto(await shrink(res.assets[0]));
    } catch (err) {
      setError(message(err));
    }
  };

  const make = async () => {
    if (!photo) return;
    setError(null);
    try {
      setStage('Sending the photo');
      const blob = await (await fetch(photo.uri)).blob();
      const jpeg = blob.type === 'image/jpeg' ? blob : new Blob([blob], { type: 'image/jpeg' });
      const file = await interlude.storage.upload(jpeg, { fileName: 'page.jpg' });
      setStage('Reading the page');
      const deck = await api.study.CreateDeck({ photo_id: file.id, notes: '', note_id: '', subject: subject.trim(), subject_id: '' });
      router.replace({ pathname: '/deck/[id]', params: { id: deck.id, fresh: '1' } });
    } catch (err) {
      setStage(null);
      setError(message(err));
    }
  };

  const vision = allowance.data?.vision;

  return (
    <Screen
      footer={
        vision ? (
          <PillButton label={stage ?? 'Make flashcards'} icon="layers" busy={!!stage} disabled={!photo} onPress={make} />
        ) : allowance.data ? (
          <PillButton label="Add an AI key" icon="key" onPress={() => router.replace('/keys')} />
        ) : undefined
      }
    >
      <TopBar />
      <Title>Flashcards from a photo</Title>
      {allowance.data && !vision ? (
        <Body style={{ color: t.muted }}>Reading photos needs an AI key whose model can see images: OpenAI, Gemini, Claude, or a Groq vision model.</Body>
      ) : (
        <>
          <Muted>One page at a time, flat and in good light.</Muted>
          {photo ? (
            <Image source={{ uri: photo.uri }} style={[styles.photo, { aspectRatio: photo.width / photo.height }]} accessibilityLabel="The page you chose" />
          ) : (
            <View style={[styles.empty, { backgroundColor: t.surface }]}>
              <Muted>No photo yet</Muted>
            </View>
          )}
          <Row>
            <PillButton kind="secondary" label={photo ? 'Retake' : 'Take photo'} icon="camera" onPress={() => pick('camera')} style={{ flex: 1 }} />
            <PillButton kind="ghost" label="Choose" icon="image" onPress={() => pick('library')} style={{ flex: 1 }} />
          </Row>
          <Field label="Subject (optional)" placeholder="Biology" value={subject} onChangeText={setSubject} maxLength={40} />
        </>
      )}
      {error && <Text style={{ color: t.danger, fontFamily: font.uiMedium }}>{error}</Text>}
    </Screen>
  );
}

async function shrink(asset: ImagePicker.ImagePickerAsset): Promise<Photo> {
  const scale = Math.min(1, PHOTO_EDGE / Math.max(asset.width, asset.height));
  const ctx = ImageManipulator.manipulate(asset.uri);
  if (scale < 1) ctx.resize({ width: Math.round(asset.width * scale) });
  const saved = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
  return { uri: saved.uri, width: saved.width, height: saved.height };
}

const styles = StyleSheet.create({
  photo: { width: '100%', borderRadius: 20, maxHeight: 460 },
  empty: { height: 220, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
