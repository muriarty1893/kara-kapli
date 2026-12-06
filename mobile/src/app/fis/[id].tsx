import { useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { formatClock, formatDayHeading } from '../../lib/dates';
import { decodeInk } from '../../lib/handwritten';
import { setHandwrittenDeleted, useLedger } from '../../lib/store';
import { Btn, Empty, IconBtn, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { confirmDialog, toast } from '../../ui/feedback';
import { handwrittenFileName, HandwrittenPaper, sendHandwritten, type PaperRef } from '../../ui/HandwrittenPaper';
import { HandwrittenBooking } from '../../ui/HandwrittenBooking';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

/** One sent handwritten receipt, as it went out, ready to send again. */
export default function HandwrittenReceiptView() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  const { width } = useWindowDimensions();
  const paper = useRef<PaperRef>(null);
  const [busy, setBusy] = useState(false);
  const r = L.handwritten.find((h) => h.id === id);
  const strokes = useMemo(() => (r ? decodeInk(r.ink) : []), [r]);

  if (!r || r.deletedAt !== null) {
    return (
      <Screen header={<TopBar title="Fiş" back />}>
        <Empty icon="archive-outline" title="Fiş bulunamadı" body="Silinmiş olabilir." />
      </Screen>
    );
  }

  const send = async (how: 'pdf' | 'resim') => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await sendHandwritten(how, { shop: r.shop, date: r.date, strokes, rows: r.rows, printed: r.printed }, paper, handwrittenFileName(r.date, new Date(r.sentAt)));
      if (!ok) toast('Bu telefonda paylaşma açılamadı.');
    } catch {
      toast(how === 'pdf' ? 'PDF hazırlanamadı. Tekrar deneyin.' : 'Resim hazırlanamadı. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirmDialog({ title: 'Fiş arşivden silinsin mi?', body: 'Müşteriye gönderilmiş olan kopya onda kalır.', confirm: 'Sil', danger: true });
    if (!ok) return;
    await setHandwrittenDeleted(r.id, true);
    toast('Fiş silindi.', { label: 'Geri al', run: () => void setHandwrittenDeleted(r.id, false) });
    goBack();
  };

  return (
    <Screen
      header={<TopBar title="Fiş" back right={<IconBtn icon="trash-can-outline" label="Fişi sil" color={c.onCobalt} onPress={() => void remove()} />} />}
      footer={
        <View style={{ flexDirection: 'row', gap: space.s3 }}>
          <Btn label="PDF gönder" icon="file-pdf-box" style={{ flex: 1 }} disabled={busy} onPress={() => void send('pdf')} />
          <Btn label="Resim gönder" icon="image-outline" variant="outline" style={{ flex: 1 }} disabled={busy} onPress={() => void send('resim')} />
        </View>
      }
    >
      <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>
        {formatDayHeading(r.date, L.today)} · {formatClock(r.sentAt)} gönderildi
      </Text>
      <HandwrittenPaper ref={paper} shop={r.shop} date={r.date} strokes={strokes} rows={r.rows} printed={r.printed} width={width - 2 * space.s4} shadow={c.shadow} />
      <HandwrittenBooking receipt={r} />
    </Screen>
  );
}
