import { useState } from 'react';
import { View } from 'react-native';
import { saveAccount, useLedger } from '../lib/store';
import { Btn, Chips, Field, Input } from './components';
import { toast } from './feedback';
import { space } from './theme';

const OWN = '__kendi';
const NEW = '__yeni';

/**
 * Which bank account card/transfer money went to: his own main account (null), or an extra
 * one such as a second bank or a relative's account. A new one can be added on the spot.
 */
export function AccountPicker(props: { value: string | null; onChange: (id: string | null) => void; label?: string }) {
  const L = useLedger();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  // An account deleted later still shows on the entries that used it.
  const current = props.value ? L.accountById.get(props.value) : undefined;
  const list = current && current.deletedAt !== null ? [...L.activeAccounts, current] : L.activeAccounts;

  const add = async () => {
    const a = await saveAccount(name);
    setName('');
    setAdding(false);
    props.onChange(a.id);
    toast(`${a.name} eklendi.`);
  };

  return (
    <Field
      label={props.label ?? 'Hangi hesaba?'}
      hint={list.length === 0 && !adding ? 'Para başka bir hesaba (ikinci banka, bir yakınınızın hesabı) geldiyse “Başka hesap” deyin.' : null}
    >
      <Chips
        label="Banka hesabı"
        compact
        scroll
        value={adding ? NEW : props.value ?? OWN}
        onChange={(v) => {
          if (v === NEW) {
            setAdding(true);
            return;
          }
          setAdding(false);
          props.onChange(v === OWN ? null : v);
        }}
        options={[{ value: OWN, label: 'Kendi hesabım' }, ...list.map((a) => ({ value: a.id, label: a.name })), { value: NEW, label: '+ Başka hesap' }]}
      />
      {adding && (
        <View style={{ flexDirection: 'row', gap: space.s2 }}>
          <Input
            style={{ flex: 1 }}
            value={name}
            onChangeText={setName}
            autoFocus
            autoCapitalize="words"
            placeholder="Örn. Ziraat – Ahmet (kardeşim)"
            accessibilityLabel="Hesabın adı"
          />
          <Btn label="Ekle" variant="outline" disabled={name.trim().length < 2} onPress={() => void add()} />
        </View>
      )}
    </Field>
  );
}
