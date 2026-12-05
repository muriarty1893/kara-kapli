import { useState } from 'react';
import { Text } from 'react-native';
import { DEFAULT_SHOP_NAME } from '../../lib/documents';
import { updateSettings, useLedger } from '../../lib/store';
import type { ShopInfo } from '../../lib/types';
import { Btn, Field, Input, Section, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

/** The shop's details, printed at the top of statements and receipts. Every field is optional. */
export default function ShopScreen() {
  const L = useLedger();
  const { c, type } = useTheme();
  const [f, setF] = useState<ShopInfo>(L.settings.shop);
  const set = (k: keyof ShopInfo) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const save = async () => {
    const trimmed = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])) as unknown as ShopInfo;
    await updateSettings({ shop: trimmed });
    toast('Dükkân bilgileri kaydedildi.');
    goBack();
  };

  return (
    <Screen header={<TopBar title="Dükkân bilgileri" back />} footer={<Btn label="Kaydet" onPress={() => void save()} />}>
      <Text style={[type.body, { color: c.ink2, paddingHorizontal: space.s1 }]}>
        Hesap ekstresi ve fişlerin üstünde görünür. Boş bıraktıklarınız yazılmaz.
      </Text>
      <Section title="Dükkân">
        <Field label="Dükkân ya da firma adı" hint={L.settings.businessName ? `Boş bırakırsanız “${L.settings.businessName}” yazılır.` : null}>
          <Input value={f.name} onChangeText={set('name')} autoCapitalize="words" placeholder={DEFAULT_SHOP_NAME} accessibilityLabel="Dükkân ya da firma adı" />
        </Field>
        <Field label="Telefon">
          <Input value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="0xxx xxx xx xx" accessibilityLabel="Dükkân telefonu" />
        </Field>
        <Field label="Adres">
          <Input value={f.address} onChangeText={set('address')} multiline autoCapitalize="words" accessibilityLabel="Dükkân adresi" />
        </Field>
      </Section>
      <Section title="Vergi">
        <Field label="Vergi dairesi">
          <Input value={f.taxOffice} onChangeText={set('taxOffice')} autoCapitalize="words" placeholder="Örn. Kadıköy" accessibilityLabel="Vergi dairesi" />
        </Field>
        <Field label="Vergi no ya da TC kimlik no">
          <Input value={f.taxNumber} onChangeText={set('taxNumber')} keyboardType="number-pad" maxLength={11} accessibilityLabel="Vergi numarası ya da TC kimlik numarası" />
        </Field>
      </Section>
      <Section title="Diğer (varsa)">
        <Field label="Faks">
          <Input value={f.fax} onChangeText={set('fax')} keyboardType="phone-pad" accessibilityLabel="Faks" />
        </Field>
        <Field label="E-posta">
          <Input value={f.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} accessibilityLabel="E-posta" />
        </Field>
        <Field label="Web sitesi">
          <Input value={f.website} onChangeText={set('website')} keyboardType="url" autoCapitalize="none" autoCorrect={false} accessibilityLabel="Web sitesi" />
        </Field>
      </Section>
    </Screen>
  );
}
