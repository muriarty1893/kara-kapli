import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { formatDayHeading, monthRange, weekRange } from '../lib/dates';
import { entryTone, kasaEffect, periodTotals } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { useLedger } from '../lib/store';
import type { Entry } from '../lib/types';
import { Btn, Chips, Empty, List, Plate, SearchBox, Seg, TopBar } from '../ui/components';
import { EntryRow, entrySub, entryTitle } from '../ui/rows';
import { Fab, Screen } from '../ui/shell';
import { space, useTheme } from '../ui/theme';

type Period = 'bugun' | 'hafta' | 'ay' | 'tumu';
type Kind = 'hepsi' | 'in' | 'out' | 'credit';

// Module-level so the filter survives opening a record and coming back.
let lastPeriod: Period = 'ay';
let lastKind: Kind = 'hepsi';
const PAGE = 150;

export default function Records() {
  const L = useLedger();
  const { c, type } = useTheme();
  const [period, setPeriodState] = useState<Period>(lastPeriod);
  const [kind, setKindState] = useState<Kind>(lastKind);
  const [q, setQ] = useState('');
  const setPeriod = (p: Period) => setPeriodState((lastPeriod = p));
  const setKind = (k: Kind) => setKindState((lastKind = k));
  const t = L.today;
  const lookups = { partyById: L.partyById, categoryById: L.categoryById, today: t };

  const [from, to] = useMemo((): [string, string] => {
    if (period === 'bugun') return [t, t];
    if (period === 'hafta') return weekRange(t);
    if (period === 'ay') {
      const [y, m] = t.split('-').map(Number);
      return monthRange(y, m - 1);
    }
    return ['0000-01-01', '9999-12-31'];
  }, [period, t]);

  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const filtered = useMemo(
    () =>
      L.entries
        .filter((e) => e.date >= from && e.date <= to)
        .filter((e) => kind === 'hepsi' || entryTone(e) === kind)
        .filter((e) => !needle || `${entryTitle(e, lookups)} ${entrySub(e, lookups)} ${e.amount / 100}`.toLocaleLowerCase('tr-TR').includes(needle))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [L.entries, from, to, kind, needle, L.partyById, L.categoryById],
  );
  const totals = periodTotals(filtered, from, to);
  const groups: [string, Entry[]][] = [];
  for (const e of filtered.slice(0, PAGE)) {
    const last = groups[groups.length - 1];
    if (last && last[0] === e.date) last[1].push(e);
    else groups.push([e.date, [e]]);
  }

  return (
    <Screen header={<TopBar title="İşlem geçmişi" />} nav="/hareketler" fab={<Fab label="Kayıt ekle" icon="plus" onPress={() => router.push('/ekle')} />}>
      <View style={{ gap: space.s3 }}>
        <Seg
          label="Dönem"
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'bugun', label: 'Bugün' },
            { value: 'hafta', label: 'Hafta' },
            { value: 'ay', label: 'Bu ay' },
            { value: 'tumu', label: 'Tümü' },
          ]}
        />
        <Chips
          label="Tür"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'hepsi', label: 'Hepsi' },
            { value: 'in', label: 'Giren' },
            { value: 'out', label: 'Çıkan' },
            { value: 'credit', label: 'Veresiye / vadeli' },
          ]}
        />
        <SearchBox value={q} onChange={setQ} placeholder="Kişi, not, kategori ara" />
      </View>

      {filtered.length > 0 && (
        <View style={{ flexDirection: 'row', gap: space.s3 }}>
          <Plate tone="quiet" style={{ flex: 1, padding: space.s4 }}>
            <Text style={[type.bodySmall, { color: c.ink2, fontFamily: 'Barlow_600SemiBold' }]}>Kasaya giren</Text>
            <Text style={[type.titleMedium, { color: c.green, fontVariant: ['tabular-nums'] }]}>+{formatTL(totals.kasaIn)}</Text>
          </Plate>
          <Plate tone="quiet" style={{ flex: 1, padding: space.s4 }}>
            <Text style={[type.bodySmall, { color: c.ink2, fontFamily: 'Barlow_600SemiBold' }]}>Kasadan çıkan</Text>
            <Text style={[type.titleMedium, { color: c.red, fontVariant: ['tabular-nums'] }]}>−{formatTL(totals.kasaOut)}</Text>
          </Plate>
        </View>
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
    </Screen>
  );
}
