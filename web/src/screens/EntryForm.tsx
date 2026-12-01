import { useMemo, useState } from 'preact/hooks';
import { Calculator, Check, ScrollText, UserPlus } from 'lucide-preact';
import { AmountField, Chips, confirmDialog, Field, ICON, initials, SearchBox, Seg, Stamp, toast, TopBar, TypeDisc } from '../components/ui';
import { addDays, formatDate } from '../lib/dates';
import { ENTRY_META, entryTone } from '../lib/ledger';
import { formatSigned, formatTL, kdvOfGross } from '../lib/money';
import { back, replace } from '../lib/router';
import {
  activeCategories,
  activeParties,
  balances,
  cancelEntry,
  entries,
  restoreEntry,
  saveEntry,
  saveParty,
  today,
} from '../lib/store';
import type { EntryType, KdvRate, Kurus, PartyKind, PayMethod } from '../lib/types';

const TYPES = Object.keys(ENTRY_META) as EntryType[];

export function AddChooser() {
  const choice = (type: EntryType) => (
    <button type="button" class="choice" onClick={() => replace(`/ekle/${type}`)}>
      <TypeDisc type={type} size={26} />
      <span>
        <span class="choice__title">{ENTRY_META[type].label}</span>
        <span class="choice__sub" style={{ display: 'block' }}>
          {ENTRY_META[type].hint}
        </span>
      </span>
    </button>
  );
  return (
    <>
      <TopBar title="Ne yazalım?" />
      <div class="page">
        <section class="section" aria-labelledby="g1">
          <h2 class="section__title section__head" id="g1">
            Kasa
          </h2>
          <div class="choices">
            {choice('gelir')}
            {choice('gider')}
          </div>
        </section>
        <section class="section" aria-labelledby="g2">
          <h2 class="section__title section__head" id="g2">
            Veresiye ve borç
          </h2>
          <div class="choices">
            {choice('veresiye')}
            {choice('tahsilat')}
            {choice('alis')}
            {choice('odeme')}
          </div>
        </section>
        <section class="section" aria-labelledby="g3">
          <h2 class="section__title section__head" id="g3">
            Diğer
          </h2>
          <div class="choices">
            {choice('devir')}
            <button type="button" class="choice" onClick={() => replace('/cek/yeni')}>
              <span class="disc disc--cobalt" aria-hidden="true">
                <ScrollText {...ICON} size={26} />
              </span>
              <span>
                <span class="choice__title">Çek veya senet</span>
                <span class="choice__sub" style={{ display: 'block' }}>
                  Vadesi olan kâğıt: aldığınız ya da verdiğiniz
                </span>
              </span>
            </button>
            <button type="button" class="choice" onClick={() => replace('/kisi/yeni')}>
              <span class="disc disc--cobalt" aria-hidden="true">
                <UserPlus {...ICON} size={26} />
              </span>
              <span>
                <span class="choice__title">Yeni kişi</span>
                <span class="choice__sub" style={{ display: 'block' }}>
                  Müşteri ya da toptancı
                </span>
              </span>
            </button>
            <button type="button" class="choice" onClick={() => replace('/kdv')}>
              <span class="disc disc--cobalt" aria-hidden="true">
                <Calculator {...ICON} size={26} />
              </span>
              <span>
                <span class="choice__title">KDV hesapla</span>
                <span class="choice__sub" style={{ display: 'block' }}>
                  KDV dahil ya da hariç tutarı bulun
                </span>
              </span>
            </button>
          </div>
        </section>
      </div>
    </>
  );
}

type DateMode = 'bugun' | 'dun' | 'baska';

/** Picks the person for veresiye/tahsilat/alış/ödeme, or adds a new one on the spot. */
function PartyPicker(props: { value: string | null; onChange: (id: string) => void; kind: PartyKind; error?: string | null }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(props.value === null);
  const [newName, setNewName] = useState('');
  const bal = balances.value;
  const all = activeParties.value;
  const selected = all.find((p) => p.id === props.value);
  const list = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr-TR');
    return all
      .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.phone.includes(needle))
      .sort((a, b) => Number(b.kind === props.kind) - Number(a.kind === props.kind) || a.name.localeCompare(b.name, 'tr'));
  }, [q, all, props.kind]);

  if (selected && !open) {
    const b = bal.get(selected.id) ?? 0;
    return (
      <div class="field">
        <span class="field__label" id="party-l">
          {props.kind === 'musteri' ? 'Müşteri' : 'Toptancı / satıcı'}
        </span>
        <div class="list" aria-labelledby="party-l">
          <div class="row" style={{ margin: '0 var(--s4)', cursor: 'default' }}>
            <span class="disc disc--person" aria-hidden="true">
              {initials(selected.name)}
            </span>
            <div class="row__main">
              <div class="row__title">{selected.name}</div>
              <div class="row__sub">
                {b > 0 ? `Şu an size ${formatTL(b)} borçlu` : b < 0 ? `Şu an ona ${formatTL(-b)} borçlusunuz` : 'Hesabı kapalı'}
              </div>
            </div>
            <button type="button" class="btn btn--ghost" style={{ minHeight: '48px', padding: '0 12px' }} onClick={() => setOpen(true)}>
              Değiştir
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class="field">
      <span class="field__label" id="party-l">
        {props.kind === 'musteri' ? 'Hangi müşteri?' : 'Hangi toptancı?'}
      </span>
      {all.length > 6 && <SearchBox value={q} onInput={setQ} placeholder="İsim ya da telefon" label="Kişi ara" />}
      {all.length > 0 && (
        <ul class="list picker" aria-labelledby="party-l">
          {list.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                class="row"
                aria-pressed={p.id === props.value}
                onClick={() => {
                  props.onChange(p.id);
                  setOpen(false);
                }}
              >
                <span class="disc disc--person" aria-hidden="true">
                  {initials(p.name)}
                </span>
                <div class="row__main">
                  <div class="row__title">{p.name}</div>
                  <div class="row__sub">{p.kind === 'musteri' ? 'Müşteri' : 'Toptancı'}</div>
                </div>
                {p.id === props.value && <Check {...ICON} aria-hidden="true" />}
              </button>
            </li>
          ))}
          {list.length === 0 && (
            <li>
              <p class="row note">“{q}” adında kimse yok. Aşağıdan ekleyebilirsiniz.</p>
            </li>
          )}
        </ul>
      )}
      <div class="field" style={{ marginTop: 'var(--s2)' }}>
        <label class="field__hint" for="new-party">
          {all.length === 0 ? 'Henüz kimse kayıtlı değil. Adını yazıp ekleyin:' : 'Listede yoksa yeni kişi ekleyin:'}
        </label>
        <div style={{ display: 'flex', gap: 'var(--s2)' }}>
          <input
            id="new-party"
            class="input"
            placeholder={props.kind === 'musteri' ? 'Örn. Ahmet Usta' : 'Örn. Akdeniz Toptan'}
            value={newName}
            onInput={(e) => setNewName((e.currentTarget as HTMLInputElement).value)}
          />
          <button
            type="button"
            class="btn btn--secondary"
            disabled={newName.trim().length < 2}
            onClick={async () => {
              const p = await saveParty({ name: newName.trim(), phone: '', kind: props.kind, note: '' });
              setNewName('');
              props.onChange(p.id);
              setOpen(false);
              toast(`${p.name} eklendi.`);
            }}
          >
            Ekle
          </button>
        </div>
      </div>
      {props.error && (
        <p class="field__error" role="alert">
          {props.error}
        </p>
      )}
    </div>
  );
}

export function EntryForm(props: { type?: string; id?: string; partyId?: string | null }) {
  const existing = props.id ? entries.value.find((e) => e.id === props.id) : undefined;
  const type: EntryType | undefined = existing?.type ?? (TYPES.includes(props.type as EntryType) ? (props.type as EntryType) : undefined);

  const meta = type ? ENTRY_META[type] : undefined;
  const cats = activeCategories.value.filter((c) => c.kind === meta?.categoryKind);
  const defaultCat =
    type === 'gelir' || type === 'veresiye'
      ? cats.find((c) => c.name === 'Satış')?.id
      : type === 'alis'
        ? cats.find((c) => c.name === 'Mal alımı')?.id
        : undefined;

  const t = today.value;
  const [amount, setAmount] = useState<Kurus | null>(existing?.amount ?? null);
  const [partyId, setPartyId] = useState<string | null>(existing?.partyId ?? props.partyId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? defaultCat ?? null);
  const [method, setMethod] = useState<PayMethod>(existing?.method ?? 'nakit');
  const initialDate = existing?.date ?? t;
  const [dateMode, setDateMode] = useState<DateMode>(initialDate === t ? 'bugun' : initialDate === addDays(t, -1) ? 'dun' : 'baska');
  const [date, setDate] = useState(initialDate);
  const [kdv, setKdv] = useState<string>(existing?.kdvRate ? String(existing.kdvRate) : '0');
  const [note, setNote] = useState(existing?.note ?? '');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!type || !meta || (props.id && !existing)) {
    return (
      <>
        <TopBar title="Kayıt bulunamadı" backTo="/" />
        <div class="page">
          <p class="lead">Bu kayıt silinmiş ya da hiç olmamış olabilir.</p>
        </div>
      </>
    );
  }

  const isVoid = existing?.deletedAt != null;
  const effectiveDate = dateMode === 'bugun' ? t : dateMode === 'dun' ? addDays(t, -1) : date;
  const amountError = tried && (amount === null || amount <= 0) ? 'Tutarı yazın.' : null;
  const partyError = tried && meta.needsParty && !partyId ? 'Kişiyi seçin ya da ekleyin.' : null;
  const dateError = tried && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) ? 'Tarihi seçin.' : null;
  const kdvRate = Number(kdv) as KdvRate;
  const partyKind: PartyKind = type === 'veresiye' || type === 'tahsilat' ? 'musteri' : 'tedarikci';

  const submit = async () => {
    setTried(true);
    if (amount === null || amount <= 0 || (meta.needsParty && !partyId) || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) return;
    setSaving(true);
    const saved = await saveEntry({
      ...(existing ?? {}),
      type,
      amount,
      date: effectiveDate,
      categoryId: meta.categoryKind ? categoryId : null,
      partyId: meta.needsParty || (type === 'gelir' && partyId) ? partyId : null,
      method: meta.touchesKasa ? method : null,
      kdvRate: meta.categoryKind && kdvRate > 0 ? kdvRate : null,
      note: note.trim(),
      chequeId: existing?.chequeId ?? null,
    });
    const tone = entryTone(saved);
    const shown = tone === 'credit' ? formatTL(saved.amount) : formatSigned(tone === 'in' ? saved.amount : -saved.amount);
    if (existing) {
      toast('Değişiklik kaydedildi.');
    } else {
      toast(`Kaydedildi: ${shown}`, { label: 'Geri al', run: () => cancelEntry(saved.id).then(() => toast('Kayıt iptal edildi.')) });
    }
    back('/');
  };

  return (
    <>
      <TopBar title={existing ? meta.verb : meta.label} backTo="/" />
      <form
        class="page form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {isVoid && (
          <div class="banner" role="note" style={{ background: 'var(--red-tint)', boxShadow: 'inset 0 0 0 1.5px var(--red)' }}>
            <Stamp large />
            <p class="banner__text">Bu kayıt iptal edildi. Hesaplara katılmıyor.</p>
          </div>
        )}

        <AmountField value={amount} onChange={setAmount} error={amountError} autoFocus={!existing} />

        {meta.needsParty && <PartyPicker value={partyId} onChange={setPartyId} kind={partyKind} error={partyError} />}

        {meta.categoryKind && cats.length > 0 && (
          <Field label={type === 'gider' ? 'Ne için?' : 'Kategori'}>
            <Chips
              name="cat"
              label="Kategori"
              value={categoryId}
              onChange={setCategoryId}
              options={cats.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Field>
        )}

        {meta.touchesKasa && (
          <Field label="Nasıl ödendi?">
            <Seg
              name="method"
              label="Ödeme şekli"
              value={method}
              onChange={setMethod}
              options={[
                { value: 'nakit', label: 'Nakit' },
                { value: 'kart', label: 'Kart' },
                { value: 'havale', label: 'Havale' },
              ]}
            />
          </Field>
        )}

        <Field label="Tarih" error={dateError}>
          <Seg
            name="date"
            label="Tarih"
            value={dateMode}
            onChange={(m) => {
              setDateMode(m);
              if (m === 'baska' && !date) setDate(t);
            }}
            options={[
              { value: 'bugun', label: 'Bugün' },
              { value: 'dun', label: 'Dün' },
              { value: 'baska', label: 'Başka gün' },
            ]}
          />
          {dateMode === 'baska' && (
            <input
              class="input"
              type="date"
              aria-label="Tarih seçin"
              value={date}
              max={addDays(t, 365)}
              onInput={(e) => setDate((e.currentTarget as HTMLInputElement).value)}
            />
          )}
          {dateMode !== 'baska' && <p class="field__hint">{formatDate(effectiveDate)}</p>}
        </Field>

        {meta.categoryKind && (
          <Field
            label="KDV (isteğe bağlı)"
            hint={
              kdvRate > 0 && amount
                ? `Bu tutarın içinde ${formatTL(kdvOfGross(amount, kdvRate))} KDV var.`
                : 'Faturalı satış ya da alışsa oranı seçin. Raporlarda KDV toplamı çıkar.'
            }
          >
            <Seg
              name="kdv"
              label="KDV oranı"
              value={kdv}
              onChange={setKdv}
              options={[
                { value: '0', label: 'Yok' },
                { value: '1', label: '%1' },
                { value: '10', label: '%10' },
                { value: '20', label: '%20' },
              ]}
            />
          </Field>
        )}

        <Field label="Not (isteğe bağlı)" for="note">
          <textarea
            id="note"
            class="textarea"
            rows={2}
            placeholder={type === 'gider' ? 'Örn. Kasım elektrik faturası' : type === 'devir' ? 'Örn. Eski defterden devir' : 'Örn. 2 kutu vida'}
            value={note}
            onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)}
          />
        </Field>

        {existing && !isVoid && (
          <button
            type="button"
            class="btn btn--danger btn--block"
            onClick={async () => {
              const ok = await confirmDialog({
                title: 'Bu kayıt iptal edilsin mi?',
                body: 'Kayıt silinmez, üstüne İPTAL damgası vurulur ve hesaplardan çıkar. İsterseniz sonra geri yüklersiniz.',
                confirm: 'İptal et',
                cancel: 'Vazgeç',
                danger: true,
              });
              if (!ok) return;
              await cancelEntry(existing.id);
              toast('Kayıt iptal edildi.', { label: 'Geri al', run: () => restoreEntry(existing.id) });
              back('/hareketler');
            }}
          >
            Kaydı iptal et
          </button>
        )}

        <div class="formbar">
          {isVoid ? (
            <button
              type="button"
              class="btn btn--primary btn--block"
              onClick={async () => {
                await restoreEntry(existing!.id);
                toast('Kayıt geri yüklendi.');
                back('/hareketler');
              }}
            >
              Kaydı geri yükle
            </button>
          ) : (
            <button type="submit" class="btn btn--primary btn--block" disabled={saving}>
              {existing ? 'Değişikliği kaydet' : 'Kaydet'}
            </button>
          )}
        </div>
      </form>
    </>
  );
}
