import { router } from 'expo-router';
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { unitLabel } from '../../lib/excel';
import { formatQty } from '../../lib/ledger';
import { formatTL } from '../../lib/money';
import type { StockLevel } from '../../lib/stock';
import { useLedger } from '../../lib/store';
import { Btn, Chips, Disc, Empty, List, Row, SearchBox, TopBar } from '../../ui/components';
import { importFromExcel } from '../../ui/excelActions';
import { Fab, Screen, useGrowingLimit } from '../../ui/shell';
import type { Product } from '../../lib/types';
import { space, useTheme } from '../../ui/theme';

/** Memoised: typing in the search box re-draws only rows that come or go. */
const ProductRow = memo(function ProductRow({ product: p, stock }: { product: Product; stock?: StockLevel }) {
  const { c, type } = useTheme();
  return (
    <Row
      onPress={() => router.push(`/urunler/fiyat?id=${p.id}`)}
      leading={<Disc icon="tag-outline" tone="cobalt" />}
      title={p.name}
      sub={
        [p.group, p.code, p.cost ? `Geliş ${formatTL(p.cost, p.cost % 100 !== 0)}` : '', stock ? (stock.needsCount ? 'Sayım gerekli' : `Stok ${formatQty(stock.qty)}`) : '']
          .filter(Boolean)
          .join(' · ') || undefined
      }
      accessibilityLabel={`${p.name}, ${formatTL(p.price, true)} ${unitLabel(p.unit)} başına. Fiyatı değiştir.`}
      trailing={
        <>
          <Text style={[type.amount, { color: c.ink, fontVariant: ['tabular-nums'] }]}>{formatTL(p.price, p.price % 100 !== 0)}</Text>
          <Text style={[type.bodySmall, { color: c.ink3 }]}>/ {unitLabel(p.unit)}</Text>
        </>
      }
    />
  );
});

const ALL = '__hepsi';
let lastGroup = ALL;

/**
 * The catalogue: what he sells and what it costs. Tapping a product goes straight to its price,
 * because changing prices is what this list is used for most.
 */
export default function Products() {
  const L = useLedger();
  const { c, type } = useTheme();
  const [q, setQ] = useState('');
  const [group, setGroupState] = useState(L.productGroups.includes(lastGroup) ? lastGroup : ALL);
  const setGroup = (g: string) => setGroupState((lastGroup = g));
  // Typing stays instant; the list follows a moment later.
  const needle = useDeferredValue(q.trim().toLocaleLowerCase('tr-TR'));
  const list = useMemo(
    () =>
      L.activeProducts
        .filter((p) => group === ALL || p.group.trim() === group)
        .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.code.toLocaleLowerCase('tr-TR').includes(needle)),
    [L.activeProducts, group, needle],
  );
  const groupParam = group === ALL ? '' : group;
  const shown = useGrowingLimit(Math.min(list.length, 300));

  return (
    <Screen
      header={<TopBar title="Ürünler" />}
      nav="/urunler"
      fab={<Fab label="Ürün ekle" icon="plus" onPress={() => router.push(`/urunler/form?grup=${encodeURIComponent(groupParam)}`)} />}
    >
      {L.activeProducts.length === 0 ? (
        <Empty
          icon="tag-multiple-outline"
          title="Henüz ürün yok"
          body="Sattığınız malları fiyatlarıyla buraya ekleyin. Satış yaparken listeden seçersiniz, toplam kendiliğinden çıkar. Elinizde Excel’de fiyat listesi varsa tek seferde yükleyin."
          action={
            <View style={{ gap: space.s3, alignSelf: 'stretch' }}>
              <Btn label="Ürün ekle" icon="plus" onPress={() => router.push('/urunler/form')} />
              <Btn label="Excel’den yükle" icon="file-excel-outline" variant="outline" onPress={() => void importFromExcel()} />
            </View>
          }
        />
      ) : (
        <>
          {/* One tight block: the screen's own gap between four lone buttons wasted a third of the view. */}
          <View style={{ gap: space.s2 }}>
            <View style={{ flexDirection: 'row', gap: space.s2 }}>
              <Btn
                label="Sırayla fiyat gir"
                icon="tag-arrow-right-outline"
                variant="outline"
                dense
                style={{ flex: 1 }}
                onPress={() => list.length > 0 && router.push(`/urunler/fiyat?sira=1&grup=${encodeURIComponent(groupParam)}&q=${encodeURIComponent(q.trim())}`)}
              />
              <Btn label="Toplu zam" icon="percent-outline" variant="outline" dense style={{ flex: 1 }} onPress={() => router.push(`/urunler/zam?grup=${encodeURIComponent(groupParam)}`)} />
            </View>
            <View style={{ flexDirection: 'row', gap: space.s2 }}>
              <Btn
                label="Stokları düzenle"
                icon="package-variant-closed"
                variant="outline"
                dense
                style={{ flex: 1 }}
                onPress={() => router.push(`/urunler/stok?grup=${encodeURIComponent(groupParam)}&q=${encodeURIComponent(q.trim())}`)}
              />
              <Btn
                label="Katalog gönder"
                icon="book-open-variant"
                variant="outline"
                dense
                style={{ flex: 1 }}
                accessibilityLabel="Müşteriye katalog gönder"
                onPress={() => router.push(`/katalog?grup=${encodeURIComponent(groupParam)}`)}
              />
            </View>
          </View>

          <View style={{ gap: space.s3 }}>
            {L.activeProducts.length > 5 && <SearchBox value={q} onChange={setQ} placeholder="Ürün adı ya da kodu ara" />}
            {L.productGroups.length > 0 && (
              <Chips label="Grup" compact scroll value={group} onChange={setGroup} options={[{ value: ALL, label: 'Hepsi' }, ...L.productGroups.map((g) => ({ value: g, label: g }))]} />
            )}
          </View>

          {list.length === 0 ? (
            <Empty title="Bu aramada ürün yok" body="Başka bir isim deneyin ya da yeni ürün ekleyin." />
          ) : (
            <>
              <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
                {list.length} ürün · Fiyatı değiştirmek için ürüne dokunun.
              </Text>
              <List>
                {list.slice(0, shown).map((p) => (
                  <ProductRow key={p.id} product={p} stock={L.stockLevels.get(p.id)} />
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
