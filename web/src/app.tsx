import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { ChartColumn, House, List, Plus, Users } from 'lucide-preact';
import { ConfirmHost, ICON, Link, ToastHost } from './components/ui';
import { route } from './lib/router';
import { ready, settings } from './lib/store';
import { Home } from './screens/Home';
import { Records } from './screens/Records';
import { AddChooser, EntryForm } from './screens/EntryForm';
import { Parties, PartyDetail, PartyForm } from './screens/Parties';
import { ChequeForm, Cheques } from './screens/Cheques';
import { Reports } from './screens/Reports';
import { Categories, KdvCalc, PinSetup, SettingsScreen } from './screens/Settings';
import { Welcome } from './screens/Welcome';
import { LockScreen } from './screens/Lock';

/** Locked on start when a PIN exists, and again after a minute in the background. */
export const locked = signal(false);
const LOCK_AFTER_MS = 60_000;

type Tab = 'home' | 'records' | 'add' | 'parties' | 'reports';

function TabBar(props: { current: Tab | null }) {
  const tab = (id: Tab, to: string, label: string, Icon: typeof House, extra = '') => (
    <Link to={to} class={`tab ${extra}`} aria-current={props.current === id ? 'page' : undefined}>
      <span class="tab__icon">
        <Icon {...ICON} size={id === 'add' ? 30 : 24} aria-hidden="true" />
      </span>
      <span>{label}</span>
    </Link>
  );
  return (
    <nav class="tabbar on-cobalt" aria-label="Ana bölümler">
      {tab('home', '/', 'Ana sayfa', House)}
      {tab('records', '/hareketler', 'Hareketler', List)}
      {tab('add', '/ekle', 'Ekle', Plus, 'tab--add')}
      {tab('parties', '/kisiler', 'Kişiler', Users)}
      {tab('reports', '/raporlar', 'Raporlar', ChartColumn)}
    </nav>
  );
}

function resolve(path: string[], q: URLSearchParams): { view: preact.JSX.Element; tab: Tab | null; form?: boolean } {
  const [a, b, c] = path;
  switch (a) {
    case undefined:
      return { view: <Home />, tab: 'home' };
    case 'hareketler':
      return { view: <Records />, tab: 'records' };
    case 'ekle':
      if (b) return { view: <EntryForm key={'new' + b} type={b} partyId={q.get('kisi')} />, tab: null, form: true };
      return { view: <AddChooser />, tab: 'add' };
    case 'kayit':
      return { view: <EntryForm key={b} id={b} />, tab: null, form: true };
    case 'kisiler':
      return { view: <Parties />, tab: 'parties' };
    case 'kisi':
      if (b === 'yeni') return { view: <PartyForm key="new" kind={q.get('tur')} />, tab: null, form: true };
      if (c === 'duzenle') return { view: <PartyForm key={b} id={b} />, tab: null, form: true };
      return { view: <PartyDetail key={b} id={b} />, tab: 'parties' };
    case 'cekler':
      return { view: <Cheques />, tab: 'home' };
    case 'cek':
      return { view: <ChequeForm key={b} id={b === 'yeni' ? undefined : b} partyId={q.get('kisi')} />, tab: null, form: true };
    case 'raporlar':
      return { view: <Reports />, tab: 'reports' };
    case 'ayarlar':
      if (b === 'kategoriler') return { view: <Categories />, tab: null };
      if (b === 'sifre') return { view: <PinSetup />, tab: null };
      return { view: <SettingsScreen />, tab: null };
    case 'kdv':
      return { view: <KdvCalc />, tab: null };
    default:
      return { view: <Home />, tab: 'home' };
  }
}

export function App() {
  const s = settings.value;

  useEffect(() => {
    document.documentElement.dataset.size = s.textSize;
  }, [s.textSize]);

  useEffect(() => {
    if (!s.pinHash) return;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS) locked.value = true;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [s.pinHash]);

  if (!ready.value) return null;
  const hosts = (high: boolean) => (
    <>
      <ToastHost high={high} />
      <ConfirmHost />
    </>
  );
  if (!s.onboarded) return <>{<Welcome />}{hosts(true)}</>;
  if (s.pinHash && locked.value) return <>{<LockScreen onUnlock={() => (locked.value = false)} />}{hosts(true)}</>;

  const { path, query } = route.value;
  const { view, tab, form } = resolve(path, query);
  const showTabs = !form && path[0] !== 'ayarlar' && path[0] !== 'kdv';

  return (
    <>
      <div class={`app ${showTabs ? 'app--tabs' : ''} ${form ? 'app--form' : ''}`}>{view}</div>
      {showTabs && <TabBar current={tab} />}
      {hosts(!showTabs)}
    </>
  );
}
