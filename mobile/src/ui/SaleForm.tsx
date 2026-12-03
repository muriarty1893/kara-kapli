import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDays, formatDate } from '../lib/dates';
import { unitLabel } from '../lib/excel';
import { router } from 'expo-router';
import { canReceipt, PAID_AT_SALE_NOTE } from '../lib/documents';
import { parseSpoken, spokenItems, spokenPay } from '../lib/voice';
import { BarcodeScanner } from './BarcodeScanner';
import { ReceiptBtn } from './DocumentView';
import { VoiceBtn } from './VoiceBtn';
import { Pop } from './motion';
import { findByBarcode, formatQty, itemsTotal, lineTotal } from '../lib/ledger';
import { formatTL, parseAmount, toInputValue } from '../lib/money';
import { cancelEntry, restoreEntry, saveEntry, useLedger } from '../lib/store';
import type { Kurus, PayMethod, ProductUnit, SaleItem } from '../lib/types';
import { AmountField, Banner, Btn, Chips, Field, Icon, Input, List, Plate, Row, SearchBox, Seg, Stamp, TopBar } from './components';
import { goBack, PartyPicker, pickDate } from './EntryForm';
import { AccountPicker } from './AccountPicker';
import { confirmDialog, toast } from './feedback';
import { Screen } from './shell';
import { radius, space, trUpper, useTheme } from './theme';

type Line = SaleItem & { key: string };
type Pay = 'pesin' | 'veresiye';
type DateMode = 'bugun' | 'dun' | 'baska';

let keySeq = 0;
const newKey = () => `l${++keySeq}`;
const ALL = '__hepsi';

/** "1,5" → 1.5. Null when it is not a positive number. */
function parseQty(s: string): number | null {
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
}

function Stepper(props: { qty: number; unit: ProductUnit; onChange: (q: number) => void; onRemove: () => void }) {
  const { c, type } = useTheme();
  const step = props.unit === 'kg' || props.unit === 'metre' || props.unit === 'litre' ? 0.5 : 1;
  const btn = (icon: 'minus' | 'plus' | 'trash-can-outline', label: string, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      android_ripple={{ color: c.cobaltTint, borderless: true, radius: 26 }}
      style={[styles.stepBtn, { borderColor: c.ruleStrong, backgroundColor: c.plate }]}
      hitSlop={4}
    >
      <Icon name={icon} size={22} color={icon === 'trash-can-outline' ? c.red : c.cobaltInk} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {props.qty <= step ? btn('trash-can-outline', 'Sepetten çıkar', props.onRemove) : btn('minus', 'Bir azalt', () => props.onChange(Math.round((props.qty - step) * 1000) / 1000))}
      <Text style={[type.titleMedium, { color: c.ink, minWidth: 44, textAlign: 'center', fontVariant: ['tabular-nums'] }]}>{formatQty(props.qty)}</Text>
      {btn('plus', 'Bir arttır', () => props.onChange(Math.round((props.qty + step) * 1000) / 1000))}
    </View>
  );
}

/** One cart line. Tapping its name opens quantity and price for typing (bargains, 1,25 kg…). */
function CartLine(props: { line: Line; onChange: (l: Line) => void; onRemove: () => void }) {
  const { c, type } = useTheme();
  const [open, setOpen] = useState(false);
  const [qtyText, setQtyText] = useState(formatQty(props.line.qty));
  const [priceText, setPriceText] = useState(toInputValue(props.line.unitPrice));
  const l = props.line;
  return (
    <View style={{ paddingHorizontal: space.s4, paddingVertical: space.s3, gap: space.s2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3 }}>
        <Pressable
          style={{ flex: 1, minHeight: 48, justifyContent: 'center' }}
          onPress={() => {
            setQtyText(formatQty(l.qty));
            setPriceText(toInputValue(l.unitPrice));
            setOpen(!open);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${l.name}, ${formatQty(l.qty)} ${unitLabel(l.unit)}, ${formatTL(lineTotal(l), true)}. Miktar ya da fiyat değiştir.`}
        >
          <Text style={[type.bodyStrong, { color: c.ink }]}>{l.name}</Text>
          <Text style={[type.bodySmall, { color: c.ink3, fontVariant: ['tabular-nums'] }]}>
            {formatTL(l.unitPrice, l.unitPrice % 100 !== 0)} / {unitLabel(l.unit)} · <Text style={{ color: c.cobaltInk }}>{open ? 'kapat' : 'değiştir'}</Text>
          </Text>
        </Pressable>
        <Stepper qty={l.qty} unit={l.unit} onChange={(qty) => props.onChange({ ...l, qty })} onRemove={props.onRemove} />
      </View>
      <Text style={[type.amount, { color: c.ink, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>{formatTL(lineTotal(l), true)}</Text>
      {open && (
        <View style={{ flexDirection: 'row', gap: space.s3, alignItems: 'flex-end' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[type.bodySmall, { color: c.ink2 }]}>Miktar ({unitLabel(l.unit)})</Text>
            <Input
              value={qtyText}
              keyboardType="decimal-pad"
              selectTextOnFocus
              accessibilityLabel="Miktar"
              onChangeText={(v) => {
                setQtyText(v);
                const q = parseQty(v);
                if (q !== null) props.onChange({ ...l, qty: q });
              }}
            />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[type.bodySmall, { color: c.ink2 }]}>Birim fiyat (₺)</Text>
            <Input
              value={priceText}
              keyboardType="decimal-pad"
              selectTextOnFocus
              accessibilityLabel="Birim fiyat"
              onChangeText={(v) => {
                setPriceText(v);
                const k = parseAmount(v);
                if (k !== null) props.onChange({ ...l, unitPrice: k });
              }}
            />
          </View>
        </View>
      )}
    </View>
  );
}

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

  const [lines, setLines] = useState<Line[]>(() => (existing?.items ?? []).map((i) => ({ ...i, key: newKey() })));
  const [pay, setPay] = useState<Pay>(existing ? (existing.type === 'veresiye' ? 'veresiye' : 'pesin') : props.partyId ? 'veresiye' : 'pesin');
  const [method, setMethod] = useState<PayMethod>(existing?.method ?? 'nakit');
  const [accountId, setAccountId] = useState<string | null>(existing?.accountId ?? null);
  const [partyId, setPartyId] = useState<string | null>(existing?.partyId ?? props.partyId ?? null);
  const [paidNow, setPaidNow] = useState<Kurus | null>(null);
  const initialDate = existing?.date ?? t;
  const [dateMode, setDateMode] = useState<DateMode>(initialDate === t ? 'bugun' : initialDate === addDays(t, -1) ? 'dun' : 'baska');
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState(existing?.note ?? '');
  const [q, setQ] = useState('');
  const [scanning, setScanning] = useState(false);
  const [group, setGroup] = useState(ALL);
  const [freeName, setFreeName] = useState('');
  const [freeAmount, setFreeAmount] = useState<Kurus | null>(null);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  // Products sold most recently come first, so the usual items are at the top without searching.
  const recentRank = useMemo(() => {
    const rank = new Map<string, number>();
    const sales = L.entries.filter((e) => e.items && e.deletedAt === null).sort((a, b) => b.createdAt - a.createdAt);
    for (const e of sales.slice(0, 200)) for (const i of e.items!) if (i.productId && !rank.has(i.productId)) rank.set(i.productId, rank.size);
    return rank;
  }, [L.entries]);
  const needle = q.trim().toLocaleLowerCase('tr-TR');
  const choices = useMemo(
    () =>
      L.activeProducts
        .filter((p) => group === ALL || p.group.trim() === group)
        .filter((p) => !needle || p.name.toLocaleLowerCase('tr-TR').includes(needle) || p.code.toLocaleLowerCase('tr-TR') === needle)
        .sort((a, b) => (recentRank.get(a.id) ?? 1e9) - (recentRank.get(b.id) ?? 1e9) || a.name.localeCompare(b.name, 'tr'))
        .slice(0, needle ? 40 : 24),
    [L.activeProducts, group, needle, recentRank],
  );

  if (props.id && !existing) {
    return (
      <Screen header={<TopBar title="Kayıt bulunamadı" back />}>
        <Banner text="Bu kayıt silinmiş ya da hiç olmamış olabilir." />
      </Screen>
    );
  }

  const isVoid = existing?.deletedAt != null;
  const total = itemsTotal(lines);
  const count = lines.length;
  const effectiveDate = dateMode === 'bugun' ? t : dateMode === 'dun' ? addDays(t, -1) : date;
  const emptyError = tried && total <= 0 ? 'Ürün seçin ya da tutar ekleyin.' : null;
  const partyError = tried && pay === 'veresiye' && !partyId ? 'Müşteriyi seçin ya da ekleyin.' : null;
  const paidError = paidNow !== null && paidNow >= total && total > 0 ? 'Hepsi ödendiyse “Peşin” seçin.' : null;

  const add = (p: (typeof L.activeProducts)[number]) => {
    void Haptics.selectionAsync();
    setLines((ls) => {
      const i = ls.findIndex((l) => l.productId === p.id);
      if (i >= 0) {
        const copy = ls.slice();
        copy[i] = { ...copy[i], qty: copy[i].qty + 1 };
        return copy;
      }
      return [...ls, { key: newKey(), productId: p.id, name: p.name, qty: 1, unit: p.unit, unitPrice: p.price, unitCost: p.cost ?? null }];
    });
  };

  const addFree = () => {
    if (!freeAmount || freeAmount <= 0) return;
    setLines((ls) => [...ls, { key: newKey(), productId: null, name: freeName.trim() || 'Diğer', qty: 1, unit: 'adet', unitPrice: freeAmount }]);
    setFreeName('');
    setFreeAmount(null);
  };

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
          else next.push({ key: newKey(), productId: p.id, name: p.name, qty, unit: p.unit, unitPrice: p.price, unitCost: p.cost ?? null });
        }
        return next;
      });
    } else if (d.amount) {
      // No product named: the amount goes in as one line, like the "Listede olmayan" box.
      setLines((ls) => [...ls, { key: newKey(), productId: null, name: 'Diğer', qty: 1, unit: 'adet', unitPrice: d.amount! }]);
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

      <Plate tone={count > 0 ? 'plate' : 'quiet'} style={{ paddingVertical: space.s2 }}>
        <View style={[styles.cartHead, { borderBottomColor: c.rule }]}>
          <Text style={[type.legend, { color: c.ink2 }]}>{trUpper('Sepet')}</Text>
          <Pop trigger={total}>
            <Text style={[type.headlineSmall, { color: c.ink, fontVariant: ['tabular-nums'] }]} accessibilityLiveRegion="polite">
              {formatTL(total, true)}
            </Text>
          </Pop>
        </View>
        {count === 0 ? (
          <Text style={[type.body, { color: emptyError ? c.red : c.ink3, padding: space.s4 }]}>
            {emptyError ?? 'Aşağıdan ürünlere dokunun. Her dokunuş bir adet ekler.'}
          </Text>
        ) : (
          lines.map((l, i) => (
            <View key={l.key} style={i > 0 ? { borderTopWidth: 1, borderTopColor: c.rule } : undefined}>
              <CartLine
                line={l}
                onChange={(n) => setLines((ls) => ls.map((x) => (x.key === l.key ? n : x)))}
                onRemove={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
              />
            </View>
          ))
        )}
      </Plate>

      <Field label="Ürün seç">
        {L.activeProducts.some((p) => p.code.trim() !== '') && !isVoid && (
          <Btn label="Barkod okut" icon="barcode-scan" variant="outline" onPress={() => setScanning(true)} />
        )}
        {scanning && (
          <BarcodeScanner
            title="Satışa ürün ekle"
            onClose={() => setScanning(false)}
            onScan={(code) => {
              const p = findByBarcode(L.activeProducts, code);
              if (p) {
                add(p);
                return { ok: true, text: `Eklendi: ${p.name}` };
              }
              return {
                ok: false,
                text: `Bu barkod kayıtlı değil: ${code}`,
                action: {
                  label: 'Yeni ürün olarak ekle',
                  run: () => {
                    setScanning(false);
                    router.push(`/urunler/form?kod=${encodeURIComponent(code)}`);
                  },
                },
              };
            }}
          />
        )}
        {L.activeProducts.length > 8 && <SearchBox value={q} onChange={setQ} placeholder="Ürün ara" />}
        {L.productGroups.length > 1 && !needle && (
          <Chips label="Grup" compact scroll value={group} onChange={setGroup} options={[{ value: ALL, label: 'Hepsi' }, ...L.productGroups.map((g) => ({ value: g, label: g }))]} />
        )}
        {L.activeProducts.length === 0 ? (
          <Text style={[type.bodySmall, { color: c.ink3 }]}>Ürün listeniz boş. Tutarı aşağıya yazın ya da Ürünler sayfasından ürün ekleyin.</Text>
        ) : choices.length === 0 ? (
          <Text style={[type.bodySmall, { color: c.ink3 }]}>“{q}” bulunamadı. Aşağıya tutar olarak ekleyebilirsiniz.</Text>
        ) : (
          <List>
            {choices.map((p) => {
              const inCart = lines.find((l) => l.productId === p.id);
              return (
                <Row
                  key={p.id}
                  onPress={() => add(p)}
                  accessibilityLabel={`${p.name}, ${formatTL(p.price, true)}. Sepete ekle.`}
                  leading={
                    <Pop trigger={inCart?.qty ?? 0} scale={1.25} style={[styles.addDisc, { backgroundColor: inCart ? c.cobalt : c.cobaltTint }]}>
                      {inCart ? (
                        <Text style={[type.label, { color: '#fff', fontVariant: ['tabular-nums'] }]}>{formatQty(inCart.qty)}</Text>
                      ) : (
                        <Icon name="plus" color={c.cobaltInk} />
                      )}
                    </Pop>
                  }
                  title={p.name}
                  sub={p.group || undefined}
                  trailing={
                    <>
                      <Text style={[type.bodyStrong, { color: c.ink, fontVariant: ['tabular-nums'] }]}>{formatTL(p.price, p.price % 100 !== 0)}</Text>
                      <Text style={[type.bodySmall, { color: c.ink3 }]}>/ {unitLabel(p.unit)}</Text>
                    </>
                  }
                />
              );
            })}
          </List>
        )}
      </Field>

      <Field label="Listede olmayan bir şey mi?">
        <Input value={freeName} onChangeText={setFreeName} placeholder="Ne sattınız? (isteğe bağlı)" accessibilityLabel="Ne sattınız" />
        <AmountField value={freeAmount} onChange={setFreeAmount} label="Tutar" hint="Yazıp “Sepete ekle”ye dokunun." />
        <Btn label="Sepete ekle" icon="cart-plus" variant="outline" disabled={!freeAmount || freeAmount <= 0} onPress={addFree} />
      </Field>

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

const styles = StyleSheet.create({
  cartHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: space.s4, paddingVertical: space.s2, borderBottomWidth: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.s1 },
  stepBtn: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  addDisc: { width: 44, height: 44, borderRadius: radius.sm + 12, alignItems: 'center', justifyContent: 'center' },
});
