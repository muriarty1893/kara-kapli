import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDate, toISO } from '../../lib/dates';
import { unitLabel } from '../../lib/excel';
import { bumpPrice, priceStep } from '../../lib/ledger';
import { formatTL } from '../../lib/money';
import { setPrices, useLedger } from '../../lib/store';
import type { Kurus } from '../../lib/types';
import { AmountField, Banner, Btn, Field, Plate, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, trUpper, useTheme } from '../../ui/theme';

const QUICK = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100];

/**
 * Changing a price in as few taps as possible. With sira=1 it walks through the list
 * (the same filter as the product list), so a whole price list can be updated in one sitting.
 */
export default function PriceUpdate() {
  const { id, sira, grup, q } = useLocalSearchParams<{ id?: string; sira?: string; grup?: string; q?: string }>();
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
  const [price, setPrice] = useState<Kurus | null>(product?.price ?? null);
  const walking = !!sira && order.length > 1;
  const last = index >= order.length - 1;

  if (!product) {
    return (
      <Screen header={<TopBar title="Fiyat" back />}>
        <Banner text="Bu ürün silinmiş olabilir." />
      </Screen>
    );
  }

  const old = product.price;
  const next = (k: number) => {
    if (k >= order.length) {
      toast(changed > 0 ? `${changed} ürünün fiyatı güncellendi.` : 'Fiyatlar değişmedi.');
      goBack();
      return;
    }
    setIndex(k);
    setPrice(L.products.find((p) => p.id === order[k])?.price ?? null);
  };

  /** Saves `value` (default: the typed price). A quick-raise tap saves straight away and moves on. */
  const save = async (value: Kurus | null = price) => {
    const price = value;
    if (price === null || price < 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    const before = await setPrices(new Map([[product.id, price]]));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const didChange = before.size > 0;
    if (walking) {
      if (didChange) setChanged((n) => n + 1);
      if (!last) {
        if (didChange) toast(`${product.name}: ${formatTL(old, true)} → ${formatTL(price, true)}`, { label: 'Geri al', run: () => void setPrices(before) }, 3000);
        next(index + 1);
        return;
      }
      toast(`${changed + (didChange ? 1 : 0)} ürünün fiyatı güncellendi.`);
      goBack();
      return;
    }
    toast(didChange ? `Yeni fiyat: ${formatTL(price, true)}` : 'Fiyat değişmedi.', didChange ? { label: 'Geri al', run: () => void setPrices(before) } : undefined);
    goBack();
  };

  const footer = walking ? (
    <View style={{ flexDirection: 'row', gap: space.s3 }}>
      <Btn label={last ? 'Bitir' : 'Atla'} variant="outline" style={{ flex: 1 }} onPress={() => next(index + 1)} />
      <Btn label={last ? 'Kaydet, bitir' : 'Kaydet, sonraki'} icon={last ? 'check' : 'arrow-right'} style={{ flex: 2 }} onPress={() => void save()} />
    </View>
  ) : (
    <Btn label="Fiyatı kaydet" onPress={() => void save()} />
  );

  return (
    <Screen header={<TopBar title={walking ? `Fiyat ${index + 1} / ${order.length}` : 'Fiyat değiştir'} back />} footer={footer}>
      <Plate tone="quiet" style={{ padding: space.s4, gap: 2 }}>
        <Text style={[type.title, { color: c.ink }]}>{product.name}</Text>
        <Text style={[type.bodySmall, { color: c.ink3 }]}>
          {[product.group, `Şu anki fiyat ${formatTL(old, true)} / ${unitLabel(product.unit)}`].filter(Boolean).join(' · ')}
        </Text>
        <Text style={[type.bodySmall, { color: c.ink3 }]}>Son değişiklik: {formatDate(toISO(new Date(product.priceUpdatedAt)))}</Text>
      </Plate>

      {/* key: a fresh field per product, so its text and selection reset when walking on. */}
      {/* No autoFocus: most changes are a quick-raise tap, and the keyboard would cover the buttons. */}
      <AmountField key={product.id} label="Yeni fiyat" value={price} onChange={setPrice} selectOnFocus />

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

      {price !== null && price !== old && (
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
