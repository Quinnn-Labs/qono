// The study desk's furniture: cards that sit on the desk, notebook covers
// for subjects, and the daily goal's progress bar.

import { ReactNode } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Canvas, Path, Skia } from '@shopify/react-native-skia';

import type { IconName } from './Buttons';
import { font, lift, tint, useTheme } from './theme';

/** A card on the desk. Pressable when given onPress. */
export function Card({
  children,
  onPress,
  label,
  style,
  color,
}: {
  children: ReactNode;
  onPress?: () => void;
  /** Read by screen readers when the card is pressable. */
  label?: string;
  style?: StyleProp<ViewStyle>;
  /** Fills the card with a subject's soft wash. */
  color?: string;
}) {
  const t = useTheme();
  const look = [styles.card, lift(t), { backgroundColor: color ? tint(color, 0.14) : t.surface }];
  if (!onPress) return <View style={[look, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [look, { transform: [{ scale: pressed ? 0.985 : 1 }], opacity: pressed ? 0.92 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}

/** A section's title on the desk, with an optional action on the right. */
export function Section({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.section}>
      <Text style={[styles.sectionTitle, { color: t.text }]} accessibilityRole="header">
        {title}
      </Text>
      {action && onAction && (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <Text style={[styles.sectionAction, { color: t.muted }]}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

/**
 * A subject as a cloth-bound notebook: a coloured cover, a darker spine, an
 * elastic band, and a paper label with its name.
 */
export function Notebook({
  name,
  color,
  count,
  onPress,
  width = 132,
}: {
  name: string;
  color: string;
  count?: string;
  onPress: () => void;
  width?: number;
}) {
  const t = useTheme();
  const height = Math.round(width * 1.32);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}${count ? `, ${count}` : ''}`}
      style={({ pressed }) => [
        styles.book,
        lift(t, 2),
        { width, height, backgroundColor: color, transform: [{ rotate: pressed ? '-1deg' : '0deg' }, { scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <View style={[styles.spine, { backgroundColor: 'rgba(0,0,0,0.18)' }]} />
      <View style={[styles.band, { backgroundColor: 'rgba(0,0,0,0.22)' }]} />
      <View style={[styles.label, { backgroundColor: '#FBF6EC' }]}>
        <Text style={styles.labelText} numberOfLines={2}>
          {name}
        </Text>
        {count && <Text style={styles.labelCount}>{count}</Text>}
      </View>
    </Pressable>
  );
}

/** An empty notebook slot: makes a new subject. */
export function NewNotebook({ onPress, width = 132 }: { onPress: () => void; width?: number }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="New subject"
      style={({ pressed }) => [
        styles.book,
        styles.newBook,
        { width, height: Math.round(width * 1.32), borderColor: t.faint, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Feather name="plus" size={26} color={t.muted} />
      <Text style={[styles.newBookText, { color: t.muted }]}>New subject</Text>
    </Pressable>
  );
}

/** Today's progress towards the daily goal. */
export function GoalBar({ done, goal }: { done: number; goal: number }) {
  const t = useTheme();
  const share = goal > 0 ? Math.min(1, done / goal) : 0;
  return (
    <View
      style={[styles.track, { backgroundColor: t.surfaceStrong }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: goal, now: Math.min(done, goal) }}
    >
      <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: share >= 1 ? t.leaf : t.sun }]} />
    </View>
  );
}

/** The last seven days as small bars: a reviewing habit at a glance. */
export function WeekStrip({ week, goal }: { week: { day: Date; count: number }[]; goal: number }) {
  const t = useTheme();
  return (
    <View style={styles.week}>
      {week.map(({ day, count }, i) => {
        const share = goal > 0 ? Math.min(1, count / goal) : 0;
        const today = i === week.length - 1;
        return (
          <View key={i} style={styles.weekDay} accessibilityLabel={`${day.toLocaleDateString(undefined, { weekday: 'long' })}: ${count} cards`}>
            <View style={[styles.weekTrack, { backgroundColor: t.surfaceStrong }]}>
              <View
                style={{
                  height: `${Math.max(count > 0 ? 12 : 0, share * 100)}%`,
                  backgroundColor: share >= 1 ? t.leaf : t.sun,
                  borderRadius: 4,
                }}
              />
            </View>
            <Text style={[styles.weekLabel, { color: today ? t.text : t.faint, fontFamily: today ? font.uiBold : font.ui }]}>
              {day.toLocaleDateString(undefined, { weekday: 'narrow' })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** A small quick action: an icon in a soft square, with a word under it. */
export function QuickAction({ icon, label, onPress, color }: { icon: IconName; label: string; onPress: () => void; color: string }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.quick, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.quickIcon, { backgroundColor: tint(color, 0.16) }]}>
        <Feather name={icon} size={22} color={color} />
      </View>
      <Text style={[styles.quickLabel, { color: t.text }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A progress ring: a soft track and an arc for the share done, drawn
 * clockwise from twelve o'clock. Children sit in its middle.
 */
export function Ring({
  share,
  size = 92,
  stroke = 8,
  color,
  track,
  children,
}: {
  share: number;
  size?: number;
  stroke?: number;
  color: string;
  track: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  // Paths are immutable in this Skia: build them with a PathBuilder.
  const circle = Skia.PathBuilder.Make().addCircle(size / 2, size / 2, r).build();
  // Start the arc at twelve o'clock rather than three.
  const arc = Skia.PathBuilder.Make()
    .addArc({ x: stroke / 2, y: stroke / 2, width: size - stroke, height: size - stroke }, -90, 359.99)
    .build();
  const end = Math.max(0, Math.min(1, share));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Path path={circle} color={track} style="stroke" strokeWidth={stroke} />
        {end > 0 && <Path path={arc} color={color} style="stroke" strokeWidth={stroke} strokeCap="round" start={0} end={end} />}
      </Canvas>
      {children}
    </View>
  );
}

/** A grouped list on the desk: one card, rows split by hairlines. */
export function List({ children }: { children: ReactNode[] }) {
  const t = useTheme();
  const rows = children.filter(Boolean);
  return (
    <View style={[styles.list, lift(t), { backgroundColor: t.surface }]}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 && <View style={[styles.hair, { backgroundColor: t.line }]} />}
          {row}
        </View>
      ))}
    </View>
  );
}

/** A small uppercase heading above a group, with an optional action on the right. */
export function Eyebrow({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.eyebrow}>
      <Text style={[styles.eyebrowText, { color: t.muted }]} accessibilityRole="header">
        {title}
      </Text>
      {action && onAction && (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" style={styles.eyebrowAction}>
          <Text style={[styles.sectionAction, { color: t.text }]}>{action}</Text>
          <Feather name="chevron-right" size={15} color={t.text} />
        </Pressable>
      )}
    </View>
  );
}

/** When a note last changed: the time today, the weekday this week, else the date. */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const days = (now.getTime() - d.getTime()) / 86_400_000;
  if (days < 6) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const styles = StyleSheet.create({
  list: { borderRadius: 22, overflow: 'hidden' },
  hair: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
  eyebrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: -6 },
  eyebrowText: { fontFamily: font.uiBold, fontSize: 12, letterSpacing: 1.4, textTransform: 'uppercase' },
  eyebrowAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  card: { borderRadius: 22, padding: 18, gap: 10 },
  section: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 6 },
  sectionTitle: { fontFamily: font.display, fontSize: 22 },
  sectionAction: { fontFamily: font.uiMedium, fontSize: 14 },
  quick: { alignItems: 'center', gap: 8, flex: 1 },
  quickIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: font.uiMedium, fontSize: 13 },
  book: { borderTopRightRadius: 12, borderBottomRightRadius: 12, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, overflow: 'hidden' },
  spine: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 12 },
  band: { position: 'absolute', right: 18, top: 0, bottom: 0, width: 5 },
  label: { position: 'absolute', left: 22, right: 30, top: '28%', borderRadius: 6, paddingVertical: 10, paddingHorizontal: 10, gap: 4 },
  labelText: { fontFamily: font.display, fontSize: 15, lineHeight: 19, color: '#2B2520' },
  labelCount: { fontFamily: font.ui, fontSize: 11, color: '#7A6D60' },
  newBook: { borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 12 },
  newBookText: { fontFamily: font.uiMedium, fontSize: 13 },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5 },
  week: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  weekDay: { flex: 1, alignItems: 'center', gap: 6 },
  weekTrack: { width: '100%', maxWidth: 26, height: 44, borderRadius: 6, justifyContent: 'flex-end', overflow: 'hidden' },
  weekLabel: { fontSize: 12 },
});
