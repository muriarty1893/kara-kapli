import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addDays, formatDate, fromISO, toISO } from '../lib/dates';
import { canReceipt } from '../lib/documents';
import { parseSpoken } from '../lib/voice';
import { ENTRY_META, entryTone, itemsTotal } from '../lib/ledger';
import { planCostChanges, purchaseLinesError } from '../lib/purchase';
import { formatSigned, formatTL, kdvOfGross } from '../lib/money';
import { applyCostChanges, cancelEntry, restoreEntry, saveCategory, saveEntry, saveParty, useLedger } from '../lib/store';
import type { CategoryKind, EntryType, KdvRate, Kurus, PartyKind, PayMethod } from '../lib/types';
import { AmountField, Banner, Btn, Chips, Field, Icon, Input, List, PersonDisc, Row, SearchBox, Seg, Stamp, TopBar } from './components';
import { AccountPicker } from './AccountPicker';
import { askCostChanges } from './CostChangeDialog';
import { ProductCart, newLineKey, type CartLine } from './ProductCart';
import { confirmDialog, toast } from './feedback';
import { ReceiptBtn } from './DocumentView';
import { VoiceBtn } from './VoiceBtn';
import { Screen } from './shell';
import { space, useTheme } from './theme';

const TYPES = Object.keys(ENTRY_META) as EntryType[];
type DateMode = 'bugun' | 'dun' | 'baska';

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Opens Android's own date picker. */
export function pickDate(current: string, onPick: (iso: string) => void) {
  DateTimePickerAndroid.open({
    value: fromISO(current),
    mode: 'date',
    onChange: (event, date) => {
      if (event.type === 'set' && date) onPick(toISO(date));
    },
  });
}

/** Picks the person for veresiye/tahsilat/alış/ödeme, or adds a new one on the spot. */
export function PartyPicker(props: { value: string | null; onChange: (id: string) => void; kind: PartyKind; error?: string | null; optional?: boolean }) {
  const L = useLedger();
  const { c, type } = useTheme();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(props.value === null);
  const [newName, setNewName] = useState('');
  const all = L.activeParties;
  const selected = all.find((p) => p.id === props.value);
  const list = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('tr-TR');
    return all
      .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.phone.includes(needle))
      .sort((a, b) => Number(b.kind === props.kind) - Number(a.kind === props.kind) || a.name.localeCompare(b.name, 'tr'));
  }, [q, all, props.kind]);
  const label = props.kind === 'musteri' ? 'Hangi müşteri?' : 'Hangi toptancı?';

  if (selected && !open) {
    const b = L.balances.get(selected.id) ?? 0;
    return (
      <Field label={props.kind === 'musteri' ? 'Müşteri' : 'Toptancı / satıcı'}>
        <List>
          <Row
            leading={<PersonDisc name={selected.name} />}
            title={selected.name}
            sub={b > 0 ? `Şu an size ${formatTL(b)} borçlu` : b < 0 ? `Şu an ona ${formatTL(-b)} borçlusunuz` : 'Hesabı kapalı'}
            trailing={<Btn label="Değiştir" variant="text" compact onPress={() => setOpen(true)} />}
          />
        </List>
      </Field>
    );
  }

  return (
    <Field label={props.optional ? `${label} (isteğe bağlı)` : label} error={props.error}>
      {all.length > 6 && <SearchBox value={q} onChange={setQ} placeholder="İsim ya da telefon" />}
      {all.length > 0 && (
        <List>
          {list.slice(0, 30).map((p) => (
            <Row
              key={p.id}
              onPress={() => {
                props.onChange(p.id);
                setOpen(false);
              }}
              leading={<PersonDisc name={p.name} />}
              title={p.name}
              sub={p.kind === 'musteri' ? 'Müşteri' : 'Toptancı'}
              trailing={p.id === props.value ? <Icon name="check" color={c.cobaltInk} /> : undefined}
            />
          ))}
          {list.length === 0 && <Row title={`“${q}” adında kimse yok`} sub="Aşağıdan ekleyebilirsiniz." />}
        </List>
      )}
      <Text style={[type.bodySmall, { color: c.ink3 }]}>
        {all.length === 0 ? 'Henüz kimse kayıtlı değil. Adını yazıp ekleyin:' : 'Listede yoksa yeni kişi ekleyin:'}
      </Text>
      <View style={{ flexDirection: 'row', gap: space.s2 }}>
        <Input
          style={{ flex: 1 }}
          value={newName}
          onChangeText={setNewName}
          placeholder={props.kind === 'musteri' ? 'Örn. Ahmet Usta' : 'Örn. Akdeniz Toptan'}
          autoCapitalize="words"
          accessibilityLabel="Yeni kişinin adı"
        />
        <Btn
          label="Ekle"
          variant="outline"
          disabled={newName.trim().length < 2}
          onPress={async () => {
            const p = await saveParty({ name: newName.trim(), phone: '', kind: props.kind, note: '' });
            setNewName('');
            props.onChange(p.id);
            setOpen(false);
            toast(`${p.name} eklendi.`);
          }}
        />
      </View>
    </Field>
  );
}

export function DateField(props: { label: string; value: string; onChange: (iso: string) => void; error?: string | null; hint?: string }) {
  const { c, type } = useTheme();
  return (
    <Field label={props.label} error={props.error} hint={props.hint}>
      <Pressable
        onPress={() => pickDate(props.value || toISO(new Date()), props.onChange)}
        accessibilityRole="button"
        accessibilityLabel={`${props.label}: ${props.value ? formatDate(props.value) : 'seçilmedi'}`}
        android_ripple={{ color: c.cobaltTint }}
        style={{
          minHeight: 56,
          borderWidth: 2,
          borderColor: props.error ? c.red : c.ruleStrong,
          borderRadius: 10,
          backgroundColor: c.plate,
          paddingHorizontal: space.s4,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s3,
        }}
      >
        <Icon name="calendar-month-outline" color={c.cobaltInk} />
        <Text style={[type.body, { color: props.value ? c.ink : c.ink3, flex: 1 }]}>{props.value ? formatDate(props.value) : 'Tarih seçin'}</Text>
      </Pressable>
    </Field>
  );
}

export function EntryForm(props: { type?: string; id?: string; partyId?: string | null; amount?: Kurus | null }) {
  const L = useLedger();
  const { c } = useTheme();
  const existing = props.id ? L.entries.find((e) => e.id === props.id) : undefined;
  const type: EntryType | undefined = existing?.type ?? (TYPES.includes(props.type as EntryType) ? (props.type as EntryType) : undefined);
  const meta = type ? ENTRY_META[type] : undefined;
  const cats = L.activeCategories.filter((x) => x.kind === meta?.categoryKind);
  const defaultCat =
    type === 'gelir' || type === 'veresiye' ? cats.find((x) => x.name === 'Satış')?.id : type === 'alis' ? cats.find((x) => x.name === 'Mal alımı')?.id : undefined;
  const t = L.today;

  const [amount, setAmount] = useState<Kurus | null>(existing?.amount ?? props.amount ?? null);
  const [partyId, setPartyId] = useState<string | null>(existing?.partyId ?? props.partyId ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(existing?.categoryId ?? defaultCat ?? null);
  const [method, setMethod] = useState<PayMethod>(existing?.method ?? 'nakit');
  const [accountId, setAccountId] = useState<string | null>(existing?.accountId ?? null);
  const initialDate = existing?.date ?? t;
  const [dateMode, setDateMode] = useState<DateMode>(initialDate === t ? 'bugun' : initialDate === addDays(t, -1) ? 'dun' : 'baska');
  const [date, setDate] = useState(initialDate);
  const [kdv, setKdv] = useState<string>(existing?.kdvRate ? String(existing.kdvRate) : '0');
  const [note, setNote] = useState(existing?.note ?? '');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  // Purchases can be entered product by product; the amount is then the lines' total.
  const canItemise = type === 'alis' || type === 'gider';
  const [itemised, setItemised] = useState(!!existing?.items?.length);
  const [lines, setLines] = useState<CartLine[]>(() => (existing?.items ?? []).map((i) => ({ ...i, key: newLineKey() })));
  const malAlimi = L.activeCategories.find((x) => x.kind === 'gider' && x.name === 'Mal alımı')?.id ?? null;

  if (!type || !meta || (props.id && !existing)) {
    return (
      <Screen header={<TopBar title="Kayıt bulunamadı" back />}>
        <Banner text="Bu kayıt silinmiş ya da hiç olmamış olabilir." />
      </Screen>
    );
  }

  const isVoid = existing?.deletedAt != null;
  const effectiveDate = dateMode === 'bugun' ? t : dateMode === 'dun' ? addDays(t, -1) : date;
  const useLines = canItemise && itemised;
  const finalAmount = useLines ? itemsTotal(lines) : amount;
  const linesError = useLines ? purchaseLinesError(lines) : null;
  const amountError = !tried ? null : useLines ? linesError : finalAmount === null || finalAmount <= 0 ? 'Tutarı yazın.' : null;
  const partyError = tried && meta.needsParty && !partyId ? 'Kişiyi seçin ya da ekleyin.' : null;
  const kdvRate = Number(kdv) as KdvRate;
  const partyKind: PartyKind = type === 'veresiye' || type === 'tahsilat' || type === 'acilisAlacak' || type === 'iade' ? 'musteri' : 'tedarikci';
  // On a collection or payment, offer the person's whole open balance as the amount.
  const open = partyId ? L.balances.get(partyId) ?? 0 : 0;
  const settleAll = (type === 'tahsilat' && open > 0) || (type === 'odeme' && open < 0) ? Math.abs(open) : 0;

  const submit = async () => {
    setTried(true);
    if (finalAmount === null || finalAmount <= 0 || linesError || (meta.needsParty && !partyId)) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    setSaving(true);
    const items = useLines ? lines.map(({ key: _k, ...i }) => i) : null;
    const saved = await saveEntry({
      ...(existing ?? {}),
      type,
      amount: finalAmount,
      items,
      date: effectiveDate,
      categoryId: meta.categoryKind ? categoryId : null,
      partyId: meta.needsParty ? partyId : null,
      method: meta.touchesKasa ? method : null,
      accountId: meta.touchesKasa && method !== 'nakit' ? accountId : null,
      kdvRate: meta.categoryKind && kdvRate > 0 ? kdvRate : null,
      note: note.trim(),
      chequeId: existing?.chequeId ?? null,
      // He has looked at it and saved it: a "kontrol edilecek" mark is done with.
      check: null,
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const tone = entryTone(saved);
    const shown = tone === 'credit' ? formatTL(saved.amount) : formatSigned(tone === 'in' ? saved.amount : -saved.amount);
    if (existing) toast('Değişiklik kaydedildi.');
    else {
      const undo = { label: 'Geri al', run: () => void cancelEntry(saved.id).then(() => toast('Kayıt iptal edildi.')) };
      const receipt = { label: saved.type === 'tahsilat' || saved.type === 'odeme' ? 'Makbuz' : 'Fiş', run: () => router.push(`/belge?tur=fis&kayit=${saved.id}`) };
      toast(`Kaydedildi: ${shown}`, canReceipt(saved) && saved.partyId ? [receipt, undo] : undo, canReceipt(saved) && saved.partyId ? 7000 : 5000);
    }
    goBack();
    // An itemised purchase may bring new cost prices: offer to save them (and raise selling prices).
    const changes = items ? planCostChanges(items, L.products) : [];
    if (changes.length > 0) {
      const choice = await askCostChanges(changes);
      if (choice) {
        const undoPrices = await applyCostChanges(changes, choice);
        toast(
          `${changes.length} ürünün ${choice.price ? 'geliş ve satış fiyatı' : choice.cost ? 'geliş fiyatı' : 'satış fiyatı'} güncellendi.`,
          { label: 'Geri al', run: () => void undoPrices().then(() => toast('Eski fiyatlara dönüldü.')) },
          8000,
        );
      }
    }
  };

  /** Fills amount and person from a spoken sentence; he checks and saves himself. */
  const fillFromVoice = (said: string) => {
    const d = parseSpoken(said, L.activeParties);
    const p = d.partyId ? L.partyById.get(d.partyId) : undefined;
    const got: string[] = [];
    if (d.amount) {
      setAmount(d.amount);
      got.push(formatTL(d.amount, true));
    }
    if (p && meta?.needsParty) {
      setPartyId(p.id);
      got.push(p.name);
    }
    toast(got.length ? `Anlaşılan: ${got.join(', ')}. Kontrol edip kaydedin.` : `“${said}” anlaşılamadı. Elle yazın.`, undefined, 6000);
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
      {!existing && <VoiceBtn prompt="Örn. “Ahmet’ten 500 lira”" onText={fillFromVoice} />}
      <Btn label={existing ? 'Değişikliği kaydet' : 'Kaydet'} disabled={saving} onPress={submit} style={{ flex: 1 }} />
    </View>
  );

  return (
    <Screen
      header={
        <TopBar
          title={existing ? meta.verb : meta.label}
          back
          right={existing && canReceipt(existing) ? <ReceiptBtn id={existing.id} color={c.onCobalt} /> : undefined}
        />
      }
      footer={footer}
    >
      {isVoid && (
        <Banner tone="red" text="Bu kayıt iptal edildi. Hesaplara katılmıyor." action={<Stamp large />} />
      )}

      {canItemise && !isVoid && (
        <Btn
          label={useLines ? 'Tutarı elle yaz' : 'Ürün ürün gir'}
          icon={useLines ? 'cash' : 'format-list-bulleted'}
          variant="outline"
          onPress={() => {
            void Haptics.selectionAsync();
            if (!useLines && type === 'gider' && !categoryId && malAlimi) setCategoryId(malAlimi);
            setItemised(!useLines);
          }}
        />
      )}
      {useLines ? (
        <ProductCart
          lines={lines}
          onLines={setLines}
          priceOf={(p) => p.cost ?? 0}
          costOf={() => null}
          disabled={isVoid}
          error={amountError}
          emptyHint="Aldığınız ürünlere dokunun; fiyatı geliş fiyatıyla başlar, satırdan değiştirebilirsiniz."
          scanTitle="Alışa ürün ekle"
          freePlaceholder="Ne aldınız? (isteğe bağlı)"
          recentFrom={['alis', 'gider']}
        />
      ) : (
        <AmountField value={amount} onChange={setAmount} error={amountError} autoFocus={!existing} />
      )}

      {meta.needsParty && <PartyPicker value={partyId} onChange={setPartyId} kind={partyKind} error={partyError} />}

      {!existing && settleAll > 0 && amount !== settleAll && (
        <Btn
          label={`Borcun tamamı: ${formatTL(settleAll, true)}`}
          icon="check-all"
          variant="outline"
          onPress={() => {
            void Haptics.selectionAsync();
            setAmount(settleAll);
          }}
        />
      )}

      {meta.categoryKind && (
        <Field label={type === 'gider' ? 'Ne için?' : 'Kategori'}>
          {cats.length > 0 && <Chips label="Kategori" value={categoryId} onChange={setCategoryId} options={cats.map((x) => ({ value: x.id, label: x.name }))} />}
          <NewCategory
            kind={meta.categoryKind}
            onAdded={(id) => setCategoryId(id)}
            taken={(n) => cats.some((x) => x.name.toLocaleLowerCase('tr-TR') === n.toLocaleLowerCase('tr-TR'))}
          />
        </Field>
      )}

      {meta.touchesKasa && (
        <Field label={type === 'devir' ? 'Para nerede?' : 'Nasıl ödendi?'}>
          <Seg
            label="Ödeme şekli"
            value={method}
            onChange={setMethod}
            options={
              type === 'devir'
                ? [
                    { value: 'nakit', label: 'Kasada (nakit)' },
                    { value: 'havale', label: 'Bankada' },
                  ]
                : [
                    { value: 'nakit', label: 'Nakit' },
                    { value: 'kart', label: 'Kart' },
                    { value: 'havale', label: 'Havale' },
                  ]
            }
          />
        </Field>
      )}

      {meta.touchesKasa && method !== 'nakit' && (
        <AccountPicker value={accountId} onChange={setAccountId} label={type === 'tahsilat' ? 'Para hangi hesaba geldi?' : type === 'devir' ? 'Hangi hesapta?' : undefined} />
      )}

      <Field label="Tarih" hint={dateMode !== 'baska' ? formatDate(effectiveDate) : null}>
        <Seg
          label="Tarih"
          value={dateMode}
          onChange={(m) => {
            setDateMode(m);
            if (m === 'baska') pickDate(date, (d) => setDate(d));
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

      {meta.categoryKind && (
        <Field
          label="KDV (isteğe bağlı)"
          hint={
            kdvRate > 0 && amount
              ? `Bu tutarın içinde ${formatTL(kdvOfGross(amount, kdvRate))} KDV var.`
              : 'Faturalı satış ya da alışsa oranı seçin. Raporlarda KDV toplamı çıkar.'
          }
        >
          <Seg
            label="KDV oranı"
            value={kdv}
            onChange={setKdv}
            options={[
              { value: '0', label: 'Yok' },
              { value: '1', label: '%1' },
              { value: '10', label: '%10' },
              { value: '20', label: '%20' },
            ]}
          />
        </Field>
      )}

      <Field label="Not (isteğe bağlı)">
        <Input
          multiline
          value={note}
          onChangeText={setNote}
          accessibilityLabel="Not"
          placeholder={type === 'gider' ? 'Örn. Kasım elektrik faturası' : type === 'devir' ? 'Örn. Eski defterden devir' : 'Örn. 2 kutu vida'}
        />
      </Field>

      {existing && !isVoid && (
        <Btn
          label="Kaydı iptal et"
          variant="danger"
          onPress={async () => {
            const ok = await confirmDialog({
              title: 'Bu kayıt iptal edilsin mi?',
              body: 'Kayıt silinmez, üstüne İPTAL damgası vurulur ve hesaplardan çıkar. İsterseniz sonra geri yüklersiniz.',
              confirm: 'İptal et',
              danger: true,
            });
            if (!ok) return;
            await cancelEntry(existing.id);
            toast('Kayıt iptal edildi.', { label: 'Geri al', run: () => void restoreEntry(existing.id) });
            goBack();
          }}
        />
      )}
    </Screen>
  );
}

/** "+ Yeni kategori" under the category chips: adds one on the spot and selects it. */
function NewCategory(props: { kind: CategoryKind; onAdded: (id: string) => void; taken: (name: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) return <Btn label="Yeni kategori" icon="plus" variant="text" compact onPress={() => setOpen(true)} />;
  const n = name.trim();
  return (
    <View style={{ flexDirection: 'row', gap: space.s2 }}>
      <Input style={{ flex: 1 }} value={name} onChangeText={setName} autoFocus autoCapitalize="sentences" placeholder={props.kind === 'gider' ? 'Örn. Kırtasiye' : 'Örn. Kira geliri'} accessibilityLabel="Yeni kategori adı" />
      <Btn
        label="Ekle"
        variant="outline"
        disabled={n.length < 2}
        onPress={async () => {
          if (props.taken(n)) {
            toast(`“${n}” zaten var.`);
            return;
          }
          const cat = await saveCategory(n, props.kind);
          props.onAdded(cat.id);
          setName('');
          setOpen(false);
          toast(`“${n}” eklendi ve seçildi.`);
        }}
      />
    </View>
  );
}
