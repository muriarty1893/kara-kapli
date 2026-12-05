import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDays, formatDate } from '../lib/dates';
import { router } from 'expo-router';
import { canReceipt, PAID_AT_SALE_NOTE } from '../lib/documents';
import { parseSpoken, spokenItems, spokenPay } from '../lib/voice';
import { ProductCart, newLineKey, type CartLine } from './ProductCart';
import { ReceiptBtn } from './DocumentView';
import { VoiceBtn } from './VoiceBtn';
import { formatQty, itemsTotal } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { cancelEntry, restoreEntry, saveEntry, useLedger } from '../lib/store';
import type { Kurus, PayMethod, SaleItem } from '../lib/types';
import { AmountField, Banner, Btn, Field, Input, Seg, Stamp, TopBar } from './components';
import { goBack, PartyPicker, pickDate } from './EntryForm';
import { AccountPicker } from './AccountPicker';
import { confirmDialog, toast } from './feedback';
import { Screen } from './shell';
import { space, useTheme } from './theme';

type Pay = 'pesin' | 'veresiye';
type DateMode = 'bugun' | 'dun' | 'baska';


/**
 * A sale: pick products (or type an amount), then peşin or veresiye. Saved as one entry with
 * product lines; a veresiye sale with money paid on the spot also writes the collection.
 */
export function SaleForm(props: { id?: string; partyId?: string | null }) {
  const L = useLedger();
  const { c, type } = useTheme();
  const existing = props.id ? L.entries.find((e) => e.id === props.id) : undefined;
  const t = L.today;
  const satisCat = L.activeCategories.find((x) => x.kind === 'gelir' && x.name === 'Satış')?.id ?? null;

  const [lines, setLines] = useState<CartLine[]>(() => (existing?.items ?? []).map((i) => ({ ...i, key: newLineKey() })));
  const [pay, setPay] = useState<Pay>(existing ? (existing.type === 'veresiye' ? 'veresiye' : 'pesin') : props.partyId ? 'veresiye' : 'pesin');
  const [method, setMethod] = useState<PayMethod>(existing?.method ?? 'nakit');
  const [accountId, setAccountId] = useState<string | null>(existing?.accountId ?? null);
  const [partyId, setPartyId] = useState<string | null>(existing?.partyId ?? props.partyId ?? null);
  const [paidNow, setPaidNow] = useState<Kurus | null>(null);
  const initialDate = existing?.date ?? t;
  const [dateMode, setDateMode] = useState<DateMode>(initialDate === t ? 'bugun' : initialDate === addDays(t, -1) ? 'dun' : 'baska');
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState(existing?.note ?? '');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  if (props.id && !existing) {
    return (
      <Screen header={<TopBar title="Kayıt bulunamadı" back />}>
        <Banner text="Bu kayıt silinmiş ya da hiç olmamış olabilir." />
      </Screen>
    );
  }

  const isVoid = existing?.deletedAt != null;
  const total = itemsTotal(lines);
  const effectiveDate = dateMode === 'bugun' ? t : dateMode === 'dun' ? addDays(t, -1) : date;
  const emptyError = tried && total <= 0 ? 'Ürün seçin ya da tutar ekleyin.' : null;
  const partyError = tried && pay === 'veresiye' && !partyId ? 'Müşteriyi seçin ya da ekleyin.' : null;
  const paidError = paidNow !== null && paidNow >= total && total > 0 ? 'Hepsi ödendiyse “Peşin” seçin.' : null;

  const submit = async () => {
    setTried(true);
    if (total <= 0 || (pay === 'veresiye' && !partyId) || paidError) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    setSaving(true);
    const items: SaleItem[] = lines.map(({ key: _k, ...i }) => i);
    const saved = await saveEntry({
      ...(existing ?? {}),
      type: pay === 'pesin' ? 'gelir' : 'veresiye',
      amount: total,
      date: effectiveDate,
      categoryId: existing?.categoryId ?? satisCat,
      partyId: pay === 'veresiye' ? partyId : null,
      method: pay === 'pesin' ? method : null,
      accountId: pay === 'pesin' && method !== 'nakit' ? accountId : null,
      kdvRate: existing?.kdvRate ?? null,
      note: note.trim(),
      chequeId: existing?.chequeId ?? null,
      items,
      // He has looked at it and saved it: a "kontrol edilecek" mark is done with.
      check: null,
    });
    let paid: string | null = null;
    if (!existing && pay === 'veresiye' && paidNow && paidNow > 0) {
      const col = await saveEntry({
        type: 'tahsilat',
        amount: paidNow,
        date: effectiveDate,
        categoryId: null,
        partyId,
        method,
        kdvRate: null,
        note: PAID_AT_SALE_NOTE,
        chequeId: null,
      });
      paid = col.id;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (existing) toast('Değişiklik kaydedildi.');
    else
      toast(
        `Satış kaydedildi: ${formatTL(total, true)}`,
        [
          { label: 'Fiş', run: () => router.push(`/belge?tur=fis&kayit=${saved.id}`) },
          {
            label: 'Geri al',
            run: () =>
              void (async () => {
                await cancelEntry(saved.id);
                if (paid) await cancelEntry(paid);
                toast('Satış iptal edildi.');
              })(),
          },
        ],
        7000,
      );
    goBack();
  };

  /** Puts the spoken products in the cart and sets the customer; he checks and saves himself. */
  const fillFromVoice = (said: string) => {
    const items = spokenItems(said, L.activeProducts);
    const d = parseSpoken(said, L.activeParties.filter((p) => p.kind === 'musteri'));
    const how = spokenPay(said);
    const got: string[] = [];
    if (items.length) {
      const picked = items.map((it) => ({ ...it, p: L.activeProducts.find((x) => x.id === it.productId)! }));
      picked.forEach(({ qty, p }) => got.push(`${formatQty(qty)} ${p.name}`));
      setLines((ls) => {
        const next = ls.slice();
        for (const { qty, p } of picked) {
          const i = next.findIndex((l) => l.productId === p.id);
          if (i >= 0) next[i] = { ...next[i], qty: next[i].qty + qty };
          else next.push({ key: newLineKey(), productId: p.id, name: p.name, qty, unit: p.unit, unitPrice: p.price, unitCost: p.cost ?? null });
        }
        return next;
      });
    } else if (d.amount) {
      // No product named: the amount goes in as one line, like the "Listede olmayan" box.
      setLines((ls) => [...ls, { key: newLineKey(), productId: null, name: 'Diğer', qty: 1, unit: 'adet', unitPrice: d.amount! }]);
      got.push(formatTL(d.amount, true));
    }
    if (d.partyId) {
      setPartyId(d.partyId);
      if (how !== 'pesin') setPay('veresiye');
      got.push(`${L.partyById.get(d.partyId)?.name} (veresiye)`);
    } else if (how) setPay(how);
    toast(got.length ? `Eklendi: ${got.join(', ')}. Kontrol edip kaydedin.` : `“${said}” anlaşılamadı. Ürünlere dokunarak ekleyin.`, undefined, 6000);
  };

  const footer = isVoid ? (
    <Btn
      label="Kaydı geri yükle"
      icon="restore"
      onPress={async () => {
        await restoreEntry(existing!.id);
        toast('Kayıt geri yüklendi.');
        goBack();
      }}
    />
  ) : (
    <View style={{ flexDirection: 'row', gap: space.s3 }}>
      {!existing && <VoiceBtn prompt="Örn. “İki silikon, bir vida, Ahmet’e veresiye”" onText={fillFromVoice} />}
      <Btn
        variant="green"
        icon="check"
        style={{ flex: 1 }}
        label={total > 0 ? `Kaydet · ${formatTL(total, true)}` : existing ? 'Değişikliği kaydet' : 'Satışı kaydet'}
        disabled={saving}
        onPress={submit}
      />
    </View>
  );

  return (
    <Screen
      header={
        <TopBar
          title={existing ? 'Satış' : 'Satış yap'}
          back
          right={existing && canReceipt(existing) ? <ReceiptBtn id={existing.id} color={c.onCobalt} /> : undefined}
        />
      }
      footer={footer}
    >
      {isVoid && <Banner tone="red" text="Bu satış iptal edildi. Hesaplara katılmıyor." action={<Stamp large />} />}

      <ProductCart
        lines={lines}
        onLines={setLines}
        priceOf={(p) => p.price}
        costOf={(p) => p.cost ?? null}
        disabled={isVoid}
        error={emptyError}
        emptyHint="Aşağıdan ürünlere dokunun. Her dokunuş bir adet ekler."
        scanTitle="Satışa ürün ekle"
        freePlaceholder="Ne sattınız? (isteğe bağlı)"
        recentFrom={['gelir', 'veresiye']}
      />

      <Field label="Ödeme">
        <Seg
          label="Ödeme"
          value={pay}
          onChange={setPay}
          options={[
            { value: 'pesin', label: 'Peşin' },
            { value: 'veresiye', label: 'Veresiye' },
          ]}
        />
      </Field>
      {pay === 'pesin' ? (
        <Field label="Nasıl ödendi?">
          <Seg
            label="Ödeme şekli"
            value={method}
            onChange={setMethod}
            options={[
              { value: 'nakit', label: 'Nakit' },
              { value: 'kart', label: 'Kart' },
              { value: 'havale', label: 'Havale' },
            ]}
          />
          {method !== 'nakit' && <AccountPicker value={accountId} onChange={setAccountId} />}
        </Field>
      ) : (
        <>
          <PartyPicker value={partyId} onChange={setPartyId} kind="musteri" error={partyError} />
          {!existing && (
            <AmountField
              label="Şimdi ödenen (isteğe bağlı)"
              value={paidNow}
              onChange={setPaidNow}
              error={paidError}
              hint={paidNow ? undefined : 'Bir kısmını şimdi verdiyse yazın; kalanı borcuna yazılır.'}
            />
          )}
          {!existing && paidNow !== null && paidNow > 0 && !paidError && (
            <Text style={[type.bodyStrong, { color: c.ink2, paddingHorizontal: space.s1 }]}>Borcuna yazılacak: {formatTL(total - paidNow, true)}</Text>
          )}
        </>
      )}

      <Field label="Tarih" hint={dateMode !== 'baska' ? formatDate(effectiveDate) : null}>
        <Seg
          label="Tarih"
          value={dateMode}
          onChange={(m) => {
            setDateMode(m);
            if (m === 'baska') pickDate(date, setDate);
          }}
          options={[
            { value: 'bugun', label: 'Bugün' },
            { value: 'dun', label: 'Dün' },
            { value: 'baska', label: 'Başka gün' },
          ]}
        />
        {dateMode === 'baska' && (
          <Pressable onPress={() => pickDate(date, setDate)} accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}>
            <Text style={{ color: c.cobaltInk, fontFamily: 'Barlow_600SemiBold', fontSize: 18 }}>{formatDate(date)} · değiştir</Text>
          </Pressable>
        )}
      </Field>

      <Field label="Not (isteğe bağlı)">
        <Input value={note} onChangeText={setNote} multiline accessibilityLabel="Not" placeholder="Örn. Teslim edildi" />
      </Field>

      {existing && !isVoid && (
        <Btn
          label="Satışı iptal et"
          variant="danger"
          onPress={async () => {
            const ok = await confirmDialog({
              title: 'Bu satış iptal edilsin mi?',
              body: 'Kayıt silinmez, üstüne İPTAL damgası vurulur ve hesaplardan çıkar. İsterseniz sonra geri yüklersiniz.',
              confirm: 'İptal et',
              danger: true,
            });
            if (!ok) return;
            await cancelEntry(existing.id);
            toast('Satış iptal edildi.', { label: 'Geri al', run: () => void restoreEntry(existing.id) });
            goBack();
          }}
        />
      )}
    </Screen>
  );
}
