import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { progress, Progress } from '../lib/data';
import { message } from '../lib/errors';
import { getGoal, getReminder, goalChoices, hourLabel, reminderHours, setGoal, setReminder } from '../lib/goal';
import type { IconName } from '../ui/Buttons';
import { HeroCard, Ring, WeekDots } from '../ui/Desk';
import { Screen, TopBar } from '../ui/Screen';
import { Label, Muted, Title } from '../ui/Text';
import { font, lift, tint, useTheme } from '../ui/theme';

/** The daily goal, the streak, and the review reminder. */
export default function GoalScreen() {
  const t = useTheme();
  const [goal, setGoalState] = useState<number | null>(null);
  const [reminder, setReminderState] = useState<number | null | undefined>(undefined);
  const [prog, setProg] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([getGoal(), getReminder(), progress()])
      .then(([g, r, p]) => {
        setGoalState(g);
        setReminderState(r);
        setProg(p);
      })
      .catch((err) => setError(message(err)));
  }, []);

  const chooseGoal = async (g: number) => {
    const before = goal;
    setGoalState(g);
    setError(null);
    try {
      await setGoal(g);
    } catch (err) {
      setGoalState(before);
      setError(message(err));
    }
  };

  const chooseReminder = async (h: number | null) => {
    const before = reminder;
    setReminderState(h);
    setError(null);
    try {
      if (!(await setReminder(h))) {
        setReminderState(null);
        setError('Qono isn’t allowed to send notifications. Turn them on for Qono in Settings.');
      }
    } catch (err) {
      setReminderState(before);
      setError(message(err));
    }
  };

  const ink = t.onHero;
  const dim = tint(ink, 0.82);

  return (
    <Screen>
      <TopBar />
      <View style={{ gap: 6 }}>
        <Title>Daily goal</Title>
        <Muted>A little every day is how things stick.</Muted>
      </View>

      {prog && goal !== null && (
        <HeroCard>
          <View style={styles.heroTop}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.eyebrow, { color: dim }]}>STREAK</Text>
              <View style={styles.streakLine}>
                <Text style={[styles.streakNum, { color: ink }]}>{prog.streak}</Text>
                <Text style={[styles.streakUnit, { color: ink }]}>{prog.streak === 1 ? 'day' : 'days'}</Text>
              </View>
              <Text style={[styles.heroSub, { color: dim }]}>
                {prog.streak > 0 ? 'in a row. Keep it going!' : 'Review one card today to start one.'}
              </Text>
            </View>
            <Ring share={goal > 0 ? prog.reviewedToday / goal : 0} color={ink} track={tint(ink, 0.28)} size={96} stroke={9}>
              <Text style={[styles.ringNum, { color: ink }]}>{prog.reviewedToday}</Text>
              <Text style={[styles.ringOf, { color: dim }]}>of {goal}</Text>
            </Ring>
          </View>
          <WeekDots week={prog.week} goal={goal} />
        </HeroCard>
      )}

      <View style={{ gap: 12 }}>
        <Label>Cards a day</Label>
        <View style={styles.goals}>
          {goalChoices.map((g) => {
            const on = goal === g;
            return (
              <Pressable
                key={g}
                onPress={() => chooseGoal(g)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${g} cards a day, about ${minutes(g)}`}
                style={({ pressed }) => [
                  styles.goal,
                  on ? { backgroundColor: t.coral } : [lift(t), { backgroundColor: t.surface }],
                  { transform: [{ scale: pressed ? 0.95 : 1 }] },
                ]}
              >
                <Text style={[styles.goalNum, { color: on ? t.onHero : t.text }]}>{g}</Text>
                <Text style={[styles.goalTime, { color: on ? tint(t.onHero, 0.85) : t.muted }]}>{minutes(g)}</Text>
              </Pressable>
            );
          })}
        </View>
        <Muted style={{ fontSize: 14 }}>A small goal you keep beats a big one you skip.</Muted>
      </View>

      {Platform.OS !== 'web' && reminder !== undefined && (
        <View style={{ gap: 12 }}>
          <Label>Remind me</Label>
          <View style={[styles.list, lift(t), { backgroundColor: t.surface }]}>
            <Reminder icon="bell-off" color={t.faint} label="Off" sub="No reminders" on={reminder === null} onPress={() => chooseReminder(null)} first />
            {reminderHours.map((h) => {
              const look = hourLook(h, t);
              return (
                <Reminder
                  key={h}
                  icon={look.icon}
                  color={look.color}
                  label={hourLabel(h)}
                  sub={look.sub}
                  on={reminder === h}
                  onPress={() => chooseReminder(h)}
                />
              );
            })}
          </View>
          <Muted style={{ fontSize: 14 }}>A daily nudge on this device to review your cards.</Muted>
        </View>
      )}

      {error && (
        <View style={[styles.error, { backgroundColor: t.dangerSoft }]}>
          <Feather name="alert-circle" size={16} color={t.danger} />
          <Text style={[styles.errorText, { color: t.danger }]}>{error}</Text>
        </View>
      )}
    </Screen>
  );
}

/** Roughly how long a goal takes: two cards a minute. */
function minutes(cards: number): string {
  const m = Math.max(1, Math.round(cards / 2));
  return m >= 60 ? `~${Math.round(m / 60)} hr` : `~${m} min`;
}

/** The time of day a reminder comes, as an icon, colour and word. */
function hourLook(h: number, t: ReturnType<typeof useTheme>): { icon: IconName; color: string; sub: string } {
  if (h < 11) return { icon: 'sunrise', color: t.sun, sub: 'Morning' };
  if (h < 15) return { icon: 'sun', color: t.coral, sub: 'Midday' };
  if (h < 19) return { icon: 'sunset', color: t.sky, sub: 'After class' };
  return { icon: 'moon', color: t.navy, sub: 'Evening' };
}

function Reminder({
  icon,
  color,
  label,
  sub,
  on,
  onPress,
  first,
}: {
  icon: IconName;
  color: string;
  label: string;
  sub: string;
  on: boolean;
  onPress: () => void;
  first?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={`${label}, ${sub}`}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line },
        { backgroundColor: pressed ? t.surfaceStrong : 'transparent' },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: tint(color, 0.16) }]}>
        <Feather name={icon} size={17} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: t.text }]}>{label}</Text>
        <Text style={[styles.rowSub, { color: t.muted }]}>{sub}</Text>
      </View>
      <Feather name={on ? 'check-circle' : 'circle'} size={21} color={on ? t.leaf : t.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  eyebrow: { fontFamily: font.uiBold, fontSize: 11, letterSpacing: 1.6 },
  streakLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  streakNum: { fontFamily: font.display, fontSize: 52, lineHeight: 58 },
  streakUnit: { fontFamily: font.display, fontSize: 22 },
  heroSub: { fontFamily: font.uiMedium, fontSize: 14 },
  ringNum: { fontFamily: font.display, fontSize: 28, lineHeight: 32 },
  ringOf: { fontFamily: font.uiMedium, fontSize: 11 },
  goals: { flexDirection: 'row', gap: 8 },
  goal: { flex: 1, alignItems: 'center', gap: 2, borderRadius: 18, paddingVertical: 14 },
  goalNum: { fontFamily: font.display, fontSize: 22 },
  goalTime: { fontFamily: font.uiMedium, fontSize: 11 },
  list: { borderRadius: 22, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  rowIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: font.uiBold, fontSize: 16 },
  rowSub: { fontFamily: font.ui, fontSize: 13 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  errorText: { flex: 1, fontFamily: font.uiMedium, fontSize: 14 },
});
