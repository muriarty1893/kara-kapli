import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { UNITS, unitLabel } from '../../lib/excel';
import { findByBarcode, formatQty, margin as marginOf } from '../../lib/ledger';
import { parseStockQty } from '../../lib/stock';
import { saveProduct, saveStockCount, setProductDeleted, useLedger } from '../../lib/store';
import type { Kurus, ProductUnit } from '../../lib/types';
import { AmountField, Btn, Chips, Field, Input, TopBar } from '../../ui/components';
import { BarcodeScanner } from '../../ui/BarcodeScanner';
import { goBack } from '../../ui/EntryForm';
import { confirmDialog, toast } from '../../ui/feedback';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

export default function ProductForm() {
  const { id, grup, kod } = useLocalSearchParams<{ id?: string; grup?: string; kod?: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  const existing = id ? L.products.find((p) => p.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [price, setPrice] = useState<Kurus | null>(existing?.price ?? null);
  const [cost, setCost] = useState<Kurus | null>(existing?.cost ?? null);
  const [unit, setUnit] = useState<ProductUnit>(existing?.unit ?? 'adet');
  const [group, setGroup] = useState(existing?.group ?? grup ?? '');
  const [code, setCode] = useState(existing?.code ?? kod ?? '');
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState(existing?.note ?? '');
  const level = existing ? L.stockLevels.get(existing.id) : undefined;
  const [stockText, setStockText] = useState(level ? formatQty(level.qty) : '');
  const [tried, setTried] = useState(false);
  // Bumped after "Kaydet, yenisini ekle" so the fields start empty again.
  const [round, setRound] = useState(0);

  const margin = marginOf(price, cost);
  const stockQty = parseStockQty(stockText);
  const stockError = tried && stockText.trim() !== '' && stockQty === null ? 'Stok bir sayı olmalı, örneğin 12 ya da 12,5.' : null;
  const nameError = tried && name.trim().length < 2 ? 'Ürünün adını yazın.' : null;
  const priceError = tried && (price === null || price < 0) ? 'Fiyatı yazın.' : null;
  const dup =
    !existing && name.trim().length > 1 && L.activeProducts.some((p) => p.name.toLocaleLowerCase('tr-TR') === name.trim().toLocaleLowerCase('tr-TR'));

  const submit = async (another: boolean) => {
    setTried(true);
    if (name.trim().length < 2 || price === null || price < 0 || (stockText.trim() !== '' && stockQty === null)) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      return;
    }
    const saved = await saveProduct({ ...(existing ?? {}), name: name.trim().replace(/\s+/g, ' '), price, cost, unit, group: group.trim(), code: code.trim(), note: note.trim() });
    // A typed stock is a count from today; an unchanged number adds nothing.
    if (stockQty !== null && (!level || level.qty !== stockQty || level.needsCount)) await saveStockCount(saved.id, stockQty);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (another) {
      toast(`${saved.name} eklendi. Sıradakini yazın.`, undefined, 2500);
      setName('');
      setPrice(null);
      setCost(null);
      setStockText('');
      setCode('');
      setNote('');
      setTried(false);
      setRound((r) => r + 1);
      return;
    }
    toast(existing ? 'Değişiklik kaydedildi.' : `${saved.name} eklendi.`);
    goBack();
  };

  const footer = existing ? (
    <Btn label="Değişikliği kaydet" onPress={() => submit(false)} />
  ) : (
    <View style={{ flexDirection: 'row', gap: space.s3 }}>
      <Btn label="Kaydet, yenisi" variant="outline" style={{ flex: 1 }} onPress={() => submit(true)} />
      <Btn label="Kaydet" style={{ flex: 1 }} onPress={() => submit(false)} />
    </View>
  );

  return (
    <Screen header={<TopBar title={existing ? 'Ürünü düzenle' : 'Yeni ürün'} back />} footer={footer}>
      <Field label="Ürünün adı" error={nameError} hint={dup ? 'Bu isimde bir ürün zaten var.' : null}>
        <Input
          key={`ad-${round}`}
          value={name}
          onChangeText={setName}
          autoCapitalize="sentences"
          invalid={!!nameError}
          accessibilityLabel="Ürünün adı"
          placeholder="Örn. Vida 4x40"
          autoFocus={!existing}
        />
      </Field>
      <AmountField key={`fiyat-${round}`} label="Satış fiyatı" value={price} onChange={setPrice} error={priceError} selectOnFocus />
      <AmountField
        key={`gelis-${round}`}
        label="Geliş fiyatı (isteğe bağlı)"
        value={cost}
        onChange={setCost}
        selectOnFocus
        hint="Toptancıya ödediğiniz fiyat. Yalnızca siz görürsünüz; katalogda ve fişte çıkmaz."
      />
      {margin && <Text style={[type.bodyStrong, { color: margin.diff >= 0 ? c.green : c.red, paddingHorizontal: space.s1 }]}>{margin.text}</Text>}
      <Field label="Neye göre satılıyor?">
        <Chips label="Birim" value={unit} onChange={setUnit} options={UNITS} />
      </Field>
      <Field
        label="Stok (isteğe bağlı)"
        error={stockError}
        hint={
          level?.needsCount
            ? 'Satılan, stoktakinden fazlaydı. Raftakini sayıp yazın.'
            : 'Elinizde kaç tane var? Yazarsanız satışta düşer, ürün ürün alışta artar. Boş bırakırsanız stok tutulmaz.'
        }
      >
        <Input
          key={`stok-${round}`}
          value={stockText}
          onChangeText={setStockText}
          keyboardType="decimal-pad"
          invalid={!!stockError}
          accessibilityLabel="Stok"
          placeholder={`Örn. 40 ${unitLabel(unit)}`}
        />
      </Field>
      <Field label="Grup (isteğe bağlı)" hint="Aynı gruptakilere birlikte zam yapabilirsiniz.">
        <Input value={group} onChangeText={setGroup} autoCapitalize="sentences" placeholder="Örn. Vida, Boya, Elektrik" accessibilityLabel="Grup" />
        {L.productGroups.length > 0 && (
          <Chips label="Var olan gruplar" value={group.trim()} onChange={setGroup} options={L.productGroups.slice(0, 12).map((g) => ({ value: g, label: g }))} />
        )}
        <Btn label="Grupları düzenle" icon="tag-multiple-outline" variant="text" compact onPress={() => router.push('/ayarlar/kategoriler?tur=grup')} />
      </Field>
      <Field label="Kod ya da barkod (isteğe bağlı)" hint="Excel’den fiyat yüklerken ürünü bununla da bulur.">
        <View style={{ flexDirection: 'row', gap: space.s2 }}>
          <Input key={`kod-${round}`} style={{ flex: 1 }} value={code} onChangeText={setCode} autoCapitalize="characters" accessibilityLabel="Kod ya da barkod" />
          <Btn label="Okut" icon="barcode-scan" variant="outline" onPress={() => setScanning(true)} />
        </View>
        {scanning && (
          <BarcodeScanner
            once
            title="Ürünün barkodunu okutun"
            onClose={() => setScanning(false)}
            onScan={(scanned) => {
              const other = findByBarcode(L.activeProducts, scanned);
              if (other && other.id !== existing?.id) return { ok: false, text: `Bu barkod “${other.name}” ürününde kayıtlı.` };
              setCode(scanned);
              return { ok: true, text: scanned };
            }}
          />
        )}
      </Field>
      <Field label="Not (isteğe bağlı)">
        <Input key={`not-${round}`} value={note} onChangeText={setNote} multiline accessibilityLabel="Not" placeholder="Örn. Akdeniz Toptan’dan geliyor" />
      </Field>

      {existing && existing.deletedAt === null && (
        <Btn
          label="Ürünü sil"
          variant="danger"
          onPress={async () => {
            const ok = await confirmDialog({
              title: `${existing.name} silinsin mi?`,
              body: 'Ürün listeden kalkar. Eski satışlarda adı ve fiyatı durur.',
              confirm: 'Sil',
              danger: true,
            });
            if (!ok) return;
            await setProductDeleted(existing.id, true);
            toast(`${existing.name} silindi.`, { label: 'Geri al', run: () => void setProductDeleted(existing.id, false) });
            router.dismissTo('/urunler');
          }}
        />
      )}
    </Screen>
  );
}
