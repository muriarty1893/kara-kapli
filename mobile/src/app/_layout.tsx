import { Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold } from '@expo-google-fonts/barlow';
import { BarlowCondensed_600SemiBold, BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef, useState } from 'react';
import { bookPending } from '../lib/handwrittenReader';
import { AppState, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { startCloud } from '../lib/cloud';
import { registerPush } from '../lib/push';
import { getState, initOnce, useStore } from '../lib/store';
import { DialogHost, SnackHost } from '../ui/feedback';
import { LockScreen } from '../ui/LockScreen';
import { useTheme } from '../ui/theme';
import { Welcome } from '../ui/Welcome';

void SplashScreen.preventAutoHideAsync();

/** The tabs sit at the bottom of the stack, so Back from any screen ends on them. */
export const unstable_settings = { initialRouteName: '(tabs)' };

/** Locked on start when a PIN exists, and again after a minute in the background. */
const LOCK_AFTER_MS = 60_000;

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Barlow_400Regular,
    Barlow_500Medium,
    Barlow_600SemiBold,
    Barlow_700Bold,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
  });
  const s = useStore();
  const { c } = useTheme();
  const [locked, setLocked] = useState<boolean | null>(null);
  const hiddenAt = useRef(0);

  useEffect(() => {
    // Cloud tracking starts only after init(): its one-off upgrades must not be sent as changes.
    let stopCloud: (() => void) | undefined;
    let gone = false;
    void initOnce().then(() => {
      if (gone) return;
      stopCloud = startCloud();
      void registerPush();
    });
    return () => {
      gone = true;
      stopCloud?.();
    };
  }, []);

  useEffect(() => {
    if (s.ready && locked === null) setLocked(!!s.settings.pinHash);
  }, [s.ready]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.ground);
  }, [c.ground]);

  useEffect(() => {
    if (fontsLoaded && s.ready) void SplashScreen.hideAsync();
  }, [fontsLoaded, s.ready]);

  // Handwritten receipts sent while the reader could not run (no model and no internet the
  // first time) are read into the ledger once the app has settled.
  useEffect(() => {
    if (!s.ready) return;
    const t = setTimeout(() => void bookPending(), 4000);
    return () => clearTimeout(t);
  }, [s.ready]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') hiddenAt.current = Date.now();
      if (st === 'active' && hiddenAt.current && Date.now() - hiddenAt.current > LOCK_AFTER_MS && getState().settings.pinHash) setLocked(true);
    });
    return () => sub.remove();
  }, []);

  if (!fontsLoaded || !s.ready) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: c.ground }}>
        {!s.settings.onboarded ? (
          <Welcome />
        ) : (
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: c.ground },
              // A quick sideways slide for screens opened on top. The four main pages are tabs in
              // app/(tabs), which slide under a fixed navigation bar.
              animation: 'ios_from_right',
              gestureEnabled: true,
            }}
          />
        )}
        {s.settings.onboarded && s.settings.pinHash && locked && <LockScreen onUnlock={() => setLocked(false)} />}
        <SnackHost />
        <DialogHost />
      </View>
    </SafeAreaProvider>
  );
}
