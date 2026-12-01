import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { dueText, formatDate } from '../../lib/dates';
import { dueLevel } from '../../lib/ledger';
import { formatTL } from '../../lib/money';
import { saveCheque, setChequeDeleted, setChequeStatus, useLedger } from '../../lib/store';
import type { ChequeDirection, ChequeKind, ChequeStatus, Kurus } from '../../lib/types';
import { AmountField, Banner, Btn, Field, Icon, Input, Plate, Seg, StatusMark, TopBar } from '../../ui/components';
import { DateField, goBack, PartyPicker } from '../../ui/EntryForm';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, trUpper, useTheme } from '../../ui/theme';

export default function ChequeForm() {
  const { id, kisi } = useLocalSearchParams<{ id: string; kisi?: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  const existing = id !== 'yeni' ? L.cheques.find((q) => q.id === id) : undefined;
  const preParty = kisi ? L.activeParties.find((p) => p.id === kisi) : undefined;
  const [kind, setKind] = useState<ChequeKind>(existing?.kind ?? 'cek');
  const [direction, setDirection] = useState<ChequeDirection>(existing?.direction ?? (preParty?.kind === 'tedarikci' ? 'verilen' : 'alinan'));
  const [amount, setAmount] = useState<Kurus | null>(existing?.amount ?? null);
  const [dueDate, setDueDate] = useState(existing?.dueDate ?? '');
  const [partyId, setPartyId] = useState<string | null>(existing?.partyId ?? kisi ?? null);
  const [bank, setBank] = useState(existing?.bank ?? '');
  const [number, setNumber] = useState(existing?.number ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [book, setBook] = useState(true);
  const [tried, setTried] = useState(false);

  if (id !== 'yeni' && !existing) {
    return (
      <Screen header={<TopBar title="Bulunamadı" back />}>
        <Banner text="Bu çek veya senet silinmiş olabilir." />
      </Screen>
    );
  }

  const kindWord = kind === 'cek' ? 'Çek' : 'Senet';
  const amountError = tried && (!amount || amount <= 0) ? 'Tutarı yazın.' : null;
  const dateError = tried && !dueDate ? 'Vade tarihini seçin.' : null;

  const submit = async () => {
    setTried(true);
    if (!amount || amount <= 0 || !dueDate) return;
    const saved = await saveCheque({
      ...(existing ?? {}),
      kind,
      direction,
      amount,
      dueDate,
      partyId,
      bank: kind === 'cek' ? bank.trim() : '',
      number: number.trim(),
      status: existing?.status ?? 'bekliyor',
      settledOn: existing?.settledOn ?? null,
      note: note.trim(),
    });
    toast(existing ? 'Değişiklik kaydedildi.' : `${kindWord} kaydedildi. ${dueText(saved.dueDate, L.today)}.`);
    goBack();
  };

  const changeStatus = async (status: ChequeStatus) => {
    if (!existing) return;
    await setChequeStatus(existing.id, status, book);
    const msg: Record<ChequeStatus, string> = {
      odendi: direction === 'alinan' ? 'Tahsil edildi olarak işaretlendi.' : 'Ödendi olarak işaretlendi.',
      karsiliksiz: 'Karşılıksız olarak işaretlendi.',
      ciro: 'Ciro edildi olarak işaretlendi.',
      bekliyor: 'Yeniden bekliyor durumunda.',
    };
    toast(msg[status] + (status === 'odendi' && book ? ' Kasaya işlendi.' : ''));
  };

  const statusText = existing
    ? existing.status === 'bekliyor'
      ? dueText(existing.dueDate, L.today)
      : existing.status === 'odendi'
        ? `${direction === 'alinan' ? 'Tahsil edildi' : 'Ödendi'}${existing.settledOn ? ' · ' + formatDate(existing.settledOn) : ''}`
        : existing.status === 'karsiliksiz'
          ? 'Karşılıksız çıktı'
          : 'Ciro edildi'
    : '';

  return (
    <Screen header={<TopBar title={existing ? `${kindWord} ayrıntısı` : 'Yeni çek / senet'} back />} footer={<Btn label={existing ? 'Değişikliği kaydet' : 'Kaydet'} onPress={submit} />}>
      {existing && (
        <Plate style={{ padding: space.s5, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
            <StatusMark status={existing.status} level={dueLevel(existing.dueDate, L.today)} />
            <Text style={[type.legend, { color: c.ink2 }]}>{trUpper(statusText)}</Text>
          </View>
          <Text style={[type.headline, { color: direction === 'alinan' ? c.green : c.red, fontVariant: ['tabular-nums'] }]}>{formatTL(existing.amount)}</Text>
          <Text style={[type.bodySmall, { color: c.ink2 }]}>Vade: {formatDate(existing.dueDate)}</Text>
        </Plate>
      )}

      {existing?.status === 'bekliyor' && (
        <View style={{ gap: space.s3 }}>
          <View style={{ flexDirection: 'row', gap: space.s3 }}>
            <Btn label={direction === 'alinan' ? 'Tahsil edildi' : 'Ödendi'} variant="green" style={{ flex: 1 }} onPress={() => changeStatus('odendi')} />
            <Btn
              label="Karşılıksız"
              variant="danger"
              style={{ flex: 1 }}
              onPress={async () => {
                const ok = await confirmDialog({
                  title: 'Karşılıksız mı çıktı?',
                  body: 'Çek/senet karşılıksız olarak işaretlenir. Kişinin borcu değişmez.',
                  confirm: 'Evet, karşılıksız',
                  danger: true,
                });
                if (ok) await changeStatus('karsiliksiz');
              }}
            />
          </View>
          <Pressable
            onPress={() => setBook(!book)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: book }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 48 }}
          >
            <Icon name={book ? 'checkbox-marked' : 'checkbox-blank-outline'} size={28} color={c.dark ? c.cobaltInk : c.cobalt} />
            <Text style={[type.bodyStrong, { color: c.ink, flex: 1 }]}>
              {direction === 'alinan' ? 'Tahsil edilince parayı kasaya işle' : 'Ödenince parayı kasadan düş'}
            </Text>
          </Pressable>
          {direction === 'alinan' && <Btn label="Başkasına ciro ettim" variant="text" onPress={() => changeStatus('ciro')} />}
        </View>
      )}
      {existing && existing.status !== 'bekliyor' && <Btn label="Yeniden “bekliyor” yap" variant="outline" onPress={() => changeStatus('bekliyor')} />}

      <Field label="Ne?">
        <Seg
          label="Tür"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'cek', label: 'Çek' },
            { value: 'senet', label: 'Senet' },
          ]}
        />
      </Field>
      <Field label="Aldınız mı, verdiniz mi?">
        <Seg
          label="Yön"
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'alinan', label: 'Aldım' },
            { value: 'verilen', label: 'Verdim' },
          ]}
        />
      </Field>
      <AmountField value={amount} onChange={setAmount} error={amountError} autoFocus={!existing} />
      <DateField label="Vade tarihi" value={dueDate} onChange={setDueDate} error={dateError} hint={dueDate ? dueText(dueDate, L.today) : undefined} />
      <PartyPicker value={partyId} onChange={setPartyId} kind={direction === 'alinan' ? 'musteri' : 'tedarikci'} optional />
      {kind === 'cek' && (
        <Field label="Banka (isteğe bağlı)">
          <Input value={bank} onChangeText={setBank} placeholder="Örn. Ziraat Bankası" accessibilityLabel="Banka" />
        </Field>
      )}
      <Field label={`${kindWord} numarası (isteğe bağlı)`}>
        <Input value={number} onChangeText={setNumber} keyboardType="number-pad" accessibilityLabel={`${kindWord} numarası`} />
      </Field>
      <Field label="Not (isteğe bağlı)">
        <Input value={note} onChangeText={setNote} multiline accessibilityLabel="Not" />
      </Field>
      {existing && (
        <Btn
          label={`${kindWord} kaydını sil`}
          variant="danger"
          onPress={async () => {
            const ok = await confirmDialog({
              title: `${kindWord} silinsin mi?`,
              body: 'Listeden kalkar. Kasaya işlenmiş para hareketi varsa o kayıt durur.',
              confirm: 'Sil',
              danger: true,
            });
            if (!ok) return;
            await setChequeDeleted(existing.id, true);
            toast(`${kindWord} silindi.`, { label: 'Geri al', run: () => void setChequeDeleted(existing.id, false) });
            if (router.canGoBack()) router.back();
          }}
        />
      )}
    </Screen>
  );
}
