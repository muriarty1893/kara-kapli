import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { unitLabel } from '../../lib/excel';
import { formatQty } from '../../lib/ledger';
import { parseStockQty } from '../../lib/stock';
import { saveStockCount, useLedger } from '../../lib/store';
import { Banner, Btn, Field, Input, Plate, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

/**
 * Counting the shelf product by product (the same list and filter as the product list):
 * one number each, "Kaydet, sonraki" moves on. The way to start stock for many products at once.
 * With ?id= it counts just that one product (a row tapped in "Stokları düzenle").
 */
export default function StockWalk() {
  const { grup, q, id } = useLocalSearchParams<{ grup?: string; q?: string; id?: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  // The order is fixed when the screen opens, so saving never reshuffles it.
  const [order] = useState<string[]>(() => {
    if (id) return [id];
    const needle = (q ?? '').toLocaleLowerCase('tr-TR');
    return L.activeProducts
      .filter((p) => !grup || p.group.trim() === grup)
      .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.code.toLocaleLowerCase('tr-TR').includes(needle))
      .map((p) => p.id);
  });
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState(0);
  const textFor = (id: string | undefined) => {
    const level = id ? L.stockLevels.get(id) : undefined;
    return level && !level.needsCount ? formatQty(level.qty) : '';
  };
  const [text, setText] = useState(() => textFor(order[0]));
  const product = L.products.find((p) => p.id === order[index]);
  const last = index >= order.length - 1;

  if (!product) {
    return (
      <Screen header={<TopBar title="Stok say" back />}>
        <Banner text="Sayılacak ürün yok." />
      </Screen>
    );
  }

  const qty = parseStockQty(text);
  const level = L.stockLevels.get(product.id);
  const unit = unitLabel(product.unit);

  const finish = (n: number) => {
    toast(n === 0 ? 'Stok kaydedilmedi.' : order.length === 1 ? 'Stok kaydedildi.' : `${n} ürünün stoğu kaydedildi.`);
    goBack();
  };
  const next = (n: number) => {
    if (last) return finish(n);
    setIndex(index + 1);
    setText(textFor(order[index + 1]));
  };
  const save = async () => {
    if (qty === null) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    await saveStockCount(product.id, qty);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSaved(saved + 1);
    next(saved + 1);
  };

  return (
    <Screen
      header={<TopBar title={order.length === 1 ? 'Stok' : `Stok say ${index + 1} / ${order.length}`} back />}
      footer={
        <View style={{ flexDirection: 'row', gap: space.s3 }}>
          <Btn label={order.length === 1 ? 'Vazgeç' : last ? 'Bitir' : 'Atla'} variant="outline" style={{ flex: 1 }} onPress={() => (order.length === 1 ? goBack() : next(saved))} />
          <Btn label={order.length === 1 ? 'Kaydet' : last ? 'Kaydet, bitir' : 'Kaydet, sonraki'} icon={last ? 'check' : 'arrow-right'} style={{ flex: 2 }} disabled={qty === null} onPress={() => void save()} />
        </View>
      }
    >
      <Plate tone="quiet" style={{ padding: space.s4, gap: 2 }}>
        <Text style={[type.title, { color: c.ink }]}>{product.name}</Text>
        <Text style={[type.bodySmall, { color: level?.needsCount ? c.red : c.ink3 }]}>
          {[product.group, !level ? 'Stok tutulmuyor' : level.needsCount ? 'Sayım gerekli' : `Şu an ${formatQty(level.qty)} ${unit}`].filter(Boolean).join(' · ')}
        </Text>
      </Plate>
      {/* key: a fresh field per product, so its text and selection reset when walking on. */}
      <Field label={`Rafta kaç ${unit} var?`} hint={order.length === 1 ? undefined : 'Bilmiyorsanız “Atla”ya dokunun; o ürünün stoğu değişmez.'}>
        <Input
          key={product.id}
          value={text}
          onChangeText={setText}
          keyboardType="decimal-pad"
          autoFocus
          selectTextOnFocus
          invalid={text.trim() !== '' && qty === null}
          accessibilityLabel={`${product.name}: rafta kaç ${unit} var`}
          style={{ fontSize: 28, fontFamily: 'Barlow_700Bold' }}
        />
      </Field>
    </Screen>
  );
}
