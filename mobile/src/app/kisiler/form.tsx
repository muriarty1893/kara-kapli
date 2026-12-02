import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { formatTL } from '../../lib/money';
import { saveOpeningBalance, saveParty, setPartyDeleted, useLedger } from '../../lib/store';
import type { Kurus, PartyKind } from '../../lib/types';
import { AmountField, Btn, Field, Input, Seg, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';

export default function PartyForm() {
  const { id, tur } = useLocalSearchParams<{ id?: string; tur?: string }>();
  const L = useLedger();
  const existing = id ? L.parties.find((p) => p.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [address, setAddress] = useState(existing?.address ?? '');
  const [kind, setKind] = useState<PartyKind>(existing?.kind ?? (tur === 'tedarikci' ? 'tedarikci' : 'musteri'));
  const [note, setNote] = useState(existing?.note ?? '');
  const [opening, setOpening] = useState<Kurus | null>(null);
  // Who owes whom; follows the kind until he picks one himself.
  const [openDir, setOpenDir] = useState<'alacak' | 'borc' | null>(null);
  const dir = openDir ?? (kind === 'musteri' ? 'alacak' : 'borc');
  const [tried, setTried] = useState(false);
  const nameError = tried && name.trim().length < 2 ? 'Adını yazın.' : null;
  const dup = !existing && L.activeParties.some((p) => p.name.toLocaleLowerCase('tr-TR') === name.trim().toLocaleLowerCase('tr-TR'));

  const submit = async () => {
    setTried(true);
    if (name.trim().length < 2) return;
    const saved = await saveParty({ ...(existing ?? {}), name: name.trim(), phone: phone.trim(), address: address.trim(), kind, note: note.trim() });
    if (!existing && opening && opening > 0) await saveOpeningBalance(saved.id, dir === 'alacak' ? opening : -opening);
    toast(
      existing
        ? 'Değişiklik kaydedildi.'
        : opening && opening > 0
          ? `${saved.name} eklendi, ${formatTL(opening, true)} ${dir === 'alacak' ? 'borcuyla' : 'alacağıyla'}.`
          : `${saved.name} eklendi.`,
    );
    if (existing) goBack();
    else router.replace(`/kisiler/${saved.id}`);
  };

  return (
    <Screen header={<TopBar title={existing ? 'Kişiyi düzenle' : 'Yeni kişi'} back />} footer={<Btn label={existing ? 'Değişikliği kaydet' : 'Kişiyi kaydet'} onPress={submit} />}>
      <Field label="Kim?">
        <Seg
          label="Kişi türü"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'musteri', label: 'Müşteri' },
            { value: 'tedarikci', label: 'Toptancı / satıcı' },
          ]}
        />
      </Field>
      <Field label="Adı soyadı ya da firma adı" error={nameError} hint={dup ? 'Bu isimde biri zaten var. Yine de ekleyebilirsiniz.' : null}>
        <Input value={name} onChangeText={setName} autoCapitalize="words" invalid={!!nameError} accessibilityLabel="Adı soyadı ya da firma adı" autoFocus={!existing} />
      </Field>
      <Field label="Telefon (isteğe bağlı)" hint="WhatsApp ile borç hatırlatmak için gerekir.">
        <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="05xx xxx xx xx" accessibilityLabel="Telefon" />
      </Field>
      <Field label="Adres (isteğe bağlı)" hint="Mahalle, sokak, kapı no, ilçe. Haritada göstermek için kullanılır.">
        <Input value={address} onChangeText={setAddress} multiline autoCapitalize="words" placeholder="Örn. Cumhuriyet Mah. Atatürk Cad. No 5, Merkez" accessibilityLabel="Adres" />
      </Field>
      {!existing && (
        <Field label="Şu anki bakiyesi (isteğe bağlı)" hint="Deftere başlamadan önceki borç ya da alacak. Boş bırakırsanız hesabı sıfırdan başlar.">
          <AmountField label="Bakiye" value={opening} onChange={setOpening} hint="Örn. eski defterdeki borcu" />
          {opening !== null && opening > 0 && (
            <Seg
              label="Kim kime borçlu?"
              value={dir}
              onChange={setOpenDir}
              options={[
                { value: 'alacak', label: 'O bize borçlu' },
                { value: 'borc', label: 'Biz ona borçluyuz' },
              ]}
            />
          )}
        </Field>
      )}
      <Field label="Not (isteğe bağlı)">
        <Input value={note} onChangeText={setNote} multiline placeholder="Örn. Ayın 15’inde öder" accessibilityLabel="Not" />
      </Field>

      {existing && existing.deletedAt === null && (
        <Btn
          label="Kişiyi sil"
          variant="danger"
          onPress={async () => {
            const b = L.balances.get(existing.id) ?? 0;
            const ok = await confirmDialog({
              title: `${existing.name} silinsin mi?`,
              body:
                b !== 0
                  ? `Bu kişinin ${formatTL(Math.abs(b))} açık hesabı var. Silerseniz listeden kalkar ama geçmiş kayıtları ve toplamlar durur.`
                  : 'Listeden kalkar. Geçmiş kayıtları durur; isterseniz geri getirebilirsiniz.',
              confirm: 'Sil',
              danger: true,
            });
            if (!ok) return;
            await setPartyDeleted(existing.id, true);
            toast(`${existing.name} silindi.`, { label: 'Geri al', run: () => void setPartyDeleted(existing.id, false) });
            router.dismissTo('/kisiler');
          }}
        />
      )}
    </Screen>
  );
}
