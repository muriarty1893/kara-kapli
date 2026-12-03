import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDays, formatDate, MONTHS, MONTHS_SHORT, monthRange, weekRange, WEEKDAYS, fromISO } from '../../lib/dates';
import { byCategory, formatQty, grossProfit, kdvSummary, periodTotals, profitBy, salesBreakdown, topProducts, yearSeries, type CategorySlice } from '../../lib/ledger';
import { unitLabel } from '../../lib/excel';
import { formatTL } from '../../lib/money';
import { useLedger } from '../../lib/store';
import { Btn, Empty, IconBtn, List, Plate, Row, Section, Seg, TopBar } from '../../ui/components';
import { exportEntriesToExcel } from '../../ui/excelActions';
import { History } from '../../ui/History';
import { Fab, Screen } from '../../ui/shell';
import { space, trUpper, useTheme } from '../../ui/theme';

type Mode = 'gun' | 'hafta' | 'ay' | 'yil' | 'tumu';
type View_ = 'ozet' | 'islemler';
let lastMode: Mode = 'ay';
let lastView: View_ = 'ozet';

/** The shop's enamel price board: label on the left, figure on the right, a rule above the total. */
function Board(props: { rows: { label: string; value: string; color?: string }[]; total: { label: string; value: string; color?: string } }) {
  const { c, type } = useTheme();
  return (
    <Plate style={{ padding: space.s5, gap: space.s3 }}>
      {props.rows.map((r) => (
        <View key={r.label} style={styles.boardRow}>
          <Text style={[type.body, { color: c.ink2, flex: 1 }]}>{r.label}</Text>
          <Text style={[type.titleMedium, { color: r.color ?? c.ink, fontFamily: 'Barlow_600SemiBold', fontVariant: ['tabular-nums'] }]}>{r.value}</Text>
        </View>
      ))}
      <View style={[styles.boardRow, { borderTopWidth: 2, borderTopColor: c.ink, paddingTop: space.s3 }]}>
        <Text style={[type.bodyStrong, { color: c.ink, flex: 1 }]}>{props.total.label}</Text>
        <Text style={[type.headlineSmall, { color: props.total.color ?? c.ink, fontVariant: ['tabular-nums'] }]}>{props.total.value}</Text>
      </View>
    </Plate>
  );
}

function Bars(props: { slices: CategorySlice[]; total: number; color: string }) {
  const { c, type } = useTheme();
  // One scale for the whole list: the largest slice fills the track.
  const max = Math.max(1, ...props.slices.map((s) => s.total));
  return (
    <Plate tone="quiet" style={{ padding: space.s4, gap: space.s4 }}>
      {props.slices.map((s) => (
        <View key={s.categoryId ?? 'none'} accessible accessibilityLabel={`${s.name}: ${formatTL(s.total)}`}>
          <View style={styles.boardRow}>
            <Text style={[type.bodyStrong, { color: c.ink, flex: 1 }]}>{s.name}</Text>
            <Text style={[type.bodyStrong, { color: c.ink, fontVariant: ['tabular-nums'] }]}>
              {formatTL(s.total)} <Text style={{ color: c.ink3, fontFamily: 'Barlow_400Regular' }}>%{props.total ? Math.round((s.total / props.total) * 100) : 0}</Text>
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: c.ground2, marginTop: 6 }]}>
            <View style={[styles.fill, { width: `${(s.total / max) * 100}%`, backgroundColor: props.color }]} />
          </View>
        </View>
      ))}
    </Plate>
  );
}

export default function Reports() {
  const L = useLedger();
  const { c, type } = useTheme();
  const { gorunum } = useLocalSearchParams<{ gorunum?: string }>();
  const [view, setViewState] = useState<View_>(gorunum === 'islemler' ? 'islemler' : gorunum === 'ozet' ? 'ozet' : lastView);
  const setView = (v: View_) => setViewState((lastView = v));
  // The tab stays mounted: a later link from Ana sayfa arrives as a new parameter.
  const [seenGorunum, setSeenGorunum] = useState(gorunum);
  if (gorunum !== seenGorunum) {
    setSeenGorunum(gorunum);
    if (gorunum === 'islemler' || gorunum === 'ozet') setViewState(gorunum);
  }
  useEffect(() => {
    if (gorunum) router.setParams({ gorunum: undefined });
  }, [gorunum]);
  const [searching, setSearching] = useState(false);
  const [ty, tm] = L.today.split('-').map(Number);
  const [mode, setModeState] = useState<Mode>(lastMode);
  const setMode = (m: Mode) => setModeState((lastMode = m));
  const [cur, setCur] = useState({ y: ty, m: tm - 1 });
  // Day and week browse by an anchor date; month and year by `cur`.
  const [day, setDay] = useState(L.today);
  const isMonth = mode === 'ay';
  const [from, to] =
    mode === 'tumu'
      ? ['0000-01-01', '9999-12-31']
      : mode === 'gun'
        ? [day, day]
        : mode === 'hafta'
          ? weekRange(day)
          : isMonth
            ? monthRange(cur.y, cur.m)
            : [`${cur.y}-01-01`, `${cur.y}-12-31`];
  // Eight passes over every record: worked out once per period, not on every tap.
  const { totals, sales, profit, best, expense, income, kdv } = useMemo(() => {
    const cats = [...L.categoryById.values()];
    return {
      totals: periodTotals(L.entries, from, to),
      sales: salesBreakdown(L.entries, from, to),
      profit: grossProfit(L.entries, from, to),
      best: topProducts(L.entries, from, to, 8),
      expense: byCategory(L.entries, cats, from, to, 'gider'),
      income: byCategory(L.entries, cats, from, to, 'gelir'),
      kdv: kdvSummary(L.entries, from, to),
    };
  }, [L.entries, L.categoryById, from, to]);
  const series = useMemo(() => yearSeries(L.entries, cur.y), [L.entries, cur.y]);
  const [profitView, setProfitView] = useState<'group' | 'product'>('group');
  const profitRows = useMemo(() => {
    const groupOf = new Map(L.products.map((p) => [p.id, p.group]));
    return profitBy(L.entries, from, to, profitView, (id) => (id && groupOf.get(id)) || '').slice(0, 10);
  }, [L.entries, L.products, from, to, profitView]);
  const yearMax = Math.max(1, ...series.flatMap((p) => [p.income, p.expense]));
  const label =
    mode === 'tumu'
      ? 'Bütün kayıtlar'
      : mode === 'gun'
      ? day === L.today
        ? 'Bugün'
        : `${WEEKDAYS[fromISO(day).getDay()]} ${formatDate(day)}`
      : mode === 'hafta'
        ? `${formatDate(from).replace(/ \d{4}$/, '')} – ${formatDate(to)}`
        : isMonth
          ? `${MONTHS[cur.m]} ${cur.y}`
          : String(cur.y);
  const atPresent = mode === 'gun' ? day >= L.today : mode === 'hafta' ? to >= L.today : isMonth ? cur.y === ty && cur.m === tm - 1 : cur.y === ty;
  const unitWord = mode === 'gun' ? 'gün' : mode === 'hafta' ? 'hafta' : isMonth ? 'ay' : 'yıl';

  const step = (d: number) => {
    if (mode === 'gun') setDay(addDays(day, d));
    else if (mode === 'hafta') setDay(addDays(day, d * 7));
    else if (isMonth) {
      const n = cur.m + d;
      setCur({ y: cur.y + Math.floor(n / 12), m: ((n % 12) + 12) % 12 });
    } else setCur({ y: cur.y + d, m: cur.m });
  };

  const exportXlsx = () =>
    exportEntriesToExcel(`kara-kapli-${from}${from !== to ? `_${to}` : ''}.xlsx`, {
      entries: L.entries.filter((e) => e.date >= from && e.date <= to),
      accountById: L.accountById,
      partyById: L.partyById,
      categoryById: L.categoryById,
    });

  return (
    <Screen
      header={
        <TopBar
          title="Raporlar ve işlemler"
          right={
            view === 'islemler' ? (
              <IconBtn icon={searching ? 'close' : 'magnify'} label={searching ? 'Aramayı kapat' : 'İşlemlerde ara'} color={c.onCobalt} onPress={() => setSearching(!searching)} />
            ) : undefined
          }
        />
      }
      nav="/raporlar"
      fab={view === 'islemler' ? <Fab label="Kayıt ekle" icon="plus" onPress={() => router.push('/ekle')} /> : undefined}
    >
      {/* One compact filter block: what to see, which period, and the period itself. */}
      <View style={{ gap: space.s2 }}>
        <Seg
          label="Görünüm"
          compact
          value={view}
          onChange={setView}
          options={[
            { value: 'ozet', label: 'Özet' },
            { value: 'islemler', label: 'İşlemler' },
          ]}
        />
        <Seg
          label="Dönem"
          compact
          value={mode}
          onChange={setMode}
          options={[
            { value: 'gun', label: 'Gün' },
            { value: 'hafta', label: 'Hafta' },
            { value: 'ay', label: 'Ay' },
            { value: 'yil', label: 'Yıl' },
            { value: 'tumu', label: 'Tümü' },
          ]}
        />
        {mode !== 'tumu' && (
          <View style={styles.stepper}>
            <IconBtn icon="chevron-left" label={`Önceki ${unitWord}`} color={c.ink} rippleLight onPress={() => step(-1)} />
            <Text style={[type.titleMedium, { color: c.ink, flex: 1, textAlign: 'center' }]} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit>
              {trUpper(label)}
            </Text>
            <View style={{ opacity: atPresent ? 0.3 : 1 }} pointerEvents={atPresent ? 'none' : 'auto'}>
              <IconBtn icon="chevron-right" label={`Sonraki ${unitWord}`} color={c.ink} rippleLight onPress={() => step(1)} />
            </View>
          </View>
        )}
      </View>

      {view === 'islemler' ? (
        <History from={from} to={to} searching={searching} />
      ) : totals.count === 0 ? (
        <Empty title={`${label} için kayıt yok`} body="Oklarla başka bir döneme bakın." />
      ) : (
        <>
          <Board
            rows={[
              { label: 'Satış ve gelirler', value: formatTL(totals.income), color: c.green },
              { label: 'Giderler ve alışlar', value: `−${formatTL(totals.expense)}`, color: c.red },
            ]}
            total={{ label: totals.net >= 0 ? 'Kâr' : 'Zarar', value: `${totals.net < 0 ? '−' : ''}${formatTL(Math.abs(totals.net))}`, color: totals.net >= 0 ? c.green : c.red }}
          />
          <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
            Veresiye satışlar satışa, vadeli alışlar gidere sayılır. Kasaya giren: {formatTL(totals.kasaIn)}, kasadan çıkan: {formatTL(totals.kasaOut)}.
          </Text>

          <Section title="Satış ve tahsilat">
            <Board
              rows={[
                { label: 'Peşin satış', value: formatTL(sales.cash) },
                { label: 'Veresiye satış', value: formatTL(sales.credit) },
                { label: 'Tahsilat (borç ödeyenler)', value: formatTL(sales.collected), color: c.green },
                { label: 'Toptancılara ödenen', value: `${sales.paidOut > 0 ? '−' : ''}${formatTL(sales.paidOut)}`, color: sales.paidOut > 0 ? c.red : undefined },
              ]}
              total={{ label: `Toplam satış (${sales.saleCount})`, value: formatTL(sales.cash + sales.credit) }}
            />
          </Section>

          {profit.revenue > 0 ? (
            <Section title="Satışlardan kâr">
              <Board
                rows={[
                  { label: 'Satış', value: formatTL(profit.revenue) },
                  { label: 'Malın geliş fiyatı', value: `−${formatTL(profit.cost)}`, color: c.red },
                ]}
                total={{
                  label: profit.profit >= 0 ? `Kâr (satışın %${Math.round((profit.profit / profit.revenue) * 100)}’i)` : 'Zarar',
                  value: `${profit.profit < 0 ? '−' : ''}${formatTL(Math.abs(profit.profit))}`,
                  color: profit.profit >= 0 ? c.green : c.red,
                }}
              />
              <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
                Satılan malın kârı; kira, elektrik gibi giderler düşülmeden.
                {profit.unknown > 0 ? ` Geliş fiyatı bilinmeyen ${formatTL(profit.unknown)} satış hesaba katılmadı.` : ''}
              </Text>
              <Seg
                label="Kâr dökümü"
                compact
                value={profitView}
                onChange={setProfitView}
                options={[
                  { value: 'group', label: 'Gruplar' },
                  { value: 'product', label: 'Ürünler' },
                ]}
              />
              <List>
                {profitRows.map((r) => (
                  <Row
                    key={r.key}
                    title={r.name || 'Grupsuz'}
                    sub={`Satış ${formatTL(r.revenue)} · %${r.pct.toLocaleString('tr-TR')}`}
                    accessibilityLabel={`${r.name || 'Grupsuz'}: satış ${formatTL(r.revenue)}, ${r.profit < 0 ? 'zarar' : 'kâr'} ${formatTL(Math.abs(r.profit))}`}
                    trailing={
                      <Text style={[type.bodyStrong, { color: r.profit < 0 ? c.red : c.green, fontVariant: ['tabular-nums'] }]}>
                        {r.profit < 0 ? '−' : ''}
                        {formatTL(Math.abs(r.profit))}
                      </Text>
                    }
                  />
                ))}
              </List>
            </Section>
          ) : (
            sales.cash + sales.credit > 0 && (
              <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
                Satışlardan kârı görmek için ürünlere geliş fiyatı yazın. Bundan sonraki satışlarda kâr burada çıkar.
              </Text>
            )
          )}

          {best.length > 0 && (
            <Section title="En çok satanlar">
              <List>
                {best.map((b, i) => (
                  <Row
                    key={b.key}
                    title={`${i + 1}. ${b.name}`}
                    sub={[`${formatQty(b.qty)} ${unitLabel(b.unit)}`, b.profit !== null && `${b.profit >= 0 ? 'Kâr' : 'Zarar'} ${formatTL(Math.abs(b.profit))}`].filter(Boolean).join(' · ')}
                    trailing={<Text style={[type.bodyStrong, { color: c.ink, fontVariant: ['tabular-nums'] }]}>{formatTL(b.total)}</Text>}
                  />
                ))}
              </List>
            </Section>
          )}

          {mode === 'yil' && (
            <Section title="Aylar">
              <View style={{ flexDirection: 'row', gap: space.s4, paddingHorizontal: space.s1 }}>
                <Legend color={c.green} label="Satış" />
                <Legend color={c.red} label="Gider" />
                <Text style={[type.bodySmall, { color: c.ink2 }]}>Sağda kâr / zarar</Text>
              </View>
              <Plate tone="quiet" style={{ paddingVertical: space.s1 }}>
                {series.map((p, i) => {
                  const net = p.income - p.expense;
                  const empty = p.income === 0 && p.expense === 0;
                  return (
                    <Pressable
                      key={p.month0}
                      onPress={() => {
                        setCur({ y: cur.y, m: p.month0 });
                        setMode('ay');
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${MONTHS[p.month0]}: satış ${formatTL(p.income)}, gider ${formatTL(p.expense)}`}
                      android_ripple={{ color: c.cobaltTint }}
                      style={[styles.month, i > 0 && { borderTopWidth: 1, borderTopColor: c.rule }]}
                    >
                      <Text style={[type.legend, { color: c.ink, width: 44 }]}>{trUpper(MONTHS_SHORT[p.month0])}</Text>
                      <View style={{ flex: 1, gap: 4 }}>
                        <View style={[styles.track, { backgroundColor: c.ground2, height: 10 }]}>
                          <View style={[styles.fill, { width: `${(p.income / yearMax) * 100}%`, backgroundColor: c.green }]} />
                        </View>
                        <View style={[styles.track, { backgroundColor: c.ground2, height: 10 }]}>
                          <View style={[styles.fill, { width: `${(p.expense / yearMax) * 100}%`, backgroundColor: c.red }]} />
                        </View>
                      </View>
                      <Text style={[type.bodyStrong, { minWidth: 108, textAlign: 'right', color: empty ? c.ink3 : net >= 0 ? c.green : c.red, fontVariant: ['tabular-nums'] }]}>
                        {empty ? '—' : `${net < 0 ? '−' : '+'}${formatTL(Math.abs(net))}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </Plate>
            </Section>
          )}

          {expense.length > 0 && (
            <Section title="Para nereye gitti?">
              <Bars slices={expense} total={totals.expense} color={c.red} />
            </Section>
          )}
          {income.length > 0 && (
            <Section title="Para nereden geldi?">
              <Bars slices={income} total={totals.income} color={c.green} />
            </Section>
          )}
          {kdv.tracked > 0 && (
            <Section title="KDV">
              <Board
                rows={[
                  { label: 'Satışlardaki KDV', value: formatTL(kdv.sales) },
                  { label: 'Alışlardaki KDV', value: `−${formatTL(kdv.purchases)}` },
                ]}
                total={{ label: kdv.payable >= 0 ? 'Ödenecek KDV' : 'Devreden KDV', value: formatTL(Math.abs(kdv.payable)) }}
              />
              <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
                Yalnızca KDV oranı seçilmiş {kdv.tracked} kayıttan hesaplandı. Beyanname için muhasebecinize danışın.
              </Text>
            </Section>
          )}
          <Btn label="Bu dönemi Excel’e aktar" icon="file-excel-outline" variant="outline" onPress={() => void exportXlsx()} />
        </>
      )}
    </Screen>
  );
}

function Legend(props: { color: string; label: string }) {
  const { c, type } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 14, height: 10, borderRadius: 3, backgroundColor: props.color }} />
      <Text style={[type.bodySmall, { color: c.ink2 }]}>{props.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  boardRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.s3 },
  track: { height: 12, borderRadius: 6, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  month: { flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s3, paddingHorizontal: space.s4, minHeight: 56 },
});
