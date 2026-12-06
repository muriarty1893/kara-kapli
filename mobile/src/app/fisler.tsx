import { router } from 'expo-router';
import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { formatClock, formatDayHeading } from '../lib/dates';
import { decodeInk, PAPER, ROWS } from '../lib/handwritten';
import { useLedger } from '../lib/store';
import type { HandwrittenReceipt } from '../lib/types';
import { Btn, Empty, Section, TopBar } from '../ui/components';
import { HandwrittenPaper } from '../ui/HandwrittenPaper';
import { Screen, useGrowingLimit } from '../ui/shell';
import { space, useTheme } from '../ui/theme';

const COLS = 3;

/** A small picture of the receipt itself: he finds one by how it looks, like flipping a receipt book. */
const Thumb = memo(function Thumb({ r, width }: { r: HandwrittenReceipt; width: number }) {
  const { c, type } = useTheme();
  const strokes = useMemo(() => decodeInk(r.ink), [r.ink]);
  return (
    <Pressable
      onPress={() => router.push(`/fis/${r.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${formatDayHeading(r.date)} saat ${formatClock(r.sentAt)} gönderilen fiş${(r.marks?.length ?? 0) > 0 && !r.checked ? ', kontrol edilecek' : ''}. Aç.`}
      style={({ pressed }) => [styles.thumb, { width, opacity: pressed ? 0.7 : 1 }]}
    >
      {/* A long receipt shows its top, A5-shaped, so the grid stays even; the full one opens on tap. */}
      <View style={{ width, height: (width * PAPER.h) / PAPER.w, overflow: 'hidden' }}>
        <HandwrittenPaper shop={r.shop} date={r.date} strokes={strokes} rows={r.rows} printed={r.printed} width={width} />
      </View>
      {(r.rows ?? ROWS) > ROWS && <Text style={[type.bodySmall, { color: c.ink3, textAlign: 'center', fontSize: 12 }]}>Uzun fiş</Text>}
      <Text style={[type.bodySmall, { color: c.ink2, textAlign: 'center', fontVariant: ['tabular-nums'] }]}>{formatClock(r.sentAt)}</Text>
      {(r.marks?.length ?? 0) > 0 && !r.checked && (
        <Text style={[type.tag, { color: c.mustardInk, textAlign: 'center' }]}>KONTROL EDİLECEK</Text>
      )}
    </Pressable>
  );
});

/** Every handwritten receipt that was sent, newest first, by day. */
export default function HandwrittenArchive() {
  const L = useLedger();
  const { c, type } = useTheme();
  const { width } = useWindowDimensions();
  const thumbW = Math.floor((width - 2 * space.s4 - (COLS - 1) * space.s3) / COLS);

  const list = useMemo(() => L.handwritten.filter((h) => h.deletedAt === null).sort((a, b) => b.sentAt - a.sentAt), [L.handwritten]);
  const shown = useGrowingLimit(list.length);
  const days = useMemo(() => {
    const out: { date: string; items: HandwrittenReceipt[] }[] = [];
    for (const r of list.slice(0, shown)) {
      const last = out[out.length - 1];
      if (last && last.date === r.date) last.items.push(r);
      else out.push({ date: r.date, items: [r] });
    }
    return out;
  }, [list, shown]);

  return (
    <Screen header={<TopBar title="Gönderilen fişler" back />}>
      {list.length === 0 ? (
        <Empty
          icon="archive-outline"
          title="Henüz gönderilen fiş yok"
          body="Elle yazıp PDF ya da resim olarak gönderdiğiniz her fiş burada saklanır. Sonra açıp tekrar gönderebilirsiniz."
          action={<Btn label="Elle fiş yaz" icon="draw" onPress={() => router.replace('/elle')} />}
        />
      ) : (
        <>
          <Text style={[type.bodySmall, { color: c.ink3, paddingHorizontal: space.s1 }]}>{list.length} fiş · Açmak için fişe dokunun.</Text>
          {days.map((d) => (
            <Section key={d.date} title={formatDayHeading(d.date, L.today)}>
              <View style={styles.grid}>
                {d.items.map((r) => (
                  <Thumb key={r.id} r={r} width={thumbW} />
                ))}
              </View>
            </Section>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s3 },
  thumb: { gap: space.s1 },
});
