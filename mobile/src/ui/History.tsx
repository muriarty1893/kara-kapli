import { router } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { formatDayHeading } from '../lib/dates';
import { entryTone, kasaEffect, periodTotals } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { useLedger } from '../lib/store';
import type { Entry } from '../lib/types';
import { Btn, Chips, Empty, List, Plate, SearchBox } from './components';
import { EntryRow, entrySub, entryTitle } from './rows';
import { useGrowingLimit } from './shell';
import { space, useTheme } from './theme';

type Kind = 'hepsi' | 'in' | 'out' | 'credit' | 'satis' | 'tahsilat';
// Module-level so the filter survives opening a record and coming back.
let lastKind: Kind = 'hepsi';
const PAGE = 150;

/** Every entry in a period, newest first, grouped by day: the transaction history (işlem geçmişi). */
export function History(props: { from: string; to: string; searching: boolean }) {
  const L = useLedger();
  const { c, type } = useTheme();
  const [kind, setKindState] = useState<Kind>(lastKind);
  const [q, setQ] = useState('');
  if (!props.searching && q) setQ('');
  const setKind = (k: Kind) => setKindState((lastKind = k));
  const t = L.today;
  const { from, to } = props;
  const lookups = useMemo(
    () => ({ partyById: L.partyById, categoryById: L.categoryById, accountById: L.accountById, today: t }),
    [L.partyById, L.categoryById, L.accountById, t],
  );
  const limit = useGrowingLimit(PAGE);

  // The chip and the search box answer at once; the long list catches up a moment later.
  const needle = useDeferredValue(q.trim().toLocaleLowerCase('tr-TR'));
  const shownKind = useDeferredValue(kind);
  const filtered = useMemo(
    () =>
      L.entries
        .filter((e) => e.date >= from && e.date <= to)
        .filter((e) =>
          shownKind === 'hepsi'
            ? true
            : shownKind === 'satis'
              ? e.type === 'gelir' || e.type === 'veresiye' || e.type === 'iade'
              : shownKind === 'tahsilat'
                ? e.type === 'tahsilat'
                : entryTone(e) === shownKind,
        )
        .filter((e) => !needle || `${entryTitle(e, lookups)} ${entrySub(e, lookups)} ${e.amount / 100}`.toLocaleLowerCase('tr-TR').includes(needle))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [L.entries, from, to, shownKind, needle, lookups],
  );
  const totals = useMemo(() => periodTotals(filtered, from, to), [filtered, from, to]);
  const groups: [string, Entry[]][] = [];
  for (const e of filtered.slice(0, limit)) {
    const last = groups[groups.length - 1];
    if (last && last[0] === e.date) last[1].push(e);
    else groups.push([e.date, [e]]);
  }

  return (
    <>
      {props.searching && <SearchBox value={q} onChange={setQ} placeholder="Kişi, ürün, not, tutar ara" />}
      <Chips
            label="Tür"
            compact
            scroll
            value={kind}
            onChange={setKind}
            options={[
              { value: 'hepsi', label: 'Hepsi' },
              { value: 'satis', label: 'Satış' },
              { value: 'tahsilat', label: 'Tahsilat' },
              { value: 'in', label: 'Giren' },
              { value: 'out', label: 'Çıkan' },
              { value: 'credit', label: 'Veresiye / vadeli' },
            ]}
          />
      {filtered.length > 0 && (
        <Plate tone="quiet" style={{ flexDirection: 'row', paddingVertical: space.s2, paddingHorizontal: space.s4, gap: space.s3, alignItems: 'center' }}>
          <Text style={[type.bodySmall, { color: c.ink2, flex: 1 }]}>{filtered.length} işlem</Text>
          <Text style={[type.bodyStrong, { color: c.green, fontVariant: ['tabular-nums'] }]}>+{formatTL(totals.kasaIn)}</Text>
          <Text style={[type.bodyStrong, { color: c.red, fontVariant: ['tabular-nums'] }]}>−{formatTL(totals.kasaOut)}</Text>
        </Plate>
      )}

      {filtered.length === 0 ? (
        <Empty
          icon="format-list-bulleted"
          title={needle ? 'Aramaya uyan kayıt yok' : 'Bu dönemde kayıt yok'}
          body={needle ? 'Başka bir kelime deneyin ya da dönemi “Tümü” yapın.' : 'Yukarıdan dönemi değiştirin ya da yeni bir kayıt ekleyin.'}
          action={!needle ? <Btn label="Kayıt ekle" onPress={() => router.push('/ekle')} /> : undefined}
        />
      ) : (
        groups.map(([date, list]) => {
          const dayNet = list.reduce((s, e) => s + (e.deletedAt ? 0 : kasaEffect(e)), 0);
          return (
            <View key={date} style={{ gap: space.s2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: space.s1 }}>
                <Text style={[type.bodyStrong, { color: c.ink }]} accessibilityRole="header">
                  {formatDayHeading(date, t)}
                </Text>
                {dayNet !== 0 && (
                  <Text style={[type.bodySmall, { color: c.ink3, fontVariant: ['tabular-nums'] }]}>
                    Kasa {dayNet > 0 ? '+' : '−'}
                    {formatTL(Math.abs(dayNet))}
                  </Text>
                )}
              </View>
              <List>
                {list.map((e) => (
                  <EntryRow key={e.id} entry={e} l={lookups} />
                ))}
              </List>
            </View>
          );
        })
      )}
      {filtered.length > PAGE && (
        <Text style={[type.bodySmall, { color: c.ink3, textAlign: 'center' }]}>En yeni {PAGE} kayıt gösteriliyor. Daha eskisi için dönemi daraltın ya da arayın.</Text>
      )}
    </>
  );
}
