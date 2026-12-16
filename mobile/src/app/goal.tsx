import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { progress, Progress } from '../lib/data';
import { message } from '../lib/errors';
import { getGoal, getReminder, goalChoices, hourLabel, reminderHours, setGoal, setReminder } from '../lib/goal';
import { Chip } from '../ui/Buttons';
import { Card, GoalBar, WeekStrip } from '../ui/Desk';
import { Screen, TopBar } from '../ui/Screen';
import { Body, Label, Muted, Title } from '../ui/Text';
import { font, useTheme } from '../ui/theme';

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

  return (
    <Screen>
      <TopBar />
      <Title>Daily goal</Title>

      {prog && goal !== null && (
        <Card>
          <View style={styles.streakRow}>
            <View style={[styles.flame, { backgroundColor: prog.streak > 0 ? t.highlight : t.surfaceStrong }]}>
              <Feather name="zap" size={26} color={prog.streak > 0 ? t.sun : t.faint} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.streak, { color: t.text }]}>
                {prog.streak} day{prog.streak === 1 ? '' : 's'}
              </Text>
              <Muted style={{ fontSize: 14 }}>
                {prog.streak > 0 ? 'in a row with at least one review' : 'Review one card today to start a streak'}
              </Muted>
            </View>
          </View>
          <GoalBar done={prog.reviewedToday} goal={goal} />
          <Muted style={{ fontSize: 14 }}>
            {prog.reviewedToday} of {goal} cards today
          </Muted>
          <WeekStrip week={prog.week} goal={goal} />
        </Card>
      )}

      <View style={{ gap: 10 }}>
        <Label>Cards a day</Label>
        <View style={styles.chips}>
          {goalChoices.map((g) => (
            <Chip key={g} label={String(g)} on={goal === g} onPress={() => chooseGoal(g)} />
          ))}
        </View>
        <Muted style={{ fontSize: 14 }}>A small goal you keep beats a big one you skip. 20 takes about ten minutes.</Muted>
      </View>

      {Platform.OS !== 'web' && reminder !== undefined && (
        <View style={{ gap: 10 }}>
          <Label>Remind me</Label>
          <View style={styles.chips}>
            <Chip label="Off" on={reminder === null} onPress={() => chooseReminder(null)} />
            {reminderHours.map((h) => (
              <Chip key={h} label={hourLabel(h)} on={reminder === h} onPress={() => chooseReminder(h)} />
            ))}
          </View>
          <Body style={{ color: t.muted, fontSize: 14 }}>A daily nudge on this device to review your cards.</Body>
        </View>
      )}

      {error && <Muted style={{ color: t.danger }}>{error}</Muted>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  flame: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  streak: { fontFamily: font.display, fontSize: 26 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
