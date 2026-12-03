import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatTL } from '../lib/money';
import type { CostChange } from '../lib/purchase';
import { Icon } from './components';
import { confirmDialog } from './feedback';
import { space, useTheme } from './theme';

export interface CostChoice {
  cost: boolean;
  price: boolean;
}

function CheckRow(props: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { c, type } = useTheme();
  return (
    <Pressable
      onPress={() => props.onChange(!props.value)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: props.value }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 48 }}
    >
      <Icon name={props.value ? 'checkbox-marked' : 'checkbox-blank-outline'} size={28} color={props.value ? c.cobalt : c.ink3} />
      <Text style={[type.body, { color: c.ink, flex: 1 }]}>{props.label}</Text>
    </Pressable>
  );
}

const money = (k: number) => formatTL(k, k % 100 !== 0);

/** The dialog's body. Reports the ticked boxes through `onChange`; the caller reads them when it closes. */
function Body(props: { changes: CostChange[]; initial: CostChoice; onChange: (c: CostChoice) => void }) {
  const { c, type } = useTheme();
  const [cost, setCost] = useState(props.initial.cost);
  const [price, setPrice] = useState(props.initial.price);
  const canRaise = props.changes.some((x) => x.pct !== null);
  return (
    <View style={{ gap: space.s2 }}>
      {props.changes.slice(0, 6).map((x) => (
        <Text key={x.productId} style={[type.body, { color: c.ink2 }]}>
          <Text style={{ color: c.ink, fontFamily: 'Barlow_600SemiBold' }}>{x.name}</Text>: geliş {x.oldCost === null ? 'yok' : money(x.oldCost)} → {money(x.newCost)}
          {x.pct !== null ? ` (%${x.pct.toLocaleString('tr-TR')})` : ''}
        </Text>
      ))}
      {props.changes.length > 6 && <Text style={[type.bodySmall, { color: c.ink3 }]}>…ve {props.changes.length - 6} ürün daha.</Text>}
      <CheckRow
        label="Geliş fiyatını güncelle"
        value={cost}
        onChange={(v) => {
          setCost(v);
          props.onChange({ cost: v, price });
        }}
      />
      {canRaise && (
        <CheckRow
          label="Satış fiyatına da aynı oranda zam yap"
          value={price}
          onChange={(v) => {
            setPrice(v);
            props.onChange({ cost, price: v });
          }}
        />
      )}
    </View>
  );
}

/** After an itemised purchase: asks whether to update cost prices (and raise selling prices). Null if dismissed. */
export async function askCostChanges(changes: CostChange[]): Promise<CostChoice | null> {
  let choice: CostChoice = { cost: true, price: false };
  const ok = await confirmDialog({
    title: changes.length === 1 ? 'Geliş fiyatı değişti' : `${changes.length} ürünün geliş fiyatı değişti`,
    body: <Body changes={changes} initial={choice} onChange={(c) => (choice = c)} />,
    confirm: 'Uygula',
    cancel: 'Dokunma',
  });
  return ok && (choice.cost || choice.price) ? choice : null;
}
