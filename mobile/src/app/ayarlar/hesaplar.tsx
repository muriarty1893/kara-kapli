import { useState } from 'react';
import { Text, View } from 'react-native';
import { formatTL } from '../../lib/money';
import { saveAccount, setAccountDeleted, useLedger } from '../../lib/store';
import { Btn, Disc, Field, IconBtn, Input, List, Row, Section, TopBar } from '../../ui/components';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

/** Extra bank accounts: a second bank, a relative's account money is sent to, and so on. */
export default function Accounts() {
  const L = useLedger();
  const { c, type } = useTheme();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const own = L.kasa.banka - [...L.accountMoney.values()].reduce((a, b) => a + b, 0);

  return (
    <Screen header={<TopBar title="Banka hesapları" back />}>
      <Text style={[type.body, { color: c.ink2 }]}>
        Havale ya da kartla gelen para bazen kendi hesabınıza değil, ikinci bir bankaya ya da bir yakınınızın hesabına gider. Bu hesapları buraya ekleyin; tahsilat ve satış
        yazarken “Hangi hesaba?” diye seçersiniz.
      </Text>
      <List>
        <Row leading={<Disc icon="bank-outline" tone="cobalt" />} title="Kendi hesabım" sub="Ana hesap" trailing={<Text style={[type.amount, { color: c.ink }]}>{formatTL(own)}</Text>} />
        {L.activeAccounts.map((a) =>
          editing === a.id ? (
            <View key={a.id} style={{ flexDirection: 'row', gap: space.s2, padding: space.s3 }}>
              <Input style={{ flex: 1 }} value={editName} onChangeText={setEditName} autoFocus accessibilityLabel="Hesabın adı" />
              <Btn
                label="Kaydet"
                variant="outline"
                disabled={editName.trim().length < 2}
                onPress={async () => {
                  await saveAccount(editName, a.note, a.id);
                  setEditing(null);
                }}
              />
            </View>
          ) : (
            <Row
              key={a.id}
              leading={<Disc icon="bank-transfer-in" tone="cobalt" />}
              title={a.name}
              sub={`${formatTL(L.accountMoney.get(a.id) ?? 0)} · adını değiştirmek için dokunun`}
              onPress={() => {
                setEditing(a.id);
                setEditName(a.name);
              }}
              trailing={
                <IconBtn
                  icon="trash-can-outline"
                  label={`${a.name} hesabını sil`}
                  color={c.red}
                  rippleLight
                  onPress={async () => {
                    const ok = await confirmDialog({
                      title: `${a.name} silinsin mi?`,
                      body: 'Listeden kalkar. Bu hesaba yazılmış eski kayıtlar ve tutarları durur.',
                      confirm: 'Sil',
                      danger: true,
                    });
                    if (!ok) return;
                    await setAccountDeleted(a.id, true);
                    toast(`${a.name} silindi.`, { label: 'Geri al', run: () => void setAccountDeleted(a.id, false) });
                  }}
                />
              }
            />
          ),
        )}
      </List>
      <Section title="Yeni hesap">
        <Field label="Hesabın adı" hint="Hangi banka, kimin hesabı: kolayca tanıyacağınız bir ad.">
          <View style={{ flexDirection: 'row', gap: space.s2 }}>
            <Input style={{ flex: 1 }} value={name} onChangeText={setName} autoCapitalize="words" placeholder="Örn. Ziraat – Ahmet (kardeşim)" accessibilityLabel="Hesabın adı" />
            <Btn
              label="Ekle"
              disabled={name.trim().length < 2}
              onPress={async () => {
                const a = await saveAccount(name);
                setName('');
                toast(`${a.name} eklendi.`);
              }}
            />
          </View>
        </Field>
      </Section>
    </Screen>
  );
}
