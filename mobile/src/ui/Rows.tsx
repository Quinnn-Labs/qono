// Rows and tiles shared by the desk and a subject's page.

import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Feather } from '@expo/vector-icons';

import { Note, preview } from '../lib/notes';
import { noteMenu } from '../notes/actions';
import type { Subject } from '../lib/subjects';
import type { IconName } from './Buttons';
import { shortDate } from './Desk';
import { font, lift, tint, useTheme } from './theme';

/** A way to start a note: a raised tile with a coloured circle. */
export function CaptureTile({
  icon,
  label,
  color,
  busy,
  onPress,
  a11yLabel,
}: {
  icon: IconName;
  label: string;
  color: string;
  busy?: boolean;
  onPress: () => void;
  /** Read by screen readers; "<label> a note" when not given. */
  a11yLabel?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? `${label} a note`}
      style={({ pressed }) => [styles.capture, lift(t), { backgroundColor: t.surface, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
    >
      <View style={[styles.captureIcon, { backgroundColor: color }]}>
        {busy ? <ActivityIndicator size="small" color={t.onHero} /> : <Feather name={icon} size={20} color={t.onHero} />}
      </View>
      <Text style={[styles.captureLabel, { color: t.text }]}>{label}</Text>
    </Pressable>
  );
}

/** A note as a row in a grouped list: its kind in the subject's colour, title, when, and first line. */
export function NoteRow({
  note,
  subject,
  showSubject = true,
  onChanged,
}: {
  note: Note;
  subject: Subject | undefined;
  showSubject?: boolean;
  /** Reloads the list after the note is pinned or binned from its menu. */
  onChanged?: () => void;
}) {
  const t = useTheme();
  const icon: IconName = note.kind === 'lecture' ? 'mic' : note.kind === 'handwritten' ? 'pen-tool' : 'type';
  const text = preview(note);
  const color = subject?.color ?? t.muted;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/note/[id]', params: { id: note.id } })}
      onLongPress={() => noteMenu(note, onChanged)}
      accessibilityRole="button"
      accessibilityLabel={note.title || 'Untitled'}
      accessibilityHint="Long press for pin and delete"
      accessibilityActions={[{ name: 'longpress', label: 'Pin or delete' }]}
      onAccessibilityAction={() => noteMenu(note, onChanged)}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? t.surfaceStrong : 'transparent' }]}
    >
      <View style={[styles.rowIcon, { backgroundColor: tint(color, 0.14) }]}>
        <Feather name={icon} size={17} color={color} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.rowTop}>
          <Text style={[styles.rowTitle, { color: t.text }]} numberOfLines={1}>
            {note.title || 'Untitled'}
          </Text>
          <Text style={[styles.rowDate, { color: t.faint }]}>{shortDate(note.updatedAt)}</Text>
        </View>
        <Text style={[styles.rowSub, { color: t.muted }]} numberOfLines={1}>
          {showSubject && subject ? `${subject.name} · ` : ''}
          {text || 'Empty note'}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  capture: { flex: 1, alignItems: 'center', gap: 10, paddingVertical: 16, borderRadius: 20 },
  captureIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  captureLabel: { fontFamily: font.uiMedium, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 },
  rowIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  rowTitle: { flex: 1, fontFamily: font.display, fontSize: 17 },
  rowDate: { fontFamily: font.ui, fontSize: 12 },
  rowSub: { fontFamily: font.ui, fontSize: 14 },
});
