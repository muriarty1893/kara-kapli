import { router, useLocalSearchParams } from 'expo-router';
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { unitLabel } from '../../lib/excel';
import { formatQty } from '../../lib/ledger';
import type { StockLevel } from '../../lib/stock';
import { useLedger } from '../../lib/store';
import type { Product } from '../../lib/types';
import { Btn, Chips, Disc, Empty, List, Row, SearchBox, TopBar } from '../../ui/components';
import { Screen, useGrowingLimit } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

const StockRow = memo(function StockRow({ product: p, stock }: { product: Product; stock?: StockLevel }) {
  const { c, type } = useTheme();
  const unit = unitLabel(p.unit);
  const state = !stock ? 'Stok tutulmuyor' : stock.needsCount ? 'Sayım gerekli' : '';
  return (
    <Row
      onPress={() => router.push(`/urunler/sayim?id=${p.id}`)}
      leading={<Disc icon="package-variant-closed" tone={stock?.needsCount ? 'out' : 'cobalt'} />}
      title={p.name}
      sub={[p.group, p.code, state].filter(Boolean).join(' · ') || undefined}
      accessibilityLabel={`${p.name}: ${stock && !stock.needsCount ? `${formatQty(stock.qty)} ${unit}` : state}. Stoğu değiştir.`}
      trailing={
        stock && !stock.needsCount ? (
          <>
            <Text style={[type.amount, { color: c.ink, fontVariant: ['tabular-nums'] }]}>{formatQty(stock.qty)}</Text>
            <Text style={[type.bodySmall, { color: c.ink3 }]}>{unit}</Text>
          </>
        ) : (
          <Text style={[type.bodySmall, { color: stock ? c.red : c.ink3 }]}>{stock ? 'Say' : '—'}</Text>
        )
      }
    />
  );
});

const ALL = '__hepsi';

/**
 * Stock for every product at a glance. A row opens that one product's count; "Sırayla say"
 * walks the whole (filtered) list one number at a time.
 */
export default function StockList() {
  const params = useLocalSearchParams<{ grup?: string; q?: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  const [q, setQ] = useState(params.q ?? '');
  const [group, setGroup] = useState(params.grup && L.productGroups.includes(params.grup) ? params.grup : ALL);
  const needle = useDeferredValue(q.trim().toLocaleLowerCase('tr-TR'));
  const list = useMemo(
    () =>
      L.activeProducts
        .filter((p) => group === ALL || p.group.trim() === group)
        .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.code.toLocaleLowerCase('tr-TR').includes(needle)),
    [L.activeProducts, group, needle],
  );
  const shown = useGrowingLimit(Math.min(list.length, 300));
  const toCount = list.filter((p) => L.stockLevels.get(p.id)?.needsCount).length;
  const groupParam = group === ALL ? '' : group;

  return (
    <Screen header={<TopBar title="Stokları düzenle" back />}>
      {L.activeProducts.length === 0 ? (
        <Empty icon="package-variant-closed" title="Henüz ürün yok" body="Önce Ürünler sayfasından ürün ekleyin." />
      ) : (
        <>
          <View style={{ gap: space.s3 }}>
            <Btn
              label={list.length > 1 ? `Sırayla say (${list.length} ürün)` : 'Sırayla say'}
              icon="counter"
              compact
              disabled={list.length === 0}
              onPress={() => router.push(`/urunler/sayim?grup=${encodeURIComponent(groupParam)}&q=${encodeURIComponent(q.trim())}`)}
            />
            {L.activeProducts.length > 5 && <SearchBox value={q} onChange={setQ} placeholder="Ürün adı ya da kodu ara" />}
            {L.productGroups.length > 0 && (
              <Chips label="Grup" compact scroll value={group} onChange={setGroup} options={[{ value: ALL, label: 'Hepsi' }, ...L.productGroups.map((g) => ({ value: g, label: g }))]} />
            )}
          </View>

          {list.length === 0 ? (
            <Empty title="Bu aramada ürün yok" body="Başka bir isim deneyin." />
          ) : (
            <>
              <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
                {list.length} ürün{toCount > 0 ? ` · ${toCount} tanesinde sayım gerekli` : ''} · Değiştirmek için ürüne dokunun.
              </Text>
              <List>
                {list.slice(0, shown).map((p) => (
                  <StockRow key={p.id} product={p} stock={L.stockLevels.get(p.id)} />
                ))}
              </List>
              {list.length > 300 && (
                <Text style={[type.bodySmall, { color: c.ink3, textAlign: 'center' }]}>İlk 300 ürün gösteriliyor. Aramayla daraltın.</Text>
              )}
            </>
          )}
        </>
      )}
    </Screen>
  );
}
