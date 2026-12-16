import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { message } from '../../lib/errors';
import { createSubject, deleteSubject, getSubject, listSubjects, nextColor, updateSubject } from '../../lib/subjects';
import { PillButton } from '../../ui/Buttons';
import { Notebook } from '../../ui/Desk';
import { Field } from '../../ui/Field';
import { Screen, TopBar } from '../../ui/Screen';
import { Label, Muted, Title } from '../../ui/Text';
import { subjectColors, useTheme } from '../../ui/theme';
import { Alert } from '../../ui/Popup';

/** Makes a subject, or renames and recolours one (with ?id=). */
export default function EditSubject() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(subjectColors[0]!);
  const [position, setPosition] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        if (id) {
          const s = await getSubject(id);
          setName(s.name);
          setColor(s.color);
        } else {
          const all = await listSubjects();
          setColor(nextColor(all));
          setPosition(all.reduce((max, s) => Math.max(max, s.position + 1), 0));
        }
      } catch (err) {
        setError(message(err));
      }
    })();
  }, [id]);

  const save = async () => {
    if (!name.trim()) return setError('Give the subject a name.');
    setBusy(true);
    setError(null);
    try {
      if (id) {
        await updateSubject(id, { name, color });
        router.back();
      } else {
        const s = await createSubject(name, color, position);
        router.replace({ pathname: '/subject/[id]', params: { id: s.id } });
      }
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  const remove = () => {
    if (!id) return;
    Alert.alert(`Delete “${name}”?`, 'Its notes and decks stay. They just won’t be filed under a subject.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete subject',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await deleteSubject(id);
            router.dismissAll();
          } catch (err) {
            setError(message(err));
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <Screen
      footer={
        <View style={{ gap: 10 }}>
          <PillButton label={id ? 'Save' : 'Make subject'} icon="check" busy={busy} onPress={save} />
          {id && <PillButton kind="danger" label="Delete subject" icon="trash-2" disabled={busy} onPress={remove} />}
        </View>
      }
    >
      <TopBar />
      <Title>{id ? 'Edit subject' : 'New subject'}</Title>
      <View style={styles.preview}>
        <Notebook name={name.trim() || 'Subject'} color={color} onPress={() => {}} width={120} />
      </View>
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="Biology, History 101…"
        autoFocus={!id}
        maxLength={60}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <View style={{ gap: 10 }}>
        <Label>Cover</Label>
        <View style={styles.swatches}>
          {subjectColors.map((c) => (
            <Pressable
              key={c}
              onPress={() => setColor(c)}
              accessibilityRole="radio"
              accessibilityState={{ selected: c === color }}
              accessibilityLabel={`Colour ${c}`}
              style={[styles.swatch, { backgroundColor: c, borderColor: c === color ? t.text : 'transparent' }]}
            >
              {c === color && <Feather name="check" size={18} color="#FFFFFF" />}
            </Pressable>
          ))}
        </View>
      </View>
      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center', paddingVertical: 8 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  swatch: { width: 46, height: 46, borderRadius: 23, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
