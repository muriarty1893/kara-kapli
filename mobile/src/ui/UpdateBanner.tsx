import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { checkForUpdate, downloadAndInstall, type AvailableUpdate } from '../lib/update';
import { Banner, Btn } from './components';
import { confirmDialog, toast } from './feedback';

type UpdateState = { update: AvailableUpdate | null; progress: number | null; checkedAt: number };

let st: UpdateState = { update: null, progress: null, checkedAt: 0 };
const subs = new Set<() => void>();
const set = (p: Partial<UpdateState>) => {
  st = { ...st, ...p };
  subs.forEach((f) => f());
};
const useUpdateState = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => st,
  );

const RECHECK_MS = 6 * 3600_000;

/** Checks GitHub for a newer build. `manual` reports the result even when there is none. */
export async function refreshUpdate(manual = false) {
  const u = await checkForUpdate();
  set({ update: u, checkedAt: Date.now() });
  if (manual) toast(u ? `${u.version} hazır.` : 'Uygulama güncel.');
  return u;
}

export async function installUpdate(u: AvailableUpdate) {
  if (st.progress !== null) return;
  const ok = await confirmDialog({
    title: `${u.version} yüklensin mi?`,
    // A plain string: the dialog gives it the theme's text colour (a bare <Text> stayed black in dark mode).
    body:
      (u.notes ? `${u.notes}\n\n` : '') +
      (u.sizeMb ? `İndirme yaklaşık ${u.sizeMb} MB. ` : '') +
      'Kayıtlarınız silinmez. İndirince telefon “Yükle” diye soracak; ilk seferde “Bu kaynağa izin ver” demeniz gerekebilir.',
    confirm: 'İndir ve yükle',
  });
  if (!ok) return;
  set({ progress: 0 });
  try {
    await downloadAndInstall(u, (p) => set({ progress: p }));
  } catch {
    toast('Güncelleme indirilemedi. İnternet bağlantısını kontrol edip tekrar deneyin.', undefined, 7000);
  } finally {
    set({ progress: null });
  }
}

/** Checks on start and when the app comes back after a while; shows a banner when a new build exists. */
export function UpdateBanner() {
  const s = useUpdateState();
  useEffect(() => {
    if (Date.now() - st.checkedAt > RECHECK_MS) void refreshUpdate();
    const sub = AppState.addEventListener('change', (a) => {
      if (a === 'active' && Date.now() - st.checkedAt > RECHECK_MS) void refreshUpdate();
    });
    return () => sub.remove();
  }, []);
  if (!s.update) return null;
  const downloading = s.progress !== null;
  return (
    <Banner
      icon="cellphone-arrow-down"
      text={downloading ? `İndiriliyor… %${Math.round((s.progress ?? 0) * 100)}` : `Yeni sürüm hazır: ${s.update.version.replace(/^Sürüm\s*/, '')}`}
      action={<Btn label="Güncelle" variant="outline" compact disabled={downloading} onPress={() => void installUpdate(s.update!)} />}
    />
  );
}

export const useAvailableUpdate = () => useUpdateState();
