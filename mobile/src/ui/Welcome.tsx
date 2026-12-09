import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { buildDemo } from '../lib/demo';
import { addData, getState, updateSettings } from '../lib/store';
import { Brand } from './Brand';
import { Btn, Field, Input } from './components';
import { toast } from './feedback';
import { restoreFromPicker } from './restore';
import { space, useTheme } from './theme';

export function Welcome() {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const start = async (withDemo: boolean) => {
    setBusy(true);
    const s = getState();
    if (withDemo) await addData(buildDemo(s.today, s.categories.filter((x) => x.deletedAt === null)));
    await updateSettings({ businessName: name.trim(), onboarded: true });
    toast(withDemo ? 'Örnek verilerle açıldı. Ana sayfadan istediğiniz an silebilirsiniz.' : 'Defteriniz hazır. İlk kaydı yeşil düğmeyle yazın.');
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.ground }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: c.cobalt, paddingTop: insets.top + space.s7, paddingBottom: space.s7, alignItems: 'center', paddingHorizontal: space.s5 }}>
        <Brand />
      </View>
      <View style={{ padding: space.s4, paddingBottom: insets.bottom + space.s5, gap: space.s5 }}>
        <Text style={[type.headline, { color: c.ink, fontFamily: 'Barlow_700Bold', fontSize: 32 }]} accessibilityRole="header">
          Hoş geldiniz
        </Text>
        <Text style={[type.body, { color: c.ink2 }]}>
          Satışları, tahsilatları, veresiyeleri ve toptancı borçlarını buraya yazın. Kim ne kadar borçlu, kime ne kadar borcunuz var, kasada ne var; hepsi bir bakışta.
          Kayıtlar varsayılan olarak yalnızca bu telefonda kalır; isteğe bağlı Bulut yedeği sonradan açabilirsiniz.
        </Text>
        <Field label="Adınız" hint="Sonra Ayarlar’dan değiştirebilirsiniz.">
          <Input value={name} onChangeText={setName} placeholder="Örn. Mehmet" autoCapitalize="words" accessibilityLabel="Adınız" />
        </Field>
        <View style={{ gap: space.s3 }}>
          <Btn label="Defteri aç" disabled={busy} onPress={() => start(false)} />
          <Btn label="Önce örnek verilerle deneyin" variant="outline" disabled={busy} onPress={() => start(true)} />
          <Btn label="Eski telefonumdan taşı" icon="cellphone-arrow-down" variant="text" disabled={busy} onPress={() => void restoreFromPicker(false)} />
        </View>
      </View>
    </ScrollView>
  );
}
