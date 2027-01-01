import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

/**
 * Reminders made on the phone itself ("time to leave" before a pickup or a ticket time). They need no server and no
 * push account; offers and driver news by push come once the site has a device endpoint and the Expo account exists.
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function pushAllowed(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function askPush(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const r = await Notifications.requestPermissionsAsync();
  return r.granted;
}

/** One reminder per thing (`key`), replaced when the time changes; nothing is set for a time already past. */
export async function remindAt(key: string, at: Date, title: string, body: string): Promise<void> {
  if (!(await pushAllowed())) return;
  await Notifications.cancelScheduledNotificationAsync(key).catch(() => {});
  if (at.getTime() <= Date.now() + 60_000) return;
  await Notifications.scheduleNotificationAsync({
    identifier: key,
    content: { title, body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at },
  });
}

export async function forgetReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
}
