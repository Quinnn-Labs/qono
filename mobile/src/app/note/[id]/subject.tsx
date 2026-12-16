import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { message } from '../../../lib/errors';
import { fileNote, getNote } from '../../../lib/notes';
import { listSubjects } from '../../../lib/subjects';
import { useLoad } from '../../../lib/useLoad';
import { PillButton } from '../../../ui/Buttons';
import { Screen, TopBar } from '../../../ui/Screen';
import { Muted, Title } from '../../../ui/Text';
import { font, useTheme } from '../../../ui/theme';

async function load(id: string) {
  const [note, subjects] = await Promise.all([getNote(id), listSubjects()]);
  return { note, subjects };
}

/** Files a note under a subject, or under none. */
export default function FileNote() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error } = useLoad(() => load(id), [id], { once: true });
  const [saving, setSaving] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const choose = async (subjectId: string | null) => {
    setSaving(subjectId ?? 'none');
    setFailed(null);
    try {
      await fileNote(id, subjectId);
      router.back();
    } catch (err) {
      setSaving(null);
      setFailed(message(err));
    }
  };

  return (
    <Screen footer={<PillButton kind="ghost" label="New subject" icon="plus" onPress={() => router.push('/subject/edit')} />}>
      <TopBar />
      <Title>File under</Title>
      {(error || failed) && <Muted style={{ color: t.danger }}>{error ?? failed}</Muted>}
      {!data && !error && <ActivityIndicator color={t.text} />}
      {data && (
        <View style={{ gap: 8 }}>
          {[{ id: null, name: 'No subject', color: t.faint }, ...data.subjects].map((s) => {
            const on = (data.note.subjectId ?? null) === s.id;
            return (
              <Pressable
                key={s.id ?? 'none'}
                onPress={() => choose(s.id)}
                disabled={!!saving}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={({ pressed }) => [styles.row, { backgroundColor: t.surface, opacity: pressed ? 0.8 : 1 }]}
              >
                <View style={[styles.swatch, { backgroundColor: s.color }]} />
                <Text style={[styles.name, { color: t.text }]}>{s.name}</Text>
                {saving === (s.id ?? 'none') ? (
                  <ActivityIndicator color={t.text} />
                ) : (
                  on && <Feather name="check" size={20} color={t.text} />
                )}
              </Pressable>
            );
          })}
          {data.subjects.length === 0 && <Muted>You have no subjects yet. Make one for each course.</Muted>}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16 },
  swatch: { width: 14, height: 22, borderRadius: 3 },
  name: { flex: 1, fontFamily: font.uiMedium, fontSize: 16 },
});
