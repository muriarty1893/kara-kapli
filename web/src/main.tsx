import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import './styles/fonts.css';
import './styles/app.css';
import './lib/install';
import { App, locked } from './app';
import { activeCategories, addData, init, settings, today, updateSettings } from './lib/store';

registerSW({ immediate: true });

init().then(async () => {
  // "?ornek" opens a fresh install straight into example mode (a link for showing the app to someone).
  // It does nothing once a ledger exists, so it can never touch real records.
  if (new URLSearchParams(location.search).has('ornek') && !settings.value.onboarded) {
    const { buildDemo } = await import('./lib/demo');
    await addData(buildDemo(today.value, activeCategories.value));
    await updateSettings({ onboarded: true });
  }
  if (new URLSearchParams(location.search).has('ornek')) history.replaceState(null, '', '/' + location.hash);
  if (settings.value.pinHash) locked.value = true;
  render(<App />, document.getElementById('app')!);
});
