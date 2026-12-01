import { ChevronRight } from 'lucide-preact';
import { dueLevel, ENTRY_META } from '../lib/ledger';
import { dueText, formatShort } from '../lib/dates';
import { formatTL } from '../lib/money';
import { categoryById, partyById, today } from '../lib/store';
import type { Cheque, Entry } from '../lib/types';
import { EntryAmount, ICON, Link, Stamp, StatusMark, TypeDisc } from './ui';

const METHOD = { nakit: 'Nakit', kart: 'Kart', havale: 'Havale' } as const;

export function entryTitle(e: Entry): string {
  const party = e.partyId ? partyById.value.get(e.partyId) : undefined;
  const cat = e.categoryId ? categoryById.value.get(e.categoryId) : undefined;
  if (ENTRY_META[e.type].needsParty) return party?.name ?? 'Silinmiş kişi';
  return cat?.name ?? party?.name ?? ENTRY_META[e.type].verb;
}

export function entrySub(e: Entry, withDate = false): string {
  const bits: string[] = [];
  if (withDate) bits.push(formatShort(e.date, today.value));
  const m = ENTRY_META[e.type];
  if (m.needsParty) {
    bits.push(m.verb);
    const cat = e.categoryId ? categoryById.value.get(e.categoryId) : undefined;
    if (cat && e.type === 'alis') bits.push(cat.name);
  } else if (e.type === 'gelir' && e.partyId) {
    bits.push(partyById.value.get(e.partyId)?.name ?? '');
  }
  if (e.method) bits.push(METHOD[e.method]);
  if (e.kdvRate) bits.push(`KDV %${e.kdvRate}`);
  if (e.note) bits.push(e.note);
  return bits.filter(Boolean).join(' · ');
}

export function EntryRow(props: { entry: Entry; withDate?: boolean }) {
  const e = props.entry;
  const isVoid = e.deletedAt !== null;
  return (
    <li>
      <Link to={`/kayit/${e.id}`} class={isVoid ? 'row row--void' : 'row'}>
        <TypeDisc type={e.type} void={isVoid} />
        <div class="row__main">
          <div class="row__title">{entryTitle(e)}</div>
          <div class="row__sub">{entrySub(e, props.withDate)}</div>
        </div>
        <div class="row__end">
          <EntryAmount type={e.type} amount={e.amount} void={isVoid} />
          {isVoid && (
            <div>
              <Stamp />
            </div>
          )}
        </div>
      </Link>
    </li>
  );
}

export function chequeTitle(c: Cheque): string {
  const kind = c.kind === 'cek' ? 'Çek' : 'Senet';
  const party = c.partyId ? partyById.value.get(c.partyId)?.name : '';
  return party ? `${kind} · ${party}` : kind;
}

export function ChequeRow(props: { cheque: Cheque }) {
  const c = props.cheque;
  const level = dueLevel(c.dueDate, today.value);
  const waiting = c.status === 'bekliyor';
  const sub =
    c.status === 'odendi'
      ? c.direction === 'alinan'
        ? 'Tahsil edildi'
        : 'Ödendi'
      : c.status === 'karsiliksiz'
        ? 'Karşılıksız çıktı'
        : c.status === 'ciro'
          ? 'Ciro edildi'
          : null;
  const dueCls = !waiting ? 'due due--far' : level === 'gecti' ? 'due due--late' : level === 'yakin' ? 'due due--soon' : 'due due--far';
  return (
    <li>
      <Link to={`/cek/${c.id}`} class="row">
        <StatusMark status={c.status} level={level} />
        <div class="row__main">
          <div class="row__title">{chequeTitle(c)}</div>
          <div class="row__sub">
            <span class={dueCls}>{sub ?? dueText(c.dueDate, today.value)}</span>
            {' · '}
            {c.direction === 'alinan' ? 'Alınan' : 'Verilen'}
            {c.bank ? ` · ${c.bank}` : ''}
          </div>
        </div>
        <div class="row__end">
          <span class={c.direction === 'alinan' ? 'amt amt--in' : 'amt amt--out'}>{formatTL(c.amount)}</span>
        </div>
        <ChevronRight {...ICON} size={20} class="row__chev" aria-hidden="true" />
      </Link>
    </li>
  );
}
