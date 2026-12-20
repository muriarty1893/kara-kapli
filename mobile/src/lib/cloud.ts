// The app's cloud instance, built from the real Google sign-in, secure store, files, db and store.
// All logic lives in cloudCore.ts (tested with fakes in cloud.test.ts).
import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import Constants from 'expo-constants';
import { documentDirectory, makeDirectoryAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { CloudError, createCloudApi } from './cloudApi';
import { CLOUD_TOKEN_KEY, makeCloud } from './cloudCore';
import type { CloudStatus } from './cloudCore';
import * as db from './db';
import * as store from './store';
import { currentBuild } from './update';

export type { CloudState, CloudStatus } from './cloudCore';
export { CloudUserError, isCancelled } from './cloudCore';
export type { DeviceInfo, RecoverShop } from './cloudApi';
export { CloudError } from './cloudApi';

const cfg = ((Constants.expoConfig?.extra as { cloud?: { apiUrl?: string; googleWebClientId?: string } } | undefined)?.cloud ?? {}) as {
  apiUrl?: string;
  googleWebClientId?: string;
};
const apiUrl = (cfg.apiUrl ?? '').replace(/\/+$/, '');
const webClientId = cfg.googleWebClientId ?? '';

/** False until app.json's extra.cloud is filled in (Task 9); the Bulut screen then says "not yet available". */
export const cloudAvailable = apiUrl !== '' && webClientId !== '';

const api = createCloudApi({
  baseUrl: apiUrl,
  appBuild: currentBuild(),
  fetch: (input, init) => fetch(input, init),
  deviceToken: () => SecureStore.getItemAsync(CLOUD_TOKEN_KEY),
});

let configured = false;

/** Google account picker → ID token. Cancelling rejects with CloudError(0, 'cancelled'); see isCancelled(). */
async function signIn(): Promise<string> {
  if (!configured) {
    GoogleSignin.configure({ webClientId });
    configured = true;
  }
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (res.type === 'cancelled') throw new CloudError(0, 'cancelled');
    const token = res.data.idToken;
    if (!token) throw new CloudError(0, 'google_failed');
    // The app never needs the Google session again (the device token is used), and signing out
    // shows the account picker next time.
    void GoogleSignin.signOut().catch(() => undefined);
    return token;
  } catch (e) {
    if (e instanceof CloudError) throw e;
    if (isErrorWithCode(e) && (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS)) throw new CloudError(0, 'cancelled');
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new CloudError(0, 'play_services');
    throw new CloudError(0, 'google_failed');
  }
}

function deviceLabel(): string {
  const c = Platform.constants as { Manufacturer?: string; Model?: string };
  const label = [c.Manufacturer, c.Model].filter(Boolean).join(' ').trim();
  return label || 'Telefon';
}

let enrolledHook: (() => void) | null = null;
/** push.ts registers for wake-ups through this, so cloud.ts never imports expo-notifications. */
export function setOnEnrolled(f: () => void) {
  enrolledHook = f;
}

const cloud = makeCloud({
  api,
  signIn,
  deviceLabel,
  secure: {
    get: (k) => SecureStore.getItemAsync(k),
    set: (k, v) => SecureStore.setItemAsync(k, v),
    remove: (k) => SecureStore.deleteItemAsync(k),
  },
  files: {
    documentDir: documentDirectory,
    async writeText(path, text) {
      await makeDirectoryAsync(path.slice(0, path.lastIndexOf('/') + 1), { intermediates: true });
      await writeAsStringAsync(path, text);
    },
  },
  db,
  store,
  appState: AppState,
  onEnrolled: () => enrolledHook?.(),
});

export const getCloudStatus = cloud.getStatus;
export const startCloud = cloud.startCloud;
export const syncFromPing = cloud.syncFromPing;
export const sendPushToken = cloud.sendPushToken;
export const createShop = cloud.createShop;
export const joinShop = cloud.joinShop;
export const recoverShop = cloud.recoverShop;
export const cancelRecover = cloud.cancelRecover;
export const leaveCloud = cloud.leaveCloud;
export const deleteCloudData = cloud.deleteCloudData;
export const forgetPinAndWipe = cloud.forgetPinAndWipe;
export const requestSync = cloud.requestSync;
export const syncNow = cloud.syncNow;

/** For the Bulut screen (Task 7): new invite code, the shop's phones, removing one. */
export const invite = () => api.invite();
export const devices = () => api.devices();
export const removeDevice = (id: string) => api.removeDevice(id);

export function useCloudStatus(): CloudStatus {
  return useSyncExternalStore(cloud.subscribe, cloud.getStatus, cloud.getStatus);
}
