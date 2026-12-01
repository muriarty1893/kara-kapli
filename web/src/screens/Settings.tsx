import { useRef, useState } from 'preact/hooks';
import { Calculator, ChevronRight, Download, FileSpreadsheet, Lock, Smartphone, Tags, Trash2, Upload } from 'lucide-preact';
import { AmountField, confirmDialog, Field, ICON, Link, Section, Seg, toast, TopBar } from '../components/ui';
import { entriesToCsv, makeBackup, shareOrDownload } from '../lib/backup';
import { restoreFromFile } from './restore';
import { todayISO } from '../lib/dates';
import { installEvent, isIOS, isStandalone, promptInstall } from '../lib/install';
import { formatTL, kdvOfGross, kdvOfNet } from '../lib/money';
import { back } from '../lib/router';
import { hashPin, newSalt } from '../lib/pin';
import {
  activeCategories,
  categoryById,
  entries,
  hasDemo,
  partyById,
  removeCategory,
  removeDemo,
  saveCategory,
  settings,
  snapshot,
  updateSettings,
  wipeEverything,
} from '../lib/store';
import type { CategoryKind, Kurus, TextSize } from '../lib/types';

const DAY = 86_400_000;

export function SettingsScreen() {
  const s = settings.value;
  const [name, setName] = useState(s.businessName);
  const fileRef = useRef<HTMLInputElement>(null);
  const days = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / DAY) : null;

  const backup = async () => {
    const data = makeBackup(snapshot(), s.businessName);
    const file = new File([JSON.stringify(data)], `kara-kapli-yedek-${todayISO()}.json`, { type: 'application/json' });
    const r = await shareOrDownload(file);
    if (r === 'cancelled') return;
    await updateSettings({ lastBackupAt: Date.now() });
    toast(r === 'shared' ? 'Yedek paylaşıldı. Güvenli bir yere kaydedin.' : 'Yedek dosyası indirildi.');
  };

  const restore = async (file: File) => {
    const before = settings.value.businessName;
    if (await restoreFromFile(file, true)) setName(settings.value.businessName || before);
  };

  return (
    <>
      <TopBar title="Ayarlar" backTo="/" />
      <div class="page">
        <Section id="isletme" title="Dükkân">
          <form
            class="form"
            onSubmit={async (e) => {
              e.preventDefault();
              await updateSettings({ businessName: name.trim() });
              toast('Dükkân adı kaydedildi.');
            }}
          >
            <Field label="Dükkânın adı" for="bname">
              <div style={{ display: 'flex', gap: 'var(--s2)' }}>
                <input id="bname" class="input" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
                <button type="submit" class="btn btn--secondary" disabled={name.trim() === s.businessName}>
                  Kaydet
                </button>
              </div>
            </Field>
          </form>
        </Section>

        <Section id="yazi" title="Yazı boyutu">
          <Seg<TextSize>
            name="size"
            label="Yazı boyutu"
            value={s.textSize}
            onChange={(v) => updateSettings({ textSize: v })}
            options={[
              { value: 'buyuk', label: 'Büyük' },
              { value: 'cokbuyuk', label: 'Çok büyük' },
            ]}
          />
        </Section>

        <Section id="yedek" title="Yedek">
          <div class="plate plate--quiet" style={{ padding: 'var(--s4) var(--s5)' }}>
            <p class="lead">
              Kayıtlar yalnızca bu telefonda duruyor. Telefon bozulur ya da değişirse yedek dosyasıyla geri gelir.{' '}
              <b>{days === null ? 'Henüz yedek alınmadı.' : days === 0 ? 'Son yedek bugün alındı.' : `Son yedek ${days} gün önce alındı.`}</b>
            </p>
          </div>
          <button type="button" class="btn btn--primary btn--block" onClick={backup}>
            <Download {...ICON} aria-hidden="true" /> Yedek al ve gönder
          </button>
          <p class="note" style={{ padding: '0 var(--s1)' }}>
            Dosyayı WhatsApp’ta kendinize ya da oğlunuza/kızınıza gönderebilir, Google Drive’a kaydedebilirsiniz.
          </p>
          <button type="button" class="btn btn--secondary btn--block" onClick={() => fileRef.current?.click()}>
            <Upload {...ICON} aria-hidden="true" /> Yedekten geri yükle
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = (e.currentTarget as HTMLInputElement).files?.[0];
              (e.currentTarget as HTMLInputElement).value = '';
              if (f) void restore(f);
            }}
          />
          <button
            type="button"
            class="btn btn--ghost btn--block"
            onClick={async () => {
              const csv = entriesToCsv(entries.value, partyById.value, categoryById.value);
              const r = await shareOrDownload(new File([csv], `kara-kapli-tum-hareketler-${todayISO()}.csv`, { type: 'text/csv' }));
              if (r !== 'cancelled') toast('Excel dosyası hazır.');
            }}
          >
            <FileSpreadsheet {...ICON} aria-hidden="true" /> Bütün hareketleri Excel’e aktar
          </button>
        </Section>

        <Section id="diger" title="Diğer">
          <ul class="list settings-list">
            <li>
              <Link to="/ayarlar/sifre" class="row">
                <span class="disc disc--cobalt" aria-hidden="true">
                  <Lock {...ICON} size={22} />
                </span>
                <div class="row__main">
                  <div class="row__title">Şifre kilidi</div>
                  <div class="row__sub">{s.pinHash ? 'Açık: uygulama açılırken 4 haneli şifre sorar' : 'Kapalı'}</div>
                </div>
                <ChevronRight {...ICON} size={20} class="row__chev" aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link to="/ayarlar/kategoriler" class="row">
                <span class="disc disc--cobalt" aria-hidden="true">
                  <Tags {...ICON} size={22} />
                </span>
                <div class="row__main">
                  <div class="row__title">Kategoriler</div>
                  <div class="row__sub">Gelir ve gider başlıklarını düzenleyin</div>
                </div>
                <ChevronRight {...ICON} size={20} class="row__chev" aria-hidden="true" />
              </Link>
            </li>
            <li>
              <Link to="/kdv" class="row">
                <span class="disc disc--cobalt" aria-hidden="true">
                  <Calculator {...ICON} size={22} />
                </span>
                <div class="row__main">
                  <div class="row__title">KDV hesapla</div>
                  <div class="row__sub">KDV dahil ya da hariç tutarı bulun</div>
                </div>
                <ChevronRight {...ICON} size={20} class="row__chev" aria-hidden="true" />
              </Link>
            </li>
          </ul>
        </Section>

        {!isStandalone() && (
          <Section id="kur" title="Ana ekrana ekle">
            <div class="plate plate--quiet" style={{ padding: 'var(--s4) var(--s5)', display: 'grid', gap: 'var(--s3)' }}>
              <p class="lead">
                {isIOS()
                  ? 'iPhone’da: alttaki Paylaş düğmesine (kare ve yukarı ok), sonra “Ana Ekrana Ekle”ye dokunun.'
                  : 'Uygulama gibi açılması için ana ekrana ekleyin. İnternet olmadan da çalışır.'}
              </p>
              {installEvent.value && (
                <button type="button" class="btn btn--secondary" onClick={() => promptInstall()}>
                  <Smartphone {...ICON} aria-hidden="true" /> Ana ekrana ekle
                </button>
              )}
              {!installEvent.value && !isIOS() && <p class="note">Android’de: tarayıcının ⋮ menüsünden “Ana ekrana ekle”yi seçin.</p>}
            </div>
          </Section>
        )}

        <Section id="tehlike" title="Silme">
          {hasDemo.value && (
            <button
              type="button"
              class="btn btn--secondary btn--block"
              onClick={async () => {
                await removeDemo();
                toast('Örnek veriler silindi.');
              }}
            >
              Örnek verileri sil
            </button>
          )}
          <button
            type="button"
            class="btn btn--danger btn--block"
            onClick={async () => {
              const ok = await confirmDialog({
                title: 'Bütün kayıtlar silinsin mi?',
                body: 'Hareketler, kişiler, çek ve senetler, kategoriler ve şifre silinir. Bu geri alınamaz. Önce yedek almanızı öneririz.',
                confirm: 'Hepsini sil',
                danger: true,
                typeToConfirm: 'SİL',
              });
              if (!ok) return;
              await wipeEverything();
              location.hash = '#/';
            }}
          >
            <Trash2 {...ICON} aria-hidden="true" /> Bütün verileri sil
          </button>
        </Section>

        <p class="note" style={{ textAlign: 'center' }}>Kara Kaplı · Veriler bu telefonda saklanır, internete gönderilmez.</p>
      </div>
    </>
  );
}

export function Categories() {
  const [kind, setKind] = useState<CategoryKind>('gider');
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const list = activeCategories.value.filter((c) => c.kind === kind).sort((a, b) => a.name.localeCompare(b.name, 'tr'));

  return (
    <>
      <TopBar title="Kategoriler" backTo="/ayarlar" />
      <div class="page">
        <Seg
          name="ck"
          label="Kategori türü"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'gider', label: 'Gider' },
            { value: 'gelir', label: 'Gelir' },
          ]}
        />
        <ul class="list">
          {list.map((c) => (
            <li key={c.id}>
              {editing === c.id ? (
                <form
                  class="row"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (editName.trim().length < 2) return;
                    await saveCategory(editName.trim(), c.kind, c.id);
                    setEditing(null);
                    toast('Kategori değişti.');
                  }}
                >
                  <input
                    class="input"
                    aria-label="Kategori adı"
                    value={editName}
                    onInput={(e) => setEditName((e.currentTarget as HTMLInputElement).value)}
                    ref={(el) => el?.focus()}
                  />
                  <button type="submit" class="btn btn--secondary" style={{ padding: '0 var(--s4)' }}>
                    Tamam
                  </button>
                </form>
              ) : (
                <div class="row" style={{ cursor: 'default' }}>
                  <div class="row__main">
                    <div class="row__title">{c.name}</div>
                  </div>
                  <button
                    type="button"
                    class="btn btn--ghost"
                    style={{ padding: '0 var(--s3)', minHeight: '48px' }}
                    onClick={() => {
                      setEditing(c.id);
                      setEditName(c.name);
                    }}
                  >
                    Değiştir
                  </button>
                  <button
                    type="button"
                    class="btn btn--ghost"
                    style={{ padding: '0 var(--s3)', minHeight: '48px', color: 'var(--red)' }}
                    aria-label={`${c.name} kategorisini kaldır`}
                    onClick={async () => {
                      const ok = await confirmDialog({
                        title: `“${c.name}” kaldırılsın mı?`,
                        body: 'Eski kayıtlar bu adla görünmeye devam eder; yeni kayıtlarda seçilemez.',
                        confirm: 'Kaldır',
                        danger: true,
                      });
                      if (ok) await removeCategory(c.id);
                    }}
                  >
                    <Trash2 {...ICON} size={22} aria-hidden="true" />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <form
          class="field"
          onSubmit={async (e) => {
            e.preventDefault();
            if (newName.trim().length < 2) return;
            await saveCategory(newName.trim(), kind);
            setNewName('');
            toast('Kategori eklendi.');
          }}
        >
          <label class="field__label" for="newcat">
            Yeni {kind === 'gider' ? 'gider' : 'gelir'} kategorisi
          </label>
          <div style={{ display: 'flex', gap: 'var(--s2)' }}>
            <input id="newcat" class="input" placeholder={kind === 'gider' ? 'Örn. Kırtasiye' : 'Örn. Kira geliri'} value={newName} onInput={(e) => setNewName((e.currentTarget as HTMLInputElement).value)} />
            <button type="submit" class="btn btn--secondary" disabled={newName.trim().length < 2}>
              Ekle
            </button>
          </div>
        </form>
      </div>
    </>
  );
}

/** PIN pad shared by the lock screen and the PIN setup flow. */
export function PinPad(props: { length: number; onDigit: (d: string) => void; onDelete: () => void; extra?: preact.ComponentChildren }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return (
    <div class="keypad">
      {keys.map((k) => (
        <button type="button" class="key" key={k} onClick={() => props.onDigit(k)}>
          {k}
        </button>
      ))}
      {props.extra ?? <span />}
      <button type="button" class="key" onClick={() => props.onDigit('0')}>
        0
      </button>
      <button type="button" class="key key--plain" onClick={props.onDelete} disabled={props.length === 0} aria-label="Son rakamı sil">
        Sil
      </button>
    </div>
  );
}

export function PinDots(props: { length: number; wrong?: boolean }) {
  return (
    <div class={props.wrong ? 'pin-dots is-wrong' : 'pin-dots'} aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <span key={i} class={i < props.length ? 'on' : ''} />
      ))}
    </div>
  );
}

export function PinSetup() {
  const s = settings.value;
  const [step, setStep] = useState<'menu' | 'first' | 'confirm'>(s.pinHash ? 'menu' : 'first');
  const [first, setFirst] = useState('');
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');

  const digit = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    if (step === 'first') {
      setFirst(next);
      setPin('');
      setStep('confirm');
      setMsg('');
    } else if (step === 'confirm') {
      if (next !== first) {
        setPin('');
        setFirst('');
        setStep('first');
        setMsg('İki şifre aynı değil. Baştan yazın.');
        return;
      }
      const salt = newSalt();
      await updateSettings({ pinSalt: salt, pinHash: await hashPin(next, salt) });
      toast('Şifre kilidi açıldı. Şifrenizi unutmayın.');
      back('/ayarlar');
    }
  };

  if (step === 'menu') {
    return (
      <>
        <TopBar title="Şifre kilidi" backTo="/ayarlar" />
        <div class="page">
          <p class="lead">Uygulama açılırken ve bir dakikadan uzun arka planda kaldıktan sonra 4 haneli şifre sorulur.</p>
          <button type="button" class="btn btn--primary btn--block" onClick={() => setStep('first')}>
            Şifreyi değiştir
          </button>
          <button
            type="button"
            class="btn btn--danger btn--block"
            onClick={async () => {
              const ok = await confirmDialog({ title: 'Şifre kilidi kapatılsın mı?', confirm: 'Kapat', danger: true });
              if (!ok) return;
              await updateSettings({ pinHash: null, pinSalt: null });
              toast('Şifre kilidi kapatıldı.');
              back('/ayarlar');
            }}
          >
            Şifre kilidini kapat
          </button>
          <p class="note">Şifre, telefonu başkasına verdiğinizde kayıtları gizler. Kayıtları şifrelemez; yedek dosyası şifresizdir.</p>
        </div>
      </>
    );
  }

  return (
    <div class="screen-cobalt on-cobalt">
      <h1 class="brand__name" style={{ fontSize: '1.778rem' }}>
        {step === 'first' ? 'Yeni şifre' : 'Tekrar yazın'}
      </h1>
      <p class="band__date" style={{ marginTop: 'var(--s2)' }}>
        {step === 'first' ? '4 rakam seçin. Unutmayacağınız bir şey olsun.' : 'Aynı 4 rakamı bir daha yazın'}
      </p>
      <PinDots length={pin.length} />
      <p class="pin-msg" role="alert">
        {msg}
      </p>
      <PinPad
        length={pin.length}
        onDigit={digit}
        onDelete={() => setPin(pin.slice(0, -1))}
        extra={
          <button type="button" class="key key--plain" onClick={() => back('/ayarlar')}>
            Vazgeç
          </button>
        }
      />
    </div>
  );
}

export function KdvCalc() {
  const [amount, setAmount] = useState<Kurus | null>(null);
  const [rate, setRate] = useState('20');
  const [mode, setMode] = useState<'dahil' | 'haric'>('dahil');
  const r = Number(rate);
  const a = amount ?? 0;
  const kdv = mode === 'dahil' ? kdvOfGross(a, r) : kdvOfNet(a, r);
  const net = mode === 'dahil' ? a - kdv : a;
  const gross = mode === 'dahil' ? a : a + kdv;
  return (
    <>
      <TopBar title="KDV hesapla" backTo="/ayarlar" />
      <div class="page form">
        <Field label="Yazdığınız tutar">
          <Seg
            name="kmode"
            label="Tutar türü"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'dahil', label: 'KDV dahil' },
              { value: 'haric', label: 'KDV hariç' },
            ]}
          />
        </Field>
        <AmountField value={amount} onChange={setAmount} autoFocus label={mode === 'dahil' ? 'KDV dahil tutar' : 'KDV hariç tutar'} />
        <Field label="KDV oranı">
          <Seg
            name="krate"
            label="KDV oranı"
            value={rate}
            onChange={setRate}
            options={[
              { value: '1', label: '%1' },
              { value: '10', label: '%10' },
              { value: '20', label: '%20' },
            ]}
          />
        </Field>
        <div class="plate board" aria-live="polite">
          <div class="board__rows">
            <div class="board__row">
              <span class="board__label">KDV hariç (matrah)</span>
              <span class="board__value">{formatTL(net, true)}</span>
            </div>
            <div class="board__row">
              <span class="board__label">KDV (%{r})</span>
              <span class="board__value">{formatTL(kdv, true)}</span>
            </div>
            <div class="board__row board__total">
              <span class="board__label">KDV dahil toplam</span>
              <span class="board__value">{formatTL(gross, true)}</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
