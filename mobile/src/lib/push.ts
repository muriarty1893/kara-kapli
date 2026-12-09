// Wake-ups from the server: when another phone in the shop pushes, FCM delivers a data-only message
// ({t: 'sync'}, no ledger data) and this phone syncs at once, open, in the background or closed.
// The only file that imports expo-notifications. Loaded first from index.ts, so the task exists when Android
// starts the app's JS headless (no screen) to deliver a message.
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { cloudAvailable, sendPushToken, setOnEnrolled, syncFromPing } from './cloud';
import { getMeta } from './db';
import { initOnce } from './store';

export const SYNC_TASK = 'kk-sync-ping';
const TASK_LIMIT_MS = 25_000;

function within(p: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    p.catch(() => undefined).finally(() => {
      clearTimeout(t);
      resolve();
    });
  });
}

// Runs for every message, foreground or not. A tapped notification is not ours: the app shows none.
TaskManager.defineTask<Notifications.NotificationTaskPayload>(SYNC_TASK, async ({ data }) => {
  if (!data || 'actionIdentifier' in data) return;
  await within(
    initOnce().then(() => syncFromPing()),
    TASK_LIMIT_MS,
  );
});

// Nothing this app receives is ever shown.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

let tokenListener: { remove(): void } | null = null;

/**
 * Registers the wake-up task and sends this phone's FCM token to the server. Safe to call often; never rejects.
 * Without Play Services, or with any failure, the phone simply keeps polling.
 */
export async function registerPush(): Promise<void> {
  if (Platform.OS !== 'android' || !cloudAvailable) return;
  try {
    // Phones that never turned the cloud on never touch FCM.
    if (!(await getMeta('cloud'))) return;
    // Android 13+ needs a channel before it hands out a token. MIN: silent, never shown.
    await Notifications.setNotificationChannelAsync('sync', { name: 'Eşitleme', importance: AndroidImportance.MIN });
    if (!(await TaskManager.isTaskRegisteredAsync(SYNC_TASK))) await Notifications.registerTaskAsync(SYNC_TASK);
    tokenListener ??= Notifications.addPushTokenListener((t) => void sendPushToken(String(t.data)));
    const t = await Notifications.getDevicePushTokenAsync();
    await sendPushToken(String(t.data));
  } catch {
    // no FCM on this phone: polling covers it
  }
}

setOnEnrolled(() => void registerPush());
