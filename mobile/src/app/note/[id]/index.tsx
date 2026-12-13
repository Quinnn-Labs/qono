import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { getNote } from '../../../lib/notes';
import { useLoad } from '../../../lib/useLoad';
import { InkEditor } from '../../../notes/InkEditor';
import { LectureNote } from '../../../notes/LectureNote';
import { TypedEditor } from '../../../notes/TypedEditor';
import { Screen, TopBar } from '../../../ui/Screen';
import { Muted } from '../../../ui/Text';
import { useTheme } from '../../../ui/theme';

export default function NoteScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Loaded once: the editors own the note while it is open.
  const { data: note, error } = useLoad(() => getNote(id), [id], { once: true });

  if (!note) {
    return (
      <Screen>
        <TopBar />
        {error ? <Muted style={{ color: t.danger }}>{error}</Muted> : <ActivityIndicator color={t.text} />}
      </Screen>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {note.kind === 'handwritten' ? (
        <InkEditor note={note} />
      ) : note.kind === 'lecture' ? (
        <LectureNote note={note} />
      ) : (
        <TypedEditor note={note} />
      )}
    </View>
  );
}
