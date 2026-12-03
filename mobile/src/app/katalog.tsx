import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { toISO } from '../lib/dates';
import { buildCatalog, catalogHtml, safeFileName } from '../lib/documents';
import { unitLabel } from '../lib/excel';
import { shareImage, sharePdf } from '../lib/files';
import { useLedger } from '../lib/store';
import { Banner, Btn, Chips, Empty, TopBar } from '../ui/components';
import { CatalogView, type SheetRef } from '../ui/DocumentView';
import { toast } from '../ui/feedback';
import { Screen } from '../ui/shell';
import { space } from '../ui/theme';

const ALL = '__hepsi';

/**
 * A price list to send to a customer: product names and selling prices only.
 * The cost (geliş fiyatı) never appears here; buildCatalog does not copy it.
 */
export default function CatalogScreen() {
  const { grup } = useLocalSearchParams<{ grup?: string }>();
  const L = useLedger();
  const sheet = useRef<SheetRef>(null);
  const [group, setGroup] = useState(grup && L.productGroups.includes(grup) ? grup : ALL);
  const [busy, setBusy] = useState(false);
  const shop = L.settings.shop;

  const doc = useMemo(
    () =>
      buildCatalog({
        products: L.products,
        shop,
        ownerName: L.settings.businessName,
        group: group === ALL ? null : group,
        unitLabel: (u) => unitLabel(u),
      }),
    [L.products, shop, L.settings.businessName, group],
  );

  if (L.activeProducts.length === 0) {
    return (
      <Screen header={<TopBar title="Katalog" back />}>
        <Empty icon="book-open-variant" title="Henüz ürün yok" body="Katalog, ürünlerinizin satış fiyatlarından hazırlanır. Önce ürün ekleyin." />
      </Screen>
    );
  }

  const fileName = `Fiyat-listesi-${group === ALL ? '' : `${safeFileName(group)}-`}${toISO(doc.issuedAt)}`;

  const run = async (how: 'pdf' | 'resim') => {
    if (busy || doc.count === 0) return;
    setBusy(true);
    try {
      let ok: boolean;
      if (how === 'pdf') {
        ok = await sharePdf(catalogHtml(doc), fileName, 'a4', 'Kataloğu gönder');
      } else {
        const tmp = await captureRef(sheet, { format: 'png', quality: 1, result: 'tmpfile' });
        ok = await shareImage(tmp, fileName, 'Kataloğu gönder');
      }
      if (!ok) toast('Bu telefonda paylaşma açılamadı.');
    } catch {
      toast(how === 'pdf' ? 'PDF hazırlanamadı. Tekrar deneyin.' : 'Resim hazırlanamadı. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  const shopEmpty = !shop.name.trim() && !shop.phone.trim() && !shop.address.trim();

  return (
    <Screen
      header={<TopBar title="Katalog" back />}
      footer={
        <View style={{ flexDirection: 'row', gap: space.s3 }}>
          <Btn label="PDF gönder" icon="file-pdf-box" style={{ flex: 1 }} disabled={busy || doc.count === 0} onPress={() => void run('pdf')} />
          <Btn label="Resim gönder" icon="image-outline" variant="outline" style={{ flex: 1 }} disabled={busy || doc.count === 0} onPress={() => void run('resim')} />
        </View>
      }
    >
      <Banner icon="eye-off-outline" text="Müşteriye gönderilir: yalnızca ürün adları ve satış fiyatları. Geliş fiyatı yazılmaz." />
      {shopEmpty && (
        <Banner
          icon="store-outline"
          text="Dükkânınızın adı, telefonu ve adresi kataloğun üstünde görünsün mü?"
          action={<Btn label="Bilgileri ekle" variant="outline" compact onPress={() => router.push('/ayarlar/dukkan')} />}
        />
      )}
      {L.productGroups.length > 0 && (
        <Chips label="Hangi ürünler" scroll value={group} onChange={setGroup} options={[{ value: ALL, label: 'Hepsi' }, ...L.productGroups.map((g) => ({ value: g, label: g }))]} />
      )}
      <CatalogView ref={sheet} doc={doc} />
    </Screen>
  );
}
