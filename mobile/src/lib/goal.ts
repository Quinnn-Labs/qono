// The daily goal and review reminders.
//
// The goal (cards to review a day) is in the preferences table, so it
// follows the learner between devices. Reminders are local notifications
// scheduled on each device, so their time is kept on the device.

import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { device } from './device';
import { interlude } from './interlude';

export const goalChoices = [10, 20, 30, 50, 100];
export const DEFAULT_GOAL = 20;

/** How many cards the learner means to review a day. */
export async function getGoal(): Promise<number> {
  const [row] = await interlude.table('preferences').list({ limit: 1 });
  const goal = row?.daily_goal;
  return typeof goal === 'number' && goal > 0 ? goal : DEFAULT_GOAL;
}

/** Saves the goal: updates the learner's row, or makes it the first time. */
export async function setGoal(goal: number): Promise<void> {
  const me = interlude.auth.user;
  if (!me) throw new Error('Sign in first.');
  const [row] = await interlude.table('preferences').list({ limit: 1 });
  if (row) {
    await interlude.table('preferences').update(String(row.id), { daily_goal: goal });
  } else {
    await interlude.table('preferences').insert({ owner_id: me.id, daily_goal: goal });
  }
}

// ---- Reminders ----

const REMINDER_KEY = 'qono.reminder_hour';

/** Hours a reminder can be set for, in the device's time. */
export const reminderHours = [8, 12, 17, 20];

export function hourLabel(h: number): string {
  const d = new Date();
  d.setHours(h, 0, 0, 0);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** The hour of the daily reminder, or null when reminders are off. */
export async function getReminder(): Promise<number | null> {
  if (Platform.OS === 'web') return null;
  const v = await device.get(REMINDER_KEY);
  const h = v === null ? NaN : Number(v);
  return Number.isInteger(h) && h >= 0 && h < 24 ? h : null;
}

/**
 * Sets the daily reminder for an hour, or turns it off with null. Asks for
 * permission to notify first; returns false if the learner says no.
 */
export async function setReminder(hour: number | null): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (hour === null) {
    await device.remove(REMINDER_KEY);
    return true;
  }
  const perm = await Notifications.getPermissionsAsync();
  const granted = perm.granted || (perm.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
  if (!granted) {
    await device.remove(REMINDER_KEY);
    return false;
  }
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Time to review', body: 'A few minutes with your cards keeps your streak going.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute: 0 },
  });
  await device.set(REMINDER_KEY, String(hour));
  return true;
}
