import * as Application from 'expo-application';
import { cacheDirectory, createDownloadResumable, deleteAsync, getContentUriAsync, getInfoAsync } from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

/*
 * Self-updating without app stores. Each release is published on GitHub as tag
 * "build-<versionCode>" with the APK attached (see scripts/release.sh). The app asks GitHub
 * for the latest release, and if its number is higher, downloads the APK and hands it to
 * Android's installer. Android always asks the user to confirm; nothing installs silently.
 * The version check itself sends no ledger data. Ledger data leaves the phone only when the
 * user has turned on the optional "Bulut yedek" cloud sync (see src/lib/cloud.ts).
 */

export const UPDATE_REPO = 'muriarty1893/kara-kapli';
const LATEST = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;

export interface AvailableUpdate {
  build: number;
  version: string;
  notes: string;
  apkUrl: string;
  sizeMb: number;
  sizeBytes: number;
}

export const currentBuild = () => Number(Application.nativeBuildVersion ?? 0) || 0;
export const currentVersion = () => Application.nativeApplicationVersion ?? '?';

/** Reads a release from the GitHub API. Exported for tests. */
export function parseRelease(json: unknown): AvailableUpdate | null {
  if (typeof json !== 'object' || json === null) return null;
  const r = json as { tag_name?: unknown; name?: unknown; body?: unknown; assets?: unknown };
  const m = typeof r.tag_name === 'string' ? /^build-(\d+)$/.exec(r.tag_name) : null;
  if (!m || !Array.isArray(r.assets)) return null;
  const apk = (r.assets as { name?: unknown; browser_download_url?: unknown; size?: unknown }[]).find(
    (a) => typeof a.name === 'string' && a.name.endsWith('.apk') && typeof a.browser_download_url === 'string',
  );
  if (!apk || !(apk.browser_download_url as string).startsWith('https://github.com/')) return null;
  return {
    build: Number(m[1]),
    version: typeof r.name === 'string' && r.name ? r.name : `Sürüm ${m[1]}`,
    notes: typeof r.body === 'string' ? r.body.trim() : '',
    apkUrl: apk.browser_download_url as string,
    sizeMb: typeof apk.size === 'number' ? Math.round(apk.size / 1e6) : 0,
    sizeBytes: typeof apk.size === 'number' ? apk.size : 0,
  };
}

/** The newer release, or null when up to date, offline, or not on Android. */
export async function checkForUpdate(timeoutMs = 8000): Promise<AvailableUpdate | null> {
  if (Platform.OS !== 'android') return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(LATEST, { headers: { Accept: 'application/vnd.github+json' }, signal: ctrl.signal });
    if (!res.ok) return null;
    const u = parseRelease(await res.json());
    return u && u.build > currentBuild() ? u : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Downloads the APK, reporting progress 0–1, then opens Android's installer. */
export async function downloadAndInstall(u: AvailableUpdate, onProgress: (p: number) => void): Promise<void> {
  const file = `${cacheDirectory}kara-kapli-${u.build}.apk`;
  // A complete earlier download (e.g. before he allowed installs from this app) is reused.
  const info = await getInfoAsync(file);
  if (!(info.exists && u.sizeBytes > 0 && info.size === u.sizeBytes)) {
    await deleteAsync(file, { idempotent: true });
    const dl = createDownloadResumable(u.apkUrl, file, {}, (p) => {
      if (p.totalBytesExpectedToWrite > 0) onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
    });
    const res = await dl.downloadAsync();
    if (!res || res.status !== 200) throw new Error('download failed');
  }
  onProgress(1);
  const uri = await getContentUriAsync(file);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: uri,
    type: 'application/vnd.android.package-archive',
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
  });
}
