import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { unitLabel } from '../lib/excel';
import { findByBarcode, formatQty, itemsTotal, lineTotal } from '../lib/ledger';
import { formatTL, parseAmount, toInputValue } from '../lib/money';
import { useLedger } from '../lib/store';
import type { EntryType, Kurus, Product, ProductUnit, SaleItem } from '../lib/types';
import { BarcodeScanner } from './BarcodeScanner';
import { AmountField, Btn, Chips, Field, Icon, Input, List, Plate, Row, SearchBox } from './components';
import { Pop } from './motion';
import { radius, space, trUpper, useTheme } from './theme';

/** A line in the cart: a sale or purchase line with a key for the list. */
export type CartLine = SaleItem & { key: string };

let keySeq = 0;
export const newLineKey = () => `l${++keySeq}`;
const ALL = '__hepsi';

/** "1,5" → 1.5. Null when it is not a positive number. */
export function parseQty(s: string): number | null {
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
function CartLineRow(props: { line: CartLine; onChange: (l: CartLine) => void; onRemove: () => void }) {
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
 * The cart and the product picker, shared by the sale form and the itemised purchase form:
 * tap products to add them, scan a barcode, search, or add a line that isn't in the list.
 * Tracked products show their stock in the picker; it is information only and never blocks.
 */
export function ProductCart(props: {
  lines: CartLine[];
  onLines: (f: (ls: CartLine[]) => CartLine[]) => void;
  /** The unit price a product starts with in the cart (selling price for sales, cost for purchases). */
  priceOf: (p: Product) => Kurus;
  /** The cost saved with the line, for profit reports; null on purchases. */
  costOf: (p: Product) => Kurus | null;
  disabled?: boolean;
  error?: string | null;
  emptyHint: string;
  scanTitle: string;
  freePlaceholder: string;
  /** Entry types whose recent lines put products at the top of the picker. */
  recentFrom: EntryType[];
}) {
  const L = useLedger();
  const { c, type } = useTheme();
  const lines = props.lines;
  const recentKey = props.recentFrom.join(',');
  const [q, setQ] = useState('');
  const [scanning, setScanning] = useState(false);
  const [group, setGroup] = useState(ALL);
  const [freeName, setFreeName] = useState('');
  const [freeAmount, setFreeAmount] = useState<Kurus | null>(null);
  // Products used most recently come first, so the usual items are at the top without searching.
  const recentRank = useMemo(() => {
    const rank = new Map<string, number>();
    const types = new Set(recentKey.split(','));
    const sales = L.entries.filter((e) => e.items && e.deletedAt === null && types.has(e.type)).sort((a, b) => b.createdAt - a.createdAt);
    for (const e of sales.slice(0, 200)) for (const i of e.items!) if (i.productId && !rank.has(i.productId)) rank.set(i.productId, rank.size);
    return rank;
  }, [L.entries, recentKey]);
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

  const total = itemsTotal(lines);
  const stockText = (id: string) => {
    const s = L.stockLevels.get(id);
    return !s ? '' : s.needsCount ? 'Sayım gerekli' : `${formatQty(s.qty)} kaldı`;
  };

  const add = (p: (typeof L.activeProducts)[number]) => {
    void Haptics.selectionAsync();
    props.onLines((ls) => {
      const i = ls.findIndex((l) => l.productId === p.id);
      if (i >= 0) {
        const copy = ls.slice();
        copy[i] = { ...copy[i], qty: copy[i].qty + 1 };
        return copy;
      }
      return [...ls, { key: newLineKey(), productId: p.id, name: p.name, qty: 1, unit: p.unit, unitPrice: props.priceOf(p), unitCost: props.costOf(p) }];
    });
  };

  const addFree = () => {
    if (!freeAmount || freeAmount <= 0) return;
    props.onLines((ls) => [...ls, { key: newLineKey(), productId: null, name: freeName.trim() || 'Diğer', qty: 1, unit: 'adet', unitPrice: freeAmount }]);
    setFreeName('');
    setFreeAmount(null);
  };

  return (
    <>
      <Plate tone={lines.length > 0 ? 'plate' : 'quiet'} style={{ paddingVertical: space.s2 }}>
        <View style={[styles.cartHead, { borderBottomColor: c.rule }]}>
          <Text style={[type.legend, { color: c.ink2 }]}>{trUpper('Sepet')}</Text>
          <Pop trigger={total}>
            <Text style={[type.headlineSmall, { color: c.ink, fontVariant: ['tabular-nums'] }]} accessibilityLiveRegion="polite">
              {formatTL(total, true)}
            </Text>
          </Pop>
        </View>
        {lines.length === 0 ? (
          <Text style={[type.body, { color: props.error ? c.red : c.ink3, padding: space.s4 }]}>
            {props.error ?? props.emptyHint}
          </Text>
        ) : (
          lines.map((l, i) => (
            <View key={l.key} style={i > 0 ? { borderTopWidth: 1, borderTopColor: c.rule } : undefined}>
              <CartLineRow
                line={l}
                onChange={(n) => props.onLines((ls) => ls.map((x) => (x.key === l.key ? n : x)))}
                onRemove={() => props.onLines((ls) => ls.filter((x) => x.key !== l.key))}
              />
            </View>
          ))
        )}
      </Plate>

      <Field label="Ürün seç">
        {L.activeProducts.some((p) => p.code.trim() !== '') && !props.disabled && (
          <Btn label="Barkod okut" icon="barcode-scan" variant="outline" onPress={() => setScanning(true)} />
        )}
        {scanning && (
          <BarcodeScanner
            title={props.scanTitle}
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
                  accessibilityLabel={`${p.name}, ${formatTL(props.priceOf(p), true)}. Sepete ekle.`}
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
                  sub={[p.group, stockText(p.id)].filter(Boolean).join(' · ') || undefined}
                  trailing={
                    <>
                      <Text style={[type.bodyStrong, { color: c.ink, fontVariant: ['tabular-nums'] }]}>{formatTL(props.priceOf(p), props.priceOf(p) % 100 !== 0)}</Text>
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
        <Input value={freeName} onChangeText={setFreeName} placeholder={props.freePlaceholder} accessibilityLabel={props.freePlaceholder} />
        <AmountField value={freeAmount} onChange={setFreeAmount} label="Tutar" hint="Yazıp “Sepete ekle”ye dokunun." />
        <Btn label="Sepete ekle" icon="cart-plus" variant="outline" disabled={!freeAmount || freeAmount <= 0} onPress={addFree} />
      </Field>
    </>
  );
}

const styles = StyleSheet.create({
  cartHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: space.s4, paddingVertical: space.s2, borderBottomWidth: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.s1 },
  stepBtn: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  addDisc: { width: 44, height: 44, borderRadius: radius.sm + 12, alignItems: 'center', justifyContent: 'center' },
});
