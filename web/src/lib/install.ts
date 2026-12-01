import { signal } from '@preact/signals';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Chrome on Android offers this; Safari on iPhone never does (there it is Paylaş → Ana Ekrana Ekle). */
export const installEvent = signal<BeforeInstallPromptEvent | null>(null);

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent.value = e as BeforeInstallPromptEvent;
});
window.addEventListener('appinstalled', () => {
  installEvent.value = null;
});

export async function promptInstall(): Promise<boolean> {
  const ev = installEvent.value;
  if (!ev) return false;
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  installEvent.value = null;
  return outcome === 'accepted';
}
