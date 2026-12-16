import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';

import { Note, updateNote } from '../lib/notes';
import { IconButton } from '../ui/Buttons';
import { TopBar } from '../ui/Screen';
import { font, useTheme } from '../ui/theme';

/** A note's top row: back, save status, pin, delete, and study tools. */
export function NoteBar({ note, status }: { note: Note; status?: string }) {
  const t = useTheme();
  const [pinned, setPinned] = useState(note.pinned);
  return (
    <TopBar
      right={
        <>
          {status && status !== 'saved' && (
            <Text style={{ fontFamily: font.ui, fontSize: 13, color: status === 'saving' ? t.faint : t.danger }} numberOfLines={1}>
              {status === 'saving' ? 'Saving…' : status}
            </Text>
          )}
          <IconButton
            icon="bookmark"
            label={pinned ? 'Unpin' : 'Pin to the top'}
            color={pinned ? t.coral : t.text}
            onPress={() => {
              setPinned(!pinned);
              updateNote(note.id, { pinned: !pinned }).catch(() => setPinned(pinned));
            }}
          />
          <IconButton
            icon="folder"
            label="File under a subject"
            onPress={() => router.push({ pathname: '/note/[id]/subject', params: { id: note.id } })}
          />
          <IconButton
            icon="trash-2"
            label="Delete note"
            onPress={() => router.push({ pathname: '/note/[id]/delete', params: { id: note.id } })}
          />
          <IconButton
            icon="book-open"
            label="Study tools"
            onPress={() => router.push({ pathname: '/note/[id]/study', params: { id: note.id } })}
          />
        </>
      }
    />
  );
}
