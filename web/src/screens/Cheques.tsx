import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { Plus, ScrollText } from 'lucide-preact';
import { ChequeRow } from '../components/rows';
import { AmountField, confirmDialog, Empty, Field, ICON, Link, Seg, StatusMark, toast, TopBar } from '../components/ui';
import { dueText, formatDate } from '../lib/dates';
import { dueLevel } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { back, replace } from '../lib/router';
import { activeParties, cheques, saveCheque, setChequeDeleted, setChequeStatus, today } from '../lib/store';
import type { ChequeDirection, ChequeKind, ChequeStatus, Kurus } from '../lib/types';

const dir = signal<ChequeDirection>('alinan');
const show = signal<'bekleyen' | 'tumu'>('bekleyen');

export function Cheques() {
  const all = cheques.value.filter((c) => c.deletedAt === null && c.direction === dir.value);
  const waiting = all.filter((c) => c.status === 'bekliyor');
  const list = (show.value === 'bekleyen' ? waiting : all).slice().sort((a, b) =>
    show.value === 'bekleyen' ? a.dueDate.localeCompare(b.dueDate) : b.dueDate.localeCompare(a.dueDate),
  );
  const waitingTotal = waiting.reduce((s, c) => s + c.amount, 0);
  const late = waiting.filter((c) => dueLevel(c.dueDate, today.value) === 'gecti');

  return (
    <>
      <TopBar
        title="Çek ve senet"
        backTo="/"
        end={
          <Link to="/cek/yeni" class="iconbtn">
            <Plus {...ICON} aria-hidden="true" />
            <span>Yeni</span>
          </Link>
        }
      />
      <div class="page">
        <Seg
          name="dir"
          label="Yön"
          value={dir.value}
          onChange={(v) => (dir.value = v)}
          options={[
            { value: 'alinan', label: 'Aldıklarım' },
            { value: 'verilen', label: 'Verdiklerim' },
          ]}
        />

        <div class="strip">
          <div class="strip__cell">
            <div class="strip__label">{dir.value === 'alinan' ? 'Tahsil edilecek' : 'Ödenecek'}</div>
            <div class={`strip__value ${dir.value === 'alinan' ? 'amt--in' : 'amt--out'}`}>{formatTL(waitingTotal)}</div>
            <div class="note">{waiting.length} adet bekliyor</div>
          </div>
          <div class="strip__cell">
            <div class="strip__label">Vadesi geçen</div>
            <div class={`strip__value ${late.length ? 'amt--out' : ''}`}>{late.length} adet</div>
            <div class="note">{late.length ? formatTL(late.reduce((s, c) => s + c.amount, 0)) : 'Geciken yok'}</div>
          </div>
        </div>

        <Seg
          name="show"
          label="Göster"
          value={show.value}
          onChange={(v) => (show.value = v)}
          options={[
            { value: 'bekleyen', label: 'Bekleyenler' },
            { value: 'tumu', label: 'Hepsi' },
          ]}
        />

        {list.length === 0 ? (
          <Empty
            icon={<ScrollText {...ICON} size={36} aria-hidden="true" />}
            title={show.value === 'bekleyen' ? 'Bekleyen çek veya senet yok' : 'Kayıtlı çek veya senet yok'}
            action={
              <Link to="/cek/yeni" class="btn btn--primary">
                Çek veya senet ekle
              </Link>
            }
          >
            Aldığınız ve verdiğiniz çek ve senetleri yazın; vadesi yaklaşınca ana sayfada sarı, geçince kırmızı görünür.
          </Empty>
        ) : (
          <ul class="list">
            {list.map((c) => (
              <ChequeRow key={c.id} cheque={c} />
            ))}
          </ul>
        )}

        <div class="legend-keys" aria-label="İşaretlerin anlamı">
          <span>
            <StatusMark status="bekliyor" level="uzak" /> Bekliyor
          </span>
          <span>
            <StatusMark status="bekliyor" level="yakin" /> Yaklaştı
          </span>
          <span>
            <StatusMark status="bekliyor" level="gecti" /> Geçti
          </span>
          <span>
            <StatusMark status="odendi" /> Ödendi
          </span>
        </div>
      </div>
    </>
  );
}

export function ChequeForm(props: { id?: string; partyId?: string | null }) {
  const existing = props.id ? cheques.value.find((c) => c.id === props.id) : undefined;
  const preParty = props.partyId ? activeParties.value.find((p) => p.id === props.partyId) : undefined;
  const [kind, setKind] = useState<ChequeKind>(existing?.kind ?? 'cek');
  const [direction, setDirection] = useState<ChequeDirection>(
    existing?.direction ?? (preParty?.kind === 'tedarikci' ? 'verilen' : 'alinan'),
  );
  const [amount, setAmount] = useState<Kurus | null>(existing?.amount ?? null);
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? '');
  const [partyId, setPartyId] = useState<string>(existing?.partyId ?? props.partyId ?? '');
  const [bank, setBank] = useState(existing?.bank ?? '');
  const [number, setNumber] = useState(existing?.number ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [book, setBook] = useState(true);
  const [tried, setTried] = useState(false);

  if (props.id && !existing) {
    return (
      <>
        <TopBar title="Bulunamadı" backTo="/cekler" />
        <div class="page">
          <p class="lead">Bu çek veya senet silinmiş olabilir.</p>
        </div>
      </>
    );
  }

  const amountError = tried && (!amount || amount <= 0) ? 'Tutarı yazın.' : null;
  const dateError = tried && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? 'Vade tarihini seçin.' : null;
  const kindWord = kind === 'cek' ? 'Çek' : 'Senet';
  const people = activeParties.value;

  const submit = async () => {
    setTried(true);
    if (!amount || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return;
    const saved = await saveCheque({
      ...(existing ?? {}),
      kind,
      direction,
      amount,
      dueDate,
      partyId: partyId || null,
      bank: kind === 'cek' ? bank.trim() : '',
      number: number.trim(),
      status: existing?.status ?? 'bekliyor',
      settledOn: existing?.settledOn ?? null,
      note: note.trim(),
    });
    toast(existing ? 'Değişiklik kaydedildi.' : `${kindWord} kaydedildi. ${dueText(saved.dueDate, today.value)}.`);
    if (existing) back('/cekler');
    else replace('/cekler');
  };

  const changeStatus = async (status: ChequeStatus) => {
    if (!existing) return;
    await setChequeStatus(existing.id, status, book);
    const msg: Record<ChequeStatus, string> = {
      odendi: direction === 'alinan' ? 'Tahsil edildi olarak işaretlendi.' : 'Ödendi olarak işaretlendi.',
      karsiliksiz: 'Karşılıksız olarak işaretlendi.',
      ciro: 'Ciro edildi olarak işaretlendi.',
      bekliyor: 'Yeniden bekliyor durumunda.',
    };
    toast(msg[status] + (status === 'odendi' && book ? ' Kasaya işlendi.' : ''));
  };

  return (
    <>
      <TopBar title={existing ? `${kindWord} ayrıntısı` : 'Yeni çek / senet'} backTo="/cekler" />
      <form
        class="page form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {existing && (
          <div class="plate balance-plate">
            <span class="legend" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <StatusMark status={existing.status} level={dueLevel(existing.dueDate, today.value)} />
              {existing.status === 'bekliyor'
                ? dueText(existing.dueDate, today.value)
                : existing.status === 'odendi'
                  ? `${direction === 'alinan' ? 'Tahsil edildi' : 'Ödendi'}${existing.settledOn ? ' · ' + formatDate(existing.settledOn) : ''}`
                  : existing.status === 'karsiliksiz'
                    ? 'Karşılıksız çıktı'
                    : 'Ciro edildi'}
            </span>
            <span class={`balance-plate__amt ${direction === 'alinan' ? 'amt--in' : 'amt--out'}`}>{formatTL(existing.amount)}</span>
            <p class="balance-plate__words">Vade: {formatDate(existing.dueDate)}</p>
          </div>
        )}

        {existing?.status === 'bekliyor' && (
          <div class="section">
            <div class="btn-row">
              <button type="button" class="btn btn--green" onClick={() => changeStatus('odendi')}>
                {direction === 'alinan' ? 'Tahsil edildi' : 'Ödendi'}
              </button>
              <button
                type="button"
                class="btn btn--danger"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: 'Karşılıksız mı çıktı?',
                    body: 'Çek/senet karşılıksız olarak işaretlenir. Kişinin borcu değişmez.',
                    confirm: 'Evet, karşılıksız',
                    danger: true,
                  });
                  if (ok) await changeStatus('karsiliksiz');
                }}
              >
                Karşılıksız
              </button>
            </div>
            <label class="check">
              <input type="checkbox" checked={book} onChange={(e) => setBook((e.currentTarget as HTMLInputElement).checked)} />
              {direction === 'alinan' ? 'Tahsil edilince parayı kasaya işle' : 'Ödenince parayı kasadan düş'}
            </label>
            {direction === 'alinan' && (
              <button type="button" class="btn btn--ghost btn--block" onClick={() => changeStatus('ciro')}>
                Başkasına ciro ettim
              </button>
            )}
          </div>
        )}
        {existing && existing.status !== 'bekliyor' && (
          <button type="button" class="btn btn--secondary btn--block" onClick={() => changeStatus('bekliyor')}>
            Yeniden “bekliyor” yap
          </button>
        )}

        <Field label="Ne?">
          <Seg
            name="ckind"
            label="Tür"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'cek', label: 'Çek' },
              { value: 'senet', label: 'Senet' },
            ]}
          />
        </Field>
        <Field label="Aldınız mı, verdiniz mi?">
          <Seg
            name="cdir"
            label="Yön"
            value={direction}
            onChange={setDirection}
            options={[
              { value: 'alinan', label: 'Aldım' },
              { value: 'verilen', label: 'Verdim' },
            ]}
          />
        </Field>

        <AmountField value={amount} onChange={setAmount} error={amountError} autoFocus={!existing} />

        <Field label="Vade tarihi" for="due" error={dateError} hint={dueDate ? `${formatDate(dueDate)} · ${dueText(dueDate, today.value)}` : undefined}>
          <input id="due" class="input" type="date" value={dueDate} onInput={(e) => setDueDate((e.currentTarget as HTMLInputElement).value)} />
        </Field>

        <Field label={direction === 'alinan' ? 'Kimden aldınız?' : 'Kime verdiniz?'} for="cparty" hint="İsteğe bağlı. Kişiyi seçerseniz ödendiğinde hesabından düşer.">
          <select id="cparty" class="select input" value={partyId} onChange={(e) => setPartyId((e.currentTarget as HTMLSelectElement).value)}>
            <option value="">Kişi seçilmedi</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>

        {kind === 'cek' && (
          <Field label="Banka (isteğe bağlı)" for="bank">
            <input id="bank" class="input" placeholder="Örn. Ziraat Bankası" value={bank} onInput={(e) => setBank((e.currentTarget as HTMLInputElement).value)} />
          </Field>
        )}
        <Field label={`${kindWord} numarası (isteğe bağlı)`} for="cno">
          <input id="cno" class="input" inputMode="numeric" value={number} onInput={(e) => setNumber((e.currentTarget as HTMLInputElement).value)} />
        </Field>
        <Field label="Not (isteğe bağlı)" for="cnote">
          <textarea id="cnote" class="textarea" rows={2} value={note} onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)} />
        </Field>

        {existing && (
          <button
            type="button"
            class="btn btn--danger btn--block"
            onClick={async () => {
              const ok = await confirmDialog({
                title: `${kindWord} silinsin mi?`,
                body: 'Listeden kalkar. Kasaya işlenmiş para hareketi varsa o kayıt durur.',
                confirm: 'Sil',
                danger: true,
              });
              if (!ok) return;
              await setChequeDeleted(existing.id, true);
              toast(`${kindWord} silindi.`, { label: 'Geri al', run: () => setChequeDeleted(existing.id, false) });
              replace('/cekler');
            }}
          >
            {kindWord} kaydını sil
          </button>
        )}

        <div class="formbar">
          <button type="submit" class="btn btn--primary btn--block">
            {existing ? 'Değişikliği kaydet' : 'Kaydet'}
          </button>
        </div>
      </form>
    </>
  );
}
