import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { unitLabel } from '../lib/excel';
import { addDays, monthRange } from '../lib/dates';
import { buildReceipt, buildStatement, canReceipt, receiptHtml, safeFileName, statementHtml } from '../lib/documents';
import { shareImage, sharePdf } from '../lib/files';
import { useLedger } from '../lib/store';
import type { ISODate } from '../lib/types';
import { Banner, Btn, Chips, Empty, TopBar } from '../ui/components';
import { ReceiptView, StatementView, type SheetRef } from '../ui/DocumentView';
import { toast } from '../ui/feedback';
import { Screen } from '../ui/shell';
import { space } from '../ui/theme';

type Period = 'tumu' | 'buay' | 'son3' | 'buyil';

function periodStart(p: Period, today: ISODate): ISODate | null {
  const [y, m] = today.split('-').map(Number);
  if (p === 'buay') return monthRange(y, m - 1)[0];
  if (p === 'son3') return addDays(today, -90);
  if (p === 'buyil') return `${y}-01-01`;
  return null;
}

/**
 * Preview of a statement (?tur=ekstre&kisi=…) or a receipt (?tur=fis&kayit=…),
 * with one button for PDF and one for a picture, both opening the share sheet (WhatsApp etc.).
 */
export default function DocumentScreen() {
  const { tur, kisi, kayit } = useLocalSearchParams<{ tur?: string; kisi?: string; kayit?: string }>();
  const L = useLedger();
  const sheet = useRef<SheetRef>(null);
  const [period, setPeriod] = useState<Period>('tumu');
  const [busy, setBusy] = useState(false);
  const isStatement = tur === 'ekstre';
  const shop = L.settings.shop;
  const ownerName = L.settings.businessName;

  const entry = !isStatement && kayit ? L.entries.find((e) => e.id === kayit) : undefined;
  const party = isStatement ? (kisi ? L.partyById.get(kisi) : undefined) : entry?.partyId ? L.partyById.get(entry.partyId) : undefined;

  const doc = useMemo(() => {
    if (isStatement) {
      if (!party) return null;
      return { kind: 'ekstre' as const, d: buildStatement({ entries: L.entries, party, shop, ownerName, from: periodStart(period, L.today), to: L.today }) };
    }
    if (!entry || !canReceipt(entry)) return null;
    return { kind: 'fis' as const, d: buildReceipt({ entry, entries: L.entries, party: party ?? null, shop, ownerName, unitLabel: (u) => unitLabel(u).toLocaleLowerCase('tr-TR') }) };
  }, [isStatement, party, entry, L.entries, L.today, shop, ownerName, period]);

  const title = isStatement ? 'Hesap ekstresi' : doc?.kind === 'fis' ? (doc.d.kind === 'satis' ? 'Satış fişi' : 'Makbuz') : 'Fiş';

  if (!doc) {
    return (
      <Screen header={<TopBar title={title} back />}>
        <Empty icon="file-document-outline" title="Belge hazırlanamadı" body="Kayıt bulunamadı ya da iptal edilmiş." />
      </Screen>
    );
  }

  const fileName =
    doc.kind === 'ekstre' ? `Ekstre-${safeFileName(doc.d.partyName)}-${doc.d.to}` : `${doc.d.kind === 'satis' ? 'Fis' : 'Makbuz'}-${doc.d.number}`;
  const shareTitle = doc.kind === 'ekstre' ? 'Ekstreyi gönder' : 'Fişi gönder';

  const run = async (how: 'pdf' | 'resim') => {
    if (busy) return;
    setBusy(true);
    try {
      let ok: boolean;
      if (how === 'pdf') {
        const html = doc.kind === 'ekstre' ? statementHtml(doc.d) : receiptHtml(doc.d);
        ok = await sharePdf(html, fileName, doc.kind === 'ekstre' ? 'a4' : 'a5', shareTitle);
      } else {
        const tmp = await captureRef(sheet, { format: 'png', quality: 1, result: 'tmpfile' });
        ok = await shareImage(tmp, fileName, shareTitle);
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
      header={<TopBar title={title} back />}
      footer={
        <View style={{ flexDirection: 'row', gap: space.s3 }}>
          <Btn label="PDF gönder" icon="file-pdf-box" style={{ flex: 1 }} disabled={busy} onPress={() => void run('pdf')} />
          <Btn label="Resim gönder" icon="image-outline" variant="outline" style={{ flex: 1 }} disabled={busy} onPress={() => void run('resim')} />
        </View>
      }
    >
      {shopEmpty && (
        <Banner
          icon="store-outline"
          text="Dükkânınızın adı, telefonu ve adresi belgenin üstünde görünsün mü?"
          action={<Btn label="Bilgileri ekle" variant="outline" compact onPress={() => router.push('/ayarlar/dukkan')} />}
        />
      )}
      {doc.kind === 'ekstre' && (
        <Chips<Period>
          label="Dönem"
          value={period}
          onChange={setPeriod}
          scroll
          options={[
            { value: 'tumu', label: 'Tümü' },
            { value: 'buay', label: 'Bu ay' },
            { value: 'son3', label: 'Son 3 ay' },
            { value: 'buyil', label: 'Bu yıl' },
          ]}
        />
      )}
      {doc.kind === 'ekstre' ? <StatementView ref={sheet} doc={doc.d} /> : <ReceiptView ref={sheet} doc={doc.d} />}
    </Screen>
  );
}
