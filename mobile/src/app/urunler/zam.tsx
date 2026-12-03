import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { bumpPrice, priceStep } from '../../lib/ledger';
import { formatTL } from '../../lib/money';
import { setPrices, useLedger } from '../../lib/store';
import type { Kurus } from '../../lib/types';
import { Btn, Chips, Field, Input, List, Row, Seg, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

const ALL = '__hepsi';
type Direction = 'zam' | 'indirim';
type Rounding = 'akilli' | 'lira' | 'yok';
/** Which price the change is applied to. */
type Target = 'satis' | 'gelis' | 'ikisi';

const TARGET_TEXT: Record<Target, string> = { satis: 'satış fiyatına', gelis: 'geliş fiyatına', ikisi: 'satış ve geliş fiyatına' };

/** Raises (or lowers) many prices or costs by one percentage, with a preview and one-tap undo. */
export default function BulkPrice() {
  const { grup, alan } = useLocalSearchParams<{ grup?: string; alan?: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  const [group, setGroup] = useState(grup && L.productGroups.includes(grup) ? grup : ALL);
  const [target, setTarget] = useState<Target>(alan === 'gelis' ? 'gelis' : 'satis');
  const [dir, setDir] = useState<Direction>('zam');
  const [pctText, setPctText] = useState('10');
  const [rounding, setRounding] = useState<Rounding>('akilli');
  const pct = Number(pctText.replace(',', '.'));
  // Up to %100 either way from the ready picks; a typed zam may go higher (prices doubling and more).
  const valid = Number.isFinite(pct) && pct > 0 && pct <= (dir === 'zam' ? 500 : 100);
  const signed = dir === 'zam' ? pct : -pct;
  const doPrice = target !== 'gelis';
  const doCost = target !== 'satis';
  const anyCost = L.activeProducts.some((p) => (p.cost ?? 0) > 0);

  const targets = useMemo(() => L.activeProducts.filter((p) => group === ALL || p.group.trim() === group), [L.activeProducts, group]);
  const { prices, costs } = useMemo(() => {
    const prices = new Map<string, Kurus>();
    const costs = new Map<string, Kurus>();
    if (!valid) return { prices, costs };
    const bump = (k: Kurus) => bumpPrice(k, signed, rounding === 'akilli' ? priceStep(k) : rounding === 'lira' ? 100 : 1);
    for (const p of targets) {
      if (doPrice && bump(p.price) !== p.price) prices.set(p.id, bump(p.price));
      // A product without a cost has nothing to raise.
      if (doCost && p.cost && bump(p.cost) !== p.cost) costs.set(p.id, bump(p.cost));
    }
    return { prices, costs };
  }, [targets, signed, rounding, valid, doPrice, doCost]);
  const changing = targets.filter((p) => prices.has(p.id) || costs.has(p.id));

  const apply = async () => {
    if (!valid || changing.length === 0) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    const ok = await confirmDialog({
      title: `${changing.length} ürünün ${TARGET_TEXT[target]} %${pct} ${dir === 'zam' ? 'zam' : 'indirim'} yapılsın mı?`,
      body: 'Eski satışların tutarı değişmez; yalnızca bundan sonraki fiyatlar değişir. Hemen ardından “Geri al” ile eski fiyatlara dönebilirsiniz.',
      confirm: dir === 'zam' ? 'Zam yap' : 'İndirim yap',
    });
    if (!ok) return;
    const beforePrices = await setPrices(prices, 'price');
    const beforeCosts = await setPrices(costs, 'cost');
    const undo = async () => {
      await setPrices(beforePrices, 'price');
      await setPrices(beforeCosts, 'cost');
      toast('Eski fiyatlara dönüldü.');
    };
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    toast(`${changing.length} ürünün fiyatı güncellendi.`, { label: 'Geri al', run: () => void undo() }, 10_000);
    goBack();
  };

  const money = (k: Kurus) => formatTL(k, k % 100 !== 0);
  const change = (label: string | null, from: Kurus, to: Kurus) => (
    <Text style={[type.bodyStrong, { color: c.ink, fontVariant: ['tabular-nums'], textAlign: 'right' }]}>
      <Text style={{ color: c.ink3, fontFamily: 'Barlow_400Regular' }}>
        {label ? `${label} ` : ''}
        {money(from)} →{' '}
      </Text>
      {money(to)}
    </Text>
  );
  const groupLabel = `${group === ALL ? 'Bütün ürünler' : group}${target === 'satis' ? '' : target === 'gelis' ? ' · geliş fiyatı' : ' · satış ve geliş'}`;
  return (
    <Screen
      header={<TopBar title="Toplu zam" back />}
      footer={
        <Btn
          label={valid && changing.length > 0 ? `${changing.length} ürüne %${pct} ${dir === 'zam' ? 'zam yap' : 'indirim yap'}` : valid ? 'Değişen fiyat yok' : 'Oranı yazın'}
          disabled={!valid || changing.length === 0}
          onPress={apply}
        />
      }
    >
      {L.productGroups.length > 0 && (
        <Field label="Hangi ürünler?">
          <Chips label="Grup" value={group} onChange={setGroup} options={[{ value: ALL, label: 'Hepsi' }, ...L.productGroups.map((g) => ({ value: g, label: g }))]} />
        </Field>
      )}
      {(anyCost || target !== 'satis') && (
        <Field label="Hangi fiyat?" hint={doCost ? 'Geliş fiyatı yazılmamış ürünler atlanır.' : null}>
          <Seg
            label="Hangi fiyat"
            value={target}
            onChange={setTarget}
            options={[
              { value: 'satis', label: 'Satış' },
              { value: 'gelis', label: 'Geliş' },
              { value: 'ikisi', label: 'İkisi de' },
            ]}
          />
        </Field>
      )}
      <Field label="Zam mı, indirim mi?">
        <Seg
          label="Yön"
          value={dir}
          onChange={setDir}
          options={[
            { value: 'zam', label: 'Zam' },
            { value: 'indirim', label: 'İndirim' },
          ]}
        />
      </Field>
      <Field label="Yüzde kaç?" error={pctText.trim() && !valid ? (dir === 'indirim' && pct > 100 ? 'İndirim en çok %100 olabilir.' : 'Geçerli bir oran yazın, örneğin 10.') : null}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3 }}>
          <Text style={[type.headlineSmall, { color: c.ink2 }]}>%</Text>
          <Input
            value={pctText}
            onChangeText={(v) => setPctText(v.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad"
            accessibilityLabel="Yüzde"
            style={{ flex: 1, fontSize: 28, fontFamily: 'Barlow_700Bold' }}
            selectTextOnFocus
          />
        </View>
        <Chips label="Hazır oranlar" value={pctText} onChange={setPctText} options={['5', '10', '15', '20', '25', '30', '40', '50', '75', '100'].map((v) => ({ value: v, label: `%${v}` }))} />
      </Field>
      <Field label="Yuvarlama">
        <Seg
          label="Yuvarlama"
          value={rounding}
          onChange={setRounding}
          options={[
            { value: 'akilli', label: 'Fiyata göre' },
            { value: 'lira', label: 'Tam lira' },
            { value: 'yok', label: 'Kuruşuna kadar' },
          ]}
        />
      </Field>

      <Field label={`Önizleme: ${groupLabel}`} hint={changing.length > 8 ? `…ve ${changing.length - 8} ürün daha.` : null}>
        {changing.length === 0 ? (
          <Text style={[type.body, { color: c.ink3 }]}>
            {targets.length === 0 ? 'Bu grupta ürün yok.' : target === 'gelis' && !targets.some((p) => p.cost) ? 'Bu ürünlerin geliş fiyatı yazılmamış.' : 'Bu oranla değişen fiyat yok.'}
          </Text>
        ) : (
          <List>
            {changing.slice(0, 8).map((p) => (
              <Row
                key={p.id}
                title={p.name}
                trailing={
                  <View style={{ alignItems: 'flex-end' }}>
                    {prices.has(p.id) && change(target === 'ikisi' ? 'Satış' : null, p.price, prices.get(p.id)!)}
                    {costs.has(p.id) && change(target === 'ikisi' ? 'Geliş' : null, p.cost!, costs.get(p.id)!)}
                  </View>
                }
              />
            ))}
          </List>
        )}
      </Field>
    </Screen>
  );
}
