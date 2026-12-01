import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { formatTL, kdvOfGross, kdvOfNet } from '../lib/money';
import type { Kurus } from '../lib/types';
import { AmountField, Field, Plate, Seg, TopBar } from '../ui/components';
import { Screen } from '../ui/shell';
import { space, useTheme } from '../ui/theme';

export default function KdvCalc() {
  const { c, type } = useTheme();
  const [amount, setAmount] = useState<Kurus | null>(null);
  const [rate, setRate] = useState('20');
  const [mode, setMode] = useState<'dahil' | 'haric'>('dahil');
  const r = Number(rate);
  const a = amount ?? 0;
  const kdv = mode === 'dahil' ? kdvOfGross(a, r) : kdvOfNet(a, r);
  const net = mode === 'dahil' ? a - kdv : a;
  const gross = mode === 'dahil' ? a : a + kdv;
  const row = (label: string, value: string, total = false) => (
    <View style={[styles.row, total && { borderTopWidth: 2, borderTopColor: c.ink, paddingTop: space.s3 }]}>
      <Text style={[total ? type.bodyStrong : type.body, { color: total ? c.ink : c.ink2, flex: 1 }]}>{label}</Text>
      <Text style={[total ? type.headlineSmall : type.titleMedium, { color: c.ink, fontFamily: 'Barlow_600SemiBold', fontVariant: ['tabular-nums'] }]}>{value}</Text>
    </View>
  );
  return (
    <Screen header={<TopBar title="KDV hesapla" back />}>
      <Field label="Yazdığınız tutar">
        <Seg
          label="Tutar türü"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'dahil', label: 'KDV dahil' },
            { value: 'haric', label: 'KDV hariç' },
          ]}
        />
      </Field>
      <AmountField value={amount} onChange={setAmount} autoFocus label={mode === 'dahil' ? 'KDV dahil tutar' : 'KDV hariç tutar'} />
      <Field label="KDV oranı">
        <Seg
          label="KDV oranı"
          value={rate}
          onChange={setRate}
          options={[
            { value: '1', label: '%1' },
            { value: '10', label: '%10' },
            { value: '20', label: '%20' },
          ]}
        />
      </Field>
      <Plate style={{ padding: space.s5, gap: space.s3 }}>
        {row('KDV hariç (matrah)', formatTL(net, true))}
        {row(`KDV (%${r})`, formatTL(kdv, true))}
        {row('KDV dahil toplam', formatTL(gross, true), true)}
      </Plate>
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'baseline', gap: space.s3 } });
