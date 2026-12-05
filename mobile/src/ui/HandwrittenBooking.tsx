import { useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { canReadHandwriting, onReadingChange, readAndBook, readingNow } from '../lib/handwrittenReader';
import { markHandwrittenChecked, useLedger } from '../lib/store';
import type { Entry, HandwrittenReceipt } from '../lib/types';
import { Banner, Btn, List, Section } from './components';
import { confirmDialog, toast } from './feedback';
import { EntryRow } from './rows';
import { space, useTheme } from './theme';

/**
 * What a sent handwritten receipt put in the ledger: the records it made, and when the sums or
 * the customer need a look, the "kontrol edilecek" marks with a way to clear them.
 */
export function HandwrittenBooking(props: { receipt: HandwrittenReceipt }) {
  const r = props.receipt;
  const L = useLedger();
  const { c, type } = useTheme();
  const reading = useSyncExternalStore(onReadingChange, () => readingNow(r.id));
  const [model, setModel] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!canReadHandwriting) return null;

  const run = async (force: boolean) => {
    setFailed(false);
    const res = await readAndBook(r.id, { force, onModel: () => setModel(true) });
    setModel(false);
    if (res.status === 'failed') setFailed(true);
    else if (res.status === 'booked') toast(res.meaning.marks.length ? 'Deftere işlendi. Kontrol edilecek.' : 'Deftere işlendi.');
  };

  const readOld = async () => {
    const ok = await confirmDialog({
      title: 'Fiş deftere işlensin mi?',
      body: 'Yazılanlar okunup veresiye, tahsilat ve iade olarak deftere yazılır. Bu satışı elle girdiyseniz iki kez yazılmış olur.',
      confirm: 'İşle',
    });
    if (ok) await run(true);
  };

  const readAgain = async () => {
    const ok = await confirmDialog({
      title: 'Fiş yeniden okunsun mu?',
      body: 'Bu fişten deftere yazılan kayıtlar yeni okumayla değişir. Elle yaptığınız düzeltmeler gider.',
      confirm: 'Yeniden oku',
    });
    if (ok) await run(true);
  };

  if (reading) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 56 }} accessibilityLiveRegion="polite">
        <ActivityIndicator color={c.cobalt} />
        <Text style={[type.body, { color: c.ink2, flex: 1 }]}>
          {model ? 'Yazı okuma modeli iniyor (bir kere, yaklaşık 20 MB)…' : 'Okunuyor, deftere işleniyor…'}
        </Text>
      </View>
    );
  }

  const failure = failed && (
    <Banner tone="red" icon="alert-circle-outline" text="Okunamadı. Yazı okuma modeli ilk seferde internetten iner; internete bağlanıp tekrar deneyin." />
  );

  // Never read: a receipt from before reading existed, or one whose first reading could not run.
  if (r.readInk === undefined) {
    return (
      <View style={{ gap: space.s3 }}>
        {failure}
        <Text style={[type.bodySmall, { color: c.ink3 }]}>
          {r.autoBook ? 'Bu fiş henüz deftere işlenmedi; internet olunca kendiliğinden işlenir.' : 'Bu fiş deftere işlenmedi.'}
        </Text>
        <Btn label="Oku ve deftere işle" icon="text-recognition" variant="outline" onPress={() => void (r.autoBook ? run(true) : readOld())} />
      </View>
    );
  }

  const ids = Object.values(r.booked ?? {});
  const entries = ids.map((id) => L.entries.find((e) => e.id === id)).filter((e): e is Entry => !!e && e.deletedAt === null);
  const lookups = { partyById: L.partyById, categoryById: L.categoryById, accountById: L.accountById, today: L.today };
  const open = (r.marks?.length ?? 0) > 0 && !r.checked;

  return (
    <Section title="Deftere işlendi">
      {failure}
      {open && (
        <Banner
          icon="alert-outline"
          text={`Kontrol edilecek: ${r.marks!.join(' · ')}`}
          action={<Btn label="Kontrol ettim" compact variant="outline" onPress={() => void markHandwrittenChecked(r.id).then(() => toast('İşaret kaldırıldı.'))} />}
        />
      )}
      {entries.length > 0 ? (
        <List>
          {entries.map((e) => (
            <EntryRow key={e.id} entry={e} l={lookups} />
          ))}
        </List>
      ) : (
        <Text style={[type.body, { color: c.ink2 }]}>Fişte deftere yazılacak satır bulunamadı.</Text>
      )}
      {r.readInk !== r.ink && <Text style={[type.bodySmall, { color: c.ink3 }]}>Son yazılanlar henüz işlenmedi.</Text>}
      <Btn label="Yeniden oku" icon="refresh" variant="text" onPress={() => void readAgain()} />
    </Section>
  );
}
