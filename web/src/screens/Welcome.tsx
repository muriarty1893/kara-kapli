import { useRef, useState } from 'preact/hooks';
import { Upload } from 'lucide-preact';
import { Field, ICON, toast } from '../components/ui';
import { restoreFromFile } from './restore';
import { buildDemo } from '../lib/demo';
import { isIOS, isStandalone } from '../lib/install';
import { addData, activeCategories, today, updateSettings } from '../lib/store';

export function Brand(props: { small?: boolean }) {
  return (
    <div class="plate plate--cobalt plate--mounted brand" style={props.small ? { padding: 'var(--s4) var(--s5)' } : undefined}>
      <p class="brand__name">Kara Kaplı</p>
      <p class="brand__sub">Dükkân defteri</p>
    </div>
  );
}

export function Welcome() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const start = async (withDemo: boolean) => {
    setBusy(true);
    if (withDemo) await addData(buildDemo(today.value, activeCategories.value));
    await updateSettings({ businessName: name.trim(), onboarded: true });
    toast(withDemo ? 'Örnek verilerle açıldı. Ana sayfadan istediğiniz an silebilirsiniz.' : 'Defteriniz hazır. İlk kaydı yeşil düğmeyle yazın.');
  };

  return (
    <main class="welcome">
      <div class="welcome__top on-cobalt">
        <Brand />
      </div>
      <form
        class="welcome__body"
        onSubmit={(e) => {
          e.preventDefault();
          void start(false);
        }}
      >
        <h1>Hoş geldiniz</h1>
        <p class="lead">
          Satışları, giderleri, veresiyeleri ve çek-senetleri buraya yazın. Kasada ne var, kim ne kadar borçlu, hangi çekin vadesi geliyor; hepsi bir
          bakışta. Kayıtlar yalnızca bu telefonda kalır.
        </p>
        <Field label="Dükkânınızın adı" for="wname" hint="Sonra Ayarlar’dan değiştirebilirsiniz.">
          <input
            id="wname"
            class="input"
            autoComplete="organization"
            autoCapitalize="words"
            placeholder="Örn. Yıldız Hırdavat"
            value={name}
            onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
          />
        </Field>
        <div style={{ display: 'grid', gap: 'var(--s3)' }}>
          <button type="submit" class="btn btn--primary btn--block" disabled={busy}>
            Defteri aç
          </button>
          <button type="button" class="btn btn--secondary btn--block" disabled={busy} onClick={() => start(true)}>
            Önce örnek verilerle deneyin
          </button>
        </div>
        <button type="button" class="btn btn--ghost btn--block" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload {...ICON} aria-hidden="true" /> Yedeğim var, geri yükle
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = (e.currentTarget as HTMLInputElement).files?.[0];
            (e.currentTarget as HTMLInputElement).value = '';
            if (f) void restoreFromFile(f, false);
          }}
        />
        {!isStandalone() && isIOS() && (
          <p class="note">iPhone’da uygulama gibi kullanmak için: Paylaş düğmesi → “Ana Ekrana Ekle”.</p>
        )}
      </form>
    </main>
  );
}
