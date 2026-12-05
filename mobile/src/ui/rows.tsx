import { router } from 'expo-router';
import { memo } from 'react';
import { Text, View } from 'react-native';
import { dueText, formatShort } from '../lib/dates';
import { dueLevel, ENTRY_META, formatQty } from '../lib/ledger';
import { formatTL } from '../lib/money';
import type { Category, Cheque, Entry, Party } from '../lib/types';
import { EntryAmount, Row, Stamp, StatusMark, TypeDisc } from './components';
import { useTheme } from './theme';

const METHOD = { nakit: 'Nakit', kart: 'Kart', havale: 'Havale' } as const;

export interface Lookups {
  partyById: Map<string, Party>;
  categoryById: Map<string, Category>;
  today: string;
  /** Extra bank accounts, to name where card/transfer money went. */
  accountById?: Map<string, { name: string }>;
}

export function entryTitle(e: Entry, l: Lookups): string {
  const party = e.partyId ? l.partyById.get(e.partyId) : undefined;
  const cat = e.categoryId ? l.categoryById.get(e.categoryId) : undefined;
  if (ENTRY_META[e.type].needsParty) return party?.name ?? (e.partyId ? 'Silinmiş kişi' : 'Müşteri seçilmedi');
  return cat?.name ?? party?.name ?? ENTRY_META[e.type].verb;
}

export function entrySub(e: Entry, l: Lookups, withDate = false): string {
  const bits: string[] = [];
  if (e.check && e.deletedAt === null) bits.push('Kontrol edilecek');
  if (withDate) bits.push(formatShort(e.date, l.today));
  const m = ENTRY_META[e.type];
  if (m.needsParty) {
    bits.push(m.verb);
    const cat = e.categoryId ? l.categoryById.get(e.categoryId) : undefined;
    if (cat && e.type === 'alis') bits.push(cat.name);
  } else if (e.type === 'gelir' && e.partyId) {
    bits.push(l.partyById.get(e.partyId)?.name ?? '');
  }
  if (e.items?.length) {
    const names = e.items.map((i) => (i.qty === 1 ? i.name : `${formatQty(i.qty)} ${i.name}`));
    bits.push(names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', '));
  }
  if (e.method) bits.push(e.accountId && l.accountById?.get(e.accountId) ? `${METHOD[e.method]} → ${l.accountById.get(e.accountId)!.name}` : METHOD[e.method]);
  if (e.kdvRate) bits.push(`KDV %${e.kdvRate}`);
  if (e.note) bits.push(e.note);
  return bits.filter(Boolean).join(' · ');
}

/** Memoised: a long list re-draws only the rows whose record changed. */
export const EntryRow = memo(function EntryRow(props: { entry: Entry; l: Lookups; withDate?: boolean }) {
  const e = props.entry;
  const isVoid = e.deletedAt !== null;
  return (
    <Row
      onPress={() => router.push(`/kayit/${e.id}`)}
      leading={<TypeDisc type={e.type} void={isVoid} />}
      title={entryTitle(e, props.l)}
      sub={entrySub(e, props.l, props.withDate)}
      dim={isVoid}
      trailing={
        <>
          <EntryAmount type={e.type} amount={e.amount} void={isVoid} />
          {isVoid && <Stamp />}
        </>
      }
    />
  );
});

export function chequeTitle(c: Cheque, partyById: Map<string, Party>): string {
  const kind = c.kind === 'cek' ? 'Çek' : 'Senet';
  const party = c.partyId ? partyById.get(c.partyId)?.name : '';
  return party ? `${kind} · ${party}` : kind;
}

export function ChequeRow(props: { cheque: Cheque; l: Lookups }) {
  const { c, type } = useTheme();
  const q = props.cheque;
  const level = dueLevel(q.dueDate, props.l.today);
  const waiting = q.status === 'bekliyor';
  const settled =
    q.status === 'odendi' ? (q.direction === 'alinan' ? 'Tahsil edildi' : 'Ödendi') : q.status === 'karsiliksiz' ? 'Karşılıksız çıktı' : q.status === 'ciro' ? 'Ciro edildi' : null;
  const dueColor = !waiting ? c.ink3 : level === 'gecti' ? c.red : level === 'yakin' ? c.mustardInk : c.ink3;
  return (
    <Row
      onPress={() => router.push(`/cek/${q.id}`)}
      leading={<StatusMark status={q.status} level={level} />}
      title={chequeTitle(q, props.l.partyById)}
      sub={
        <Text>
          <Text style={[type.bodyStrong, { color: dueColor, fontSize: type.bodySmall.fontSize }]}>{settled ?? dueText(q.dueDate, props.l.today)}</Text>
          {` · ${q.direction === 'alinan' ? 'Alınan' : 'Verilen'}${q.bank ? ` · ${q.bank}` : ''}`}
        </Text>
      }
      trailing={
        <View>
          <Text style={[type.amount, { color: q.direction === 'alinan' ? c.green : c.red, fontVariant: ['tabular-nums'] }]}>{formatTL(q.amount)}</Text>
        </View>
      }
      chevron
    />
  );
}
