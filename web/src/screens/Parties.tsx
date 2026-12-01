import { signal } from '@preact/signals';
import { useMemo, useState } from 'preact/hooks';
import { ChevronRight, MessageCircle, Pencil, Phone, ScrollText, UserPlus, Users } from 'lucide-preact';
import { ChequeRow } from '../components/rows';
import { confirmDialog, Empty, Field, ICON, initials, Link, SearchBox, Section, Seg, toast, TopBar } from '../components/ui';
import { formatShort } from '../lib/dates';
import { balanceSentence, ENTRY_META, entryTone, statement } from '../lib/ledger';
import { amountToWordsTR, formatTL } from '../lib/money';
import { back, go, replace, route } from '../lib/router';
import { activeParties, balances, cheques, entries, owed, parties, saveParty, setPartyDeleted, settings, today } from '../lib/store';
import type { Party, PartyKind } from '../lib/types';

type KindFilter = PartyKind | 'hepsi';
const kindFilter = signal<KindFilter>('musteri');
const q = signal('');

export function Parties() {
  const sira = route.value.query.get('sira');
  if (sira === 'alacak' && kindFilter.peek() !== 'musteri') kindFilter.value = 'musteri';
  if (sira === 'borc' && kindFilter.peek() !== 'tedarikci') kindFilter.value = 'tedarikci';

  const bal = balances.value;
  const o = owed.value;
  const needle = q.value.trim().toLocaleLowerCase('tr-TR');
  const list = useMemo(
    () =>
      activeParties.value
        .filter((p) => kindFilter.value === 'hepsi' || p.kind === kindFilter.value)
        .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.phone.replace(/\s/g, '').includes(needle.replace(/\s/g, '')))
        // whoever has an open balance comes first, largest first
        .sort((a, b) => Math.abs(bal.get(b.id) ?? 0) - Math.abs(bal.get(a.id) ?? 0) || a.name.localeCompare(b.name, 'tr')),
    [activeParties.value, kindFilter.value, needle, bal],
  );

  return (
    <>
      <header class="topbar on-cobalt">
        <h1 class="topbar__title">Kişiler</h1>
        <Link to={`/kisi/yeni?tur=${kindFilter.value === 'tedarikci' ? 'tedarikci' : 'musteri'}`} class="iconbtn">
          <UserPlus {...ICON} aria-hidden="true" />
          <span>Yeni</span>
        </Link>
      </header>
      <div class="page">
        <div class="strip">
          <div class="strip__cell">
            <div class="strip__label">Size borçlu</div>
            <div class="strip__value amt--in">{formatTL(o.alacak)}</div>
            <div class="note">{o.alacakCount} kişi</div>
          </div>
          <div class="strip__cell">
            <div class="strip__label">Sizin borcunuz</div>
            <div class="strip__value amt--out">{formatTL(o.borc)}</div>
            <div class="note">{o.borcCount} kişiye</div>
          </div>
        </div>

        <div class="section">
          <Seg
            name="pk"
            label="Kişi türü"
            value={kindFilter.value}
            onChange={(v) => (kindFilter.value = v)}
            options={[
              { value: 'musteri', label: 'Müşteriler' },
              { value: 'tedarikci', label: 'Toptancılar' },
              { value: 'hepsi', label: 'Hepsi' },
            ]}
          />
          {activeParties.value.length > 5 && <SearchBox value={q.value} onInput={(v) => (q.value = v)} placeholder="İsim ya da telefon ara" label="Kişi ara" />}
        </div>

        {list.length === 0 ? (
          <Empty
            icon={<Users {...ICON} size={36} aria-hidden="true" />}
            title={needle ? 'Bu isimde kimse yok' : kindFilter.value === 'tedarikci' ? 'Henüz toptancı yok' : 'Henüz müşteri yok'}
            action={
              <Link to={`/kisi/yeni?tur=${kindFilter.value === 'tedarikci' ? 'tedarikci' : 'musteri'}`} class="btn btn--primary">
                Kişi ekle
              </Link>
            }
          >
            Veresiye verdiğiniz müşterileri ve vadeli aldığınız toptancıları buraya ekleyin. Kimin ne kadar borcu olduğunu uygulama tutar.
          </Empty>
        ) : (
          <ul class="list">
            {list.map((p) => {
              const b = bal.get(p.id) ?? 0;
              const s = balanceSentence(b);
              return (
                <li key={p.id}>
                  <Link to={`/kisi/${p.id}`} class="row">
                    <span class="disc disc--person" aria-hidden="true">
                      {initials(p.name)}
                    </span>
                    <div class="row__main">
                      <div class="row__title">{p.name}</div>
                      <div class="row__sub">{p.phone || (p.kind === 'musteri' ? 'Müşteri' : 'Toptancı')}</div>
                    </div>
                    <div class="row__end">
                      <span class={`amt ${s.tone === 'alacak' ? 'amt--in' : s.tone === 'borc' ? 'amt--out' : 'amt--credit'}`}>
                        {b === 0 ? '—' : formatTL(Math.abs(b))}
                      </span>
                      <span class="row__sub" style={{ display: 'block' }}>
                        {s.short}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

/** "0555 123 45 67" → "905551234567" for wa.me links. */
export function waNumber(phone: string): string | null {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d.length >= 11 ? d : null;
}

export function PartyDetail(props: { id: string }) {
  const p = parties.value.find((x) => x.id === props.id);
  if (!p) {
    return (
      <>
        <TopBar title="Kişi bulunamadı" backTo="/kisiler" />
        <div class="page">
          <p class="lead">Bu kişi silinmiş olabilir.</p>
        </div>
      </>
    );
  }
  const b = balances.value.get(p.id) ?? 0;
  const s = balanceSentence(b);
  const rows = statement(entries.value, p.id).reverse();
  const theirCheques = cheques.value.filter((c) => c.partyId === p.id && c.deletedAt === null).sort((a, b2) => a.dueDate.localeCompare(b2.dueDate));
  const wa = waNumber(p.phone);
  const business = settings.value.businessName || 'dükkânımız';
  const reminder = `Merhaba ${p.name}, ${business} olarak hatırlatmak isteriz: hesabınızda ${formatTL(b)} bakiye bulunuyor. Uygun olduğunuzda ödemenizi rica ederiz. İyi günler dileriz.`;
  const deleted = p.deletedAt !== null;

  return (
    <>
      <TopBar
        title={p.name}
        backTo="/kisiler"
        end={
          <Link to={`/kisi/${p.id}/duzenle`} class="iconbtn" aria-label="Kişiyi düzenle">
            <Pencil {...ICON} aria-hidden="true" />
          </Link>
        }
      />
      <div class="page">
        {deleted && (
          <div class="banner" role="note">
            <p class="banner__text">Bu kişi silindi. Geçmiş kayıtları duruyor.</p>
            <button
              class="btn btn--secondary"
              type="button"
              onClick={async () => {
                await setPartyDeleted(p.id, false);
                toast(`${p.name} geri getirildi.`);
              }}
            >
              Geri getir
            </button>
          </div>
        )}

        <div class={`plate balance-plate balance-plate--${s.tone}`}>
          <span class="legend">{s.short}</span>
          <span class="balance-plate__amt">{b === 0 ? '0 ₺' : formatTL(Math.abs(b))}</span>
          {b !== 0 && <p class="balance-plate__words">Yalnız {amountToWordsTR(Math.abs(b))}</p>}
        </div>

        {p.kind === 'musteri' ? (
          <div class="btn-row">
            <button type="button" class="btn btn--secondary" onClick={() => go(`/ekle/veresiye?kisi=${p.id}`)}>
              Veresiye sattım
            </button>
            <button type="button" class="btn btn--green" onClick={() => go(`/ekle/tahsilat?kisi=${p.id}`)}>
              Tahsilat aldım
            </button>
          </div>
        ) : (
          <div class="btn-row">
            <button type="button" class="btn btn--secondary" onClick={() => go(`/ekle/alis?kisi=${p.id}`)}>
              Vadeli aldım
            </button>
            <button type="button" class="btn btn--red" onClick={() => go(`/ekle/odeme?kisi=${p.id}`)}>
              Ödeme yaptım
            </button>
          </div>
        )}

        {p.phone ? (
          <div class="btn-row">
            <a class="btn btn--secondary" href={`tel:${p.phone.replace(/\s/g, '')}`}>
              <Phone {...ICON} aria-hidden="true" /> Ara
            </a>
            {wa && b > 0 ? (
              <a class="btn btn--secondary" href={`https://wa.me/${wa}?text=${encodeURIComponent(reminder)}`} target="_blank" rel="noopener">
                <MessageCircle {...ICON} aria-hidden="true" /> Hatırlat
              </a>
            ) : wa ? (
              <a class="btn btn--secondary" href={`https://wa.me/${wa}`} target="_blank" rel="noopener">
                <MessageCircle {...ICON} aria-hidden="true" /> WhatsApp
              </a>
            ) : (
              <span />
            )}
          </div>
        ) : (
          <Link to={`/kisi/${p.id}/duzenle`} class="more">
            <Phone {...ICON} size={20} aria-hidden="true" /> Telefon numarası ekleyin
          </Link>
        )}
        {wa && b > 0 && <p class="note">“Hatırlat” WhatsApp’ı hazır bir mesajla açar; göndermeden önce okuyabilirsiniz.</p>}

        {p.note && (
          <p class="lead" style={{ padding: '0 var(--s1)' }}>
            {p.note}
          </p>
        )}

        {theirCheques.length > 0 && (
          <Section id="pc" title="Çek ve senetler">
            <ul class="list">
              {theirCheques.map((c) => (
                <ChequeRow key={c.id} cheque={c} />
              ))}
            </ul>
          </Section>
        )}

        <Section id="ekstre" title="Hesap dökümü" aside={rows.length > 0 ? `${rows.length} işlem` : undefined}>
          {rows.length === 0 ? (
            <Empty title="Henüz işlem yok">Veresiye, tahsilat, alış ve ödemeler burada sırayla görünür; her satırda kalan borç yazar.</Empty>
          ) : (
            <div class="ekstre-wrap">
              <table class="ekstre">
                <thead>
                  <tr>
                    <th scope="col">İşlem</th>
                    <th scope="col">Tutar</th>
                    <th scope="col">Kalan</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.entry.id}>
                      <td>
                        <Link to={`/kayit/${r.entry.id}`} class="ekstre__what">
                          {ENTRY_META[r.entry.type].verb}
                        </Link>
                        <span class="ekstre__date">
                          {formatShort(r.entry.date, today.value)}
                          {r.entry.note ? ` · ${r.entry.note}` : ''}
                        </span>
                      </td>
                      <td>
                        {(() => {
                          const tone = entryTone(r.entry);
                          return (
                            <span class={`amt amt--${tone}`}>
                              {tone === 'in' ? '+' : tone === 'out' ? '−' : ''}
                              {formatTL(r.entry.amount)}
                            </span>
                          );
                        })()}
                      </td>
                      <td>
                        <span class="amt">{formatTL(Math.abs(r.balance))}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Link to={`/cek/yeni?kisi=${p.id}`} class="more">
          <ScrollText {...ICON} size={20} aria-hidden="true" /> Bu kişiye çek veya senet ekle <ChevronRight {...ICON} size={20} aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}

export function PartyForm(props: { id?: string; kind?: string | null }) {
  const existing = props.id ? parties.value.find((p) => p.id === props.id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [kind, setKind] = useState<PartyKind>(existing?.kind ?? (props.kind === 'tedarikci' ? 'tedarikci' : 'musteri'));
  const [note, setNote] = useState(existing?.note ?? '');
  const [tried, setTried] = useState(false);
  const nameError = tried && name.trim().length < 2 ? 'Adını yazın.' : null;
  const dup = !existing && activeParties.value.some((p) => p.name.toLocaleLowerCase('tr-TR') === name.trim().toLocaleLowerCase('tr-TR'));

  const submit = async () => {
    setTried(true);
    if (name.trim().length < 2) return;
    const saved = await saveParty({ ...(existing ?? {}), name: name.trim(), phone: phone.trim(), kind, note: note.trim() } as Party);
    toast(existing ? 'Değişiklik kaydedildi.' : `${saved.name} eklendi.`);
    if (existing) back(`/kisi/${saved.id}`);
    else replace(`/kisi/${saved.id}`);
  };

  return (
    <>
      <TopBar title={existing ? 'Kişiyi düzenle' : 'Yeni kişi'} backTo="/kisiler" />
      <form
        class="page form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label="Kim?">
          <Seg
            name="kind"
            label="Kişi türü"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'musteri', label: 'Müşteri' },
              { value: 'tedarikci', label: 'Toptancı / satıcı' },
            ]}
          />
        </Field>
        <Field label="Adı soyadı ya da firma adı" for="pname" error={nameError} hint={dup ? 'Bu isimde biri zaten var. Yine de ekleyebilirsiniz.' : undefined}>
          <input
            id="pname"
            class="input"
            autoComplete="off"
            autoCapitalize="words"
            value={name}
            aria-invalid={!!nameError}
            onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
          />
        </Field>
        <Field label="Telefon (isteğe bağlı)" for="pphone" hint="WhatsApp ile borç hatırlatmak için gerekir.">
          <input
            id="pphone"
            class="input"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="05xx xxx xx xx"
            value={phone}
            onInput={(e) => setPhone((e.currentTarget as HTMLInputElement).value)}
          />
        </Field>
        <Field label="Not (isteğe bağlı)" for="pnote">
          <textarea
            id="pnote"
            class="textarea"
            rows={2}
            placeholder="Örn. Ayın 15’inde öder"
            value={note}
            onInput={(e) => setNote((e.currentTarget as HTMLTextAreaElement).value)}
          />
        </Field>

        {existing && existing.deletedAt === null && (
          <button
            type="button"
            class="btn btn--danger btn--block"
            onClick={async () => {
              const b = balances.value.get(existing.id) ?? 0;
              const ok = await confirmDialog({
                title: `${existing.name} silinsin mi?`,
                body:
                  b !== 0
                    ? `Bu kişinin ${formatTL(Math.abs(b))} açık hesabı var. Silerseniz listeden kalkar ama geçmiş kayıtları ve toplamlar durur.`
                    : 'Listeden kalkar. Geçmiş kayıtları durur; isterseniz geri getirebilirsiniz.',
                confirm: 'Sil',
                danger: true,
              });
              if (!ok) return;
              await setPartyDeleted(existing.id, true);
              toast(`${existing.name} silindi.`, { label: 'Geri al', run: () => setPartyDeleted(existing.id, false) });
              replace('/kisiler');
            }}
          >
            Kişiyi sil
          </button>
        )}

        <div class="formbar">
          <button type="submit" class="btn btn--primary btn--block">
            {existing ? 'Değişikliği kaydet' : 'Kişiyi kaydet'}
          </button>
        </div>
      </form>
    </>
  );
}
