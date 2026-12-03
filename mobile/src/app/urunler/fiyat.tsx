import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDate, toISO } from '../../lib/dates';
import { unitLabel } from '../../lib/excel';
import { bumpPrice, formatQty, margin, priceStep } from '../../lib/ledger';
import { parseStockQty } from '../../lib/stock';
import { formatTL } from '../../lib/money';
import { saveStockCount, setPrices, setStockCountDeleted, useLedger, type PriceField } from '../../lib/store';
import type { Kurus, Product } from '../../lib/types';
import { AmountField, Banner, Btn, Field, Input, Plate, Seg, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, trUpper, useTheme } from '../../ui/theme';

const QUICK = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];

const valueOf = (p: Product | undefined, field: PriceField): Kurus | null => (!p ? null : field === 'price' ? p.price : (p.cost ?? null));

/**
 * Changing a price in as few taps as possible. With sira=1 it walks through the list
 * (the same filter as the product list), so a whole price list can be updated in one sitting.
 */
export default function PriceUpdate() {
  const { id, sira, grup, q, alan } = useLocalSearchParams<{ id?: string; sira?: string; grup?: string; q?: string; alan?: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  // The walk order is fixed when the screen opens, so saving a price never reshuffles it.
  const [order] = useState<string[]>(() => {
    if (!sira) return id ? [id] : [];
    const needle = (q ?? '').toLocaleLowerCase('tr-TR');
    return L.activeProducts
      .filter((p) => !grup || p.group.trim() === grup)
      .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.code.toLocaleLowerCase('tr-TR').includes(needle))
      .map((p) => p.id);
  });
  const [index, setIndex] = useState(0);
  const [changed, setChanged] = useState(0);
  const product = useMemo(() => L.products.find((p) => p.id === order[index]), [L.products, order, index]);
  const [field, setFieldState] = useState<PriceField>(alan === 'gelis' ? 'cost' : 'price');
  const [price, setPrice] = useState<Kurus | null>(valueOf(product, field));
  const isCost = field === 'cost';
  const [counting, setCounting] = useState(false);
  const [countText, setCountText] = useState('');
  const setField = (f: PriceField) => {
    setFieldState(f);
    setPrice(valueOf(product, f));
  };
  const walking = !!sira && order.length > 1;
  const last = index >= order.length - 1;

  if (!product) {
    return (
      <Screen header={<TopBar title="Fiyat" back />}>
        <Banner text="Bu ürün silinmiş olabilir." />
      </Screen>
    );
  }

  const old = valueOf(product, field);
  const what = isCost ? 'geliş fiyatı' : 'fiyatı';
  const fmt = (k: Kurus | null) => (k === null ? 'yazılmamış' : formatTL(k, true));
  const next = (k: number) => {
    if (k >= order.length) {
      toast(changed > 0 ? `${changed} ürünün ${what} güncellendi.` : 'Fiyatlar değişmedi.');
      goBack();
      return;
    }
    setIndex(k);
    setPrice(valueOf(L.products.find((p) => p.id === order[k]), field));
    setCounting(false);
  };

  /** Saves `value` (default: the typed price). A quick-raise tap saves straight away and moves on. */
  const save = async (value: Kurus | null = price) => {
    const price = value;
    if (price === null || price < 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    const before = await setPrices(new Map([[product.id, price]]), field);
    const undo = () => void setPrices(before, field);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const didChange = before.size > 0;
    if (walking) {
      if (didChange) setChanged((n) => n + 1);
      if (!last) {
        if (didChange) toast(`${product.name}: ${fmt(old)} → ${formatTL(price, true)}`, { label: 'Geri al', run: undo }, 3000);
        next(index + 1);
        return;
      }
      toast(`${changed + (didChange ? 1 : 0)} ürünün ${what} güncellendi.`);
      goBack();
      return;
    }
    toast(didChange ? `Yeni ${isCost ? 'geliş fiyatı' : 'fiyat'}: ${formatTL(price, true)}` : 'Fiyat değişmedi.', didChange ? { label: 'Geri al', run: undo } : undefined);
    goBack();
  };

  const profit = margin(product.price, product.cost);
  const level = L.stockLevels.get(product.id);
  const countQty = parseStockQty(countText);
  const saveCount = async () => {
    if (countQty === null) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    const c = await saveStockCount(product.id, countQty);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setCounting(false);
    toast(`${product.name}: stok ${formatQty(countQty)} ${unitLabel(product.unit)}.`, { label: 'Geri al', run: () => void setStockCountDeleted(c.id, true) });
  };
  const footer = walking ? (
    <View style={{ flexDirection: 'row', gap: space.s3 }}>
      <Btn label={last ? 'Bitir' : 'Atla'} variant="outline" style={{ flex: 1 }} onPress={() => next(index + 1)} />
      <Btn label={last ? 'Kaydet, bitir' : 'Kaydet, sonraki'} icon={last ? 'check' : 'arrow-right'} style={{ flex: 2 }} onPress={() => void save()} />
    </View>
  ) : (
    <Btn label={isCost ? 'Geliş fiyatını kaydet' : 'Fiyatı kaydet'} onPress={() => void save()} />
  );

  return (
    <Screen header={<TopBar title={walking ? `Fiyat ${index + 1} / ${order.length}` : 'Fiyat değiştir'} back />} footer={footer}>
      <Plate tone="quiet" style={{ padding: space.s4, gap: 2 }}>
        <Text style={[type.title, { color: c.ink }]}>{product.name}</Text>
        <Text style={[type.bodySmall, { color: c.ink3 }]}>
          {[product.group, `Satış ${formatTL(product.price, true)} / ${unitLabel(product.unit)}`, `Geliş ${fmt(product.cost ?? null)}`].filter(Boolean).join(' · ')}
        </Text>
        {profit && <Text style={[type.bodySmall, { color: c.ink3 }]}>{profit.text}</Text>}
        <Text style={[type.bodySmall, { color: c.ink3 }]}>Son değişiklik: {formatDate(toISO(new Date(product.priceUpdatedAt)))}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s2, marginTop: space.s1 }}>
          <Text style={[type.bodyStrong, { color: level?.needsCount ? c.red : level ? c.ink : c.ink3, flex: 1 }]}>
            {!level ? 'Stok tutulmuyor' : level.needsCount ? 'Sayım gerekli' : `Stok: ${formatQty(level.qty)} ${unitLabel(product.unit)}`}
          </Text>
          <Btn
            label={counting ? 'Vazgeç' : level ? 'Say' : 'Stok gir'}
            icon={counting ? 'close' : 'counter'}
            variant="text"
            compact
            onPress={() => {
              setCountText(level && !level.needsCount ? formatQty(level.qty) : '');
              setCounting(!counting);
            }}
          />
        </View>
        {counting && (
          <View style={{ flexDirection: 'row', gap: space.s2, alignItems: 'center' }}>
            <Input
              style={{ flex: 1 }}
              value={countText}
              onChangeText={setCountText}
              keyboardType="decimal-pad"
              autoFocus
              selectTextOnFocus
              invalid={countText.trim() !== '' && countQty === null}
              accessibilityLabel={`Raftaki miktar (${unitLabel(product.unit)})`}
              placeholder={`Kaç ${unitLabel(product.unit)} var?`}
            />
            <Btn label="Kaydet" compact disabled={countQty === null} onPress={() => void saveCount()} />
          </View>
        )}
      </Plate>

      {/* key: a fresh field per product, so its text and selection reset when walking on. */}
      {/* No autoFocus: most changes are a quick-raise tap, and the keyboard would cover the buttons. */}
      <Seg
        label="Hangi fiyat"
        value={field}
        onChange={setField}
        options={[
          { value: 'price', label: 'Satış fiyatı' },
          { value: 'cost', label: 'Geliş fiyatı' },
        ]}
      />
      <AmountField
        key={`${product.id}-${field}`}
        label={isCost ? 'Yeni geliş fiyatı' : 'Yeni satış fiyatı'}
        value={price}
        onChange={setPrice}
        selectOnFocus
        hint={isCost ? 'Yalnızca siz görürsünüz; katalogda ve fişte çıkmaz.' : undefined}
      />

      {old !== null && old > 0 && (
        <Field label="Hızlı zam" hint={`Dokununca kaydedilir${walking ? ' ve sonraki ürüne geçilir' : ''}. Fiyat yuvarlanır: 100 ₺ üstü tam liraya, 10 ₺ üstü 50 kuruşa.`}>
          <View style={styles.quick}>
            {QUICK.map((pct) => {
              const v = bumpPrice(old, pct, priceStep(old));
              const on = price === v;
              return (
                <Pressable
                  key={pct}
                  onPress={() => {
                    setPrice(v);
                    void save(v);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Yüzde ${pct} zam: ${formatTL(v, true)}`}
                  android_ripple={{ color: c.cobaltTint }}
                  style={[styles.chip, { borderColor: on ? c.cobalt : c.ruleStrong, backgroundColor: on ? c.cobalt : c.plate }]}
                >
                  <Text style={[type.label, { color: on ? '#fff' : c.ink }]}>%{pct}</Text>
                  <Text style={[type.bodySmall, { color: on ? '#fff' : c.ink3, fontVariant: ['tabular-nums'] }]}>{formatTL(v, v % 100 !== 0)}</Text>
                </Pressable>
              );
            })}
          </View>
        </Field>
      )}

      {old !== null && price !== null && price !== old && (
        <Text style={[type.bodyStrong, { color: c.cobaltInk, paddingHorizontal: space.s1 }]}>
          {trUpper(price > old ? 'Zam' : 'İndirim')}: {formatTL(Math.abs(price - old), true)} ({old > 0 ? `%${Math.round((Math.abs(price - old) / old) * 1000) / 10}` : '—'})
        </Text>
      )}

      <Btn label="Ürünün diğer bilgilerini düzenle" icon="pencil-outline" variant="text" onPress={() => router.push(`/urunler/form?id=${product.id}`)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 },
  chip: { minWidth: 92, minHeight: 64, borderWidth: 2, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s3 },
});
