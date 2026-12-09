import * as Haptics from 'expo-haptics';
import { router, useIsFocused } from 'expo-router';
import { useMemo, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate, fromISO, WEEKDAYS } from '../../lib/dates';
import { periodTotals, salesBreakdown, upcomingCheques } from '../../lib/ledger';
import { formatTL } from '../../lib/money';
import { removeDemo, useLedger } from '../../lib/store';
import { Banner, Btn, Empty, Icon, IconBtn, List, MoreLink, PersonDisc, Plate, Row, Section, StrikingAmount } from '../../ui/components';
import { CloudStaleBanner } from '../../ui/CloudQr';
import { confirmDialog, toast } from '../../ui/feedback';
import { ChequeRow, EntryRow } from '../../ui/rows';
import { Screen } from '../../ui/shell';
import { UpdateBanner } from '../../ui/UpdateBanner';
import { space, useTheme } from '../../ui/theme';

const DAY = 86_400_000;

export default function Home() {
  const L = useLedger();
  // Handwritten receipts read into the ledger whose sums or customer need a look.
  const toCheck = useMemo(() => L.handwritten.filter((h) => h.deletedAt === null && (h.marks?.length ?? 0) > 0 && !h.checked), [L.handwritten]);
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const strike = useRef(new Animated.Value(1)).current;
  const focused = useIsFocused();
  const t = L.today;
  const k = L.kasa;
  // Passes over every record, done once per change rather than on every render.
  const { todays, todayTotals, todaySales, activeCount } = useMemo(
    () => ({
      todays: L.entries.filter((e) => e.date === t).sort((a, b) => b.createdAt - a.createdAt),
      todayTotals: periodTotals(L.entries, t, t),
      todaySales: salesBreakdown(L.entries, t, t),
      activeCount: L.entries.filter((e) => e.deletedAt === null).length,
    }),
    [L.entries, t],
  );
  const upcoming = useMemo(() => upcomingCheques(L.cheques, t, 14), [L.cheques, t]);
  const waitingCount = L.cheques.filter((q) => q.deletedAt === null && q.status === 'bekliyor').length;
  const s = L.settings;
  const d = fromISO(t);
  const daysSinceBackup = s.lastBackupAt ? Math.floor((Date.now() - s.lastBackupAt) / DAY) : null;
  const needsBackup = activeCount >= 10 && !L.hasDemo && (daysSinceBackup === null || daysSinceBackup >= 7);
  const lookups = { partyById: L.partyById, categoryById: L.categoryById, accountById: L.accountById, today: t };
  // Extra bank accounts with money in them (or still listed); the rest of "banka" is his own account.
  const extraAccounts: [string, string, number][] = [...L.accountById.values()]
    .map((a): [string, string, number] => [a.id, a.name, L.accountMoney.get(a.id) ?? 0])
    .filter(([id, , v]) => v !== 0 || L.accountById.get(id)?.deletedAt === null);
  const ownBank = k.banka - extraAccounts.reduce((sum, [, , v]) => sum + v, 0);
  const topDebtors = useMemo(
    () =>
      L.activeParties
        .map((p) => ({ p, b: L.balances.get(p.id) ?? 0 }))
        .filter((x) => x.b > 0)
        .sort((a, b) => b.b - a.b)
        .slice(0, 5),
    [L.activeParties, L.balances],
  );

  const onStrike = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    strike.setValue(0.96);
    Animated.spring(strike, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  };

  const half = (key: 'alacak' | 'borc') => {
    const alacak = key === 'alacak';
    const value = alacak ? L.owed.alacak : L.owed.borc;
    const count = alacak ? L.owed.alacakCount : L.owed.borcCount;
    return (
      <Pressable
        onPress={() => router.push(`/kisiler?sira=${key}`)}
        accessibilityRole="button"
        accessibilityLabel={`${alacak ? 'Alacak, açık hesap' : 'Borç, toptancılara'}: ${formatTL(value)}, ${count} kişi. Listele.`}
        android_ripple={{ color: 'rgba(255,255,255,0.18)' }}
        style={styles.half}
      >
        <Text style={[type.legend, { color: c.onCobalt }]}>{alacak ? 'ALACAK' : 'BORÇ'}</Text>
        <Text style={[type.bodySmall, { color: c.onCobalt2 }]}>{alacak ? 'açık hesap' : 'toptancılara'}</Text>
        <StrikingAmount
          value={value}
          memoryKey={key}
          active={focused}
          onStrike={onStrike}
          label={alacak ? 'Alacak' : 'Borç'}
          fit
          style={[type.headline, { color: alacak ? '#c9f5d3' : '#ffd2cc', marginTop: space.s1, fontVariant: ['tabular-nums'] }]}
        />
        <Text style={[type.bodySmall, { color: c.onCobalt2 }]}>{count > 0 ? `${count} kişi` : 'Yok'}</Text>
      </Pressable>
    );
  };

  const header = (
    <View style={{ backgroundColor: c.cobalt, paddingTop: insets.top + space.s3, paddingHorizontal: space.s4, paddingBottom: space.s5 }}>
      <View style={styles.bandRow}>
        <View style={{ flex: 1 }}>
          <Text style={[type.title, { color: c.onCobalt, fontSize: type.title.fontSize + 2 }]} accessibilityRole="header" numberOfLines={1}>
            {s.businessName ? `Merhaba, ${s.businessName}` : 'Hesap Defteri'}
          </Text>
          <Text style={[type.bodySmall, { color: c.onCobalt2 }]}>
            {WEEKDAYS[d.getDay()]}, {formatDate(t)}
          </Text>
        </View>
        <IconBtn icon="cog-outline" label="Ayarlar" showLabel color={c.onCobalt} onPress={() => router.push('/ayarlar')} />
      </View>
      <Animated.View style={{ transform: [{ scale: strike }], marginTop: space.s4 }}>
        <Plate tone="cobalt" mounted style={{ paddingVertical: space.s4, paddingHorizontal: space.s2, flexDirection: 'row' }}>
          {half('alacak')}
          <View style={[styles.divider, { backgroundColor: c.onCobalt2 }]} />
          {half('borc')}
        </Plate>
      </Animated.View>
    </View>
  );

  return (
    <Screen header={header} nav="/" scrollHeader>
      <UpdateBanner />
      <CloudStaleBanner />
      {toCheck.length > 0 && (
        <Banner
          icon="alert-outline"
          text={toCheck.length === 1 ? 'Bir elle fiş kontrol edilecek.' : `${toCheck.length} elle fiş kontrol edilecek.`}
          action={<Btn label="Gör" variant="outline" compact onPress={() => router.push(toCheck.length === 1 ? `/fis/${toCheck[0].id}` : '/fisler')} />}
        />
      )}
      {L.hasDemo && (
        <Banner
          text="Örnek verilerle bakıyorsunuz. Kendi kayıtlarınıza başlamadan önce silin."
          action={
            <Btn
              label="Sil"
              variant="outline"
              compact
              accessibilityLabel="Örnek verileri sil"
              onPress={async () => {
                const ok = await confirmDialog({
                  title: 'Örnek veriler silinsin mi?',
                  body: 'Sadece örnek kayıtlar silinir. Sizin yazdığınız kayıtlar kalır.',
                  confirm: 'Örnekleri sil',
                  danger: true,
                });
                if (ok) {
                  await removeDemo();
                  toast('Örnek veriler silindi. Defteriniz hazır.');
                }
              }}
            />
          }
        />
      )}

      <View style={styles.actions}>
        <Btn big variant="green" icon="cart-outline" label="Satış" style={{ flex: 1 }} onPress={() => router.push('/satis')} />
        <Btn big variant="primary" icon="hand-coin-outline" label="Tahsilat" style={{ flex: 1 }} onPress={() => router.push('/ekle/tahsilat')} />
      </View>
      <View style={[styles.actions, { marginTop: -space.s2 }]}>
        <Btn variant="outline" icon="draw" label="Elle fiş" accessibilityLabel="Elle fiş yaz ve gönder" style={{ flex: 1 }} onPress={() => router.push('/elle')} />
        <Btn variant="outline" icon="dots-horizontal" label="Diğer" accessibilityLabel="Diğer kayıtlar: gider, veresiye, borç" style={{ flex: 1 }} onPress={() => router.push('/ekle')} />
      </View>

      <Pressable onPress={() => router.push('/raporlar?gorunum=islemler')} accessibilityRole="button" accessibilityLabel={`Kasada ${formatTL(k.total)}. Nakit ${formatTL(k.nakit)}, banka ${formatTL(k.banka)}.`}>
        <Plate tone="quiet" style={styles.kasa}>
          <View style={{ flex: 1 }}>
            <Text style={[type.legend, { color: c.ink2 }]}>KASADA</Text>
            {/* Each pair wraps as a unit, so "Banka" never lands on a line without its figure. */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.s3 }}>
              <Text style={[type.bodySmall, { color: c.ink3, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                Nakit {formatTL(k.nakit)}
              </Text>
              <Text style={[type.bodySmall, { color: c.ink3, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                {extraAccounts.length > 0 ? 'Kendi hesabım' : 'Banka'} {formatTL(ownBank)}
              </Text>
              {extraAccounts.map(([id, name, v]) => (
                <Text key={id} style={[type.bodySmall, { color: c.ink3, fontVariant: ['tabular-nums'] }]} numberOfLines={1}>
                  {name} {formatTL(v)}
                </Text>
              ))}
            </View>
          </View>
          <Text style={[type.headlineSmall, { color: k.total < 0 ? c.red : c.ink, fontVariant: ['tabular-nums'] }]}>{formatTL(k.total)}</Text>
        </Plate>
      </Pressable>

      {needsBackup && (
        <Banner
          icon="content-save-alert-outline"
          text={`${daysSinceBackup === null ? 'Henüz hiç yedek almadınız.' : `Son yedek ${daysSinceBackup} gün önce.`} Telefon bozulursa kayıtlar gider.`}
          action={<Btn label="Yedek al" variant="outline" compact onPress={() => router.push('/ayarlar')} />}
        />
      )}

      {topDebtors.length > 0 && (
        <Section title="En çok borçlu müşteriler">
          <List>
            {topDebtors.map(({ p, b }) => (
              <Row
                key={p.id}
                onPress={() => router.push(`/kisiler/${p.id}`)}
                leading={<PersonDisc name={p.name} />}
                title={p.name}
                sub={p.phone || undefined}
                trailing={<Text style={[type.amount, { color: c.green, fontVariant: ['tabular-nums'] }]}>{formatTL(b)}</Text>}
              />
            ))}
          </List>
          {L.owed.alacakCount > topDebtors.length && <MoreLink label={`Bütün borçlular (${L.owed.alacakCount})`} onPress={() => router.push('/kisiler?sira=alacak')} />}
        </Section>
      )}

      <Section
        title="Bugün"
        aside={
          todays.length > 0 ? (
            <Text style={[type.bodySmall, { fontVariant: ['tabular-nums'] }]}>
              <Text style={{ color: c.green }}>+{formatTL(todayTotals.kasaIn)}</Text>
              <Text style={{ color: c.ink3 }}> · </Text>
              <Text style={{ color: c.red }}>−{formatTL(todayTotals.kasaOut)}</Text>
            </Text>
          ) : undefined
        }
      >
        {todays.length > 0 && (
          <View style={styles.todayStats}>
            <Stat label="Satış" value={formatTL(todaySales.cash + todaySales.credit)} sub={todaySales.credit > 0 ? `${formatTL(todaySales.credit)} veresiye` : `${todaySales.saleCount} satış`} />
            <Stat label="Tahsilat" value={formatTL(todaySales.collected)} sub="müşterilerden" />
          </View>
        )}
        {todays.length === 0 ? (
          <Empty
            title="Bugün henüz kayıt yok"
            body={
              activeCount === 0
                ? 'Önce şu an kasada ve bankada ne kadar para olduğunu yazın. Sonra satış yaptıkça “Satış”, borç ödeyen olunca “Tahsilat” düğmesine dokunun.'
                : 'Satış yaptıkça yeşil “Satış”, borç ödeyen olunca “Tahsilat” düğmesine dokunun.'
            }
            action={activeCount === 0 ? <Btn label="Kasadaki parayı yaz" variant="outline" onPress={() => router.push('/ekle/devir')} /> : undefined}
          />
        ) : (
          <>
            <List>
              {todays.slice(0, 6).map((e) => (
                <EntryRow key={e.id} entry={e} l={lookups} />
              ))}
            </List>
            <MoreLink label="Bütün işlemler" onPress={() => router.push('/raporlar?gorunum=islemler')} />
          </>
        )}
      </Section>

      <Section title="Vadesi gelenler" aside={waitingCount > 0 ? <Text style={[type.bodySmall, { color: c.ink3 }]}>{waitingCount} bekleyen</Text> : undefined}>
        {upcoming.length === 0 ? (
          <List>
            <Row
              onPress={() => router.push('/cekler')}
              leading={<View style={[styles.disc, { backgroundColor: c.cobaltTint }]}><Icon name="checkbook" color={c.cobaltInk} /></View>}
              title="Çek ve senetler"
              sub={waitingCount > 0 ? 'Önümüzdeki 14 günde vadesi gelen yok.' : 'Kayıtlı çek veya senet yok.'}
              chevron
            />
          </List>
        ) : (
          <>
            <List>
              {upcoming.slice(0, 4).map((q) => (
                <ChequeRow key={q.id} cheque={q} l={lookups} />
              ))}
            </List>
            <MoreLink label="Bütün çek ve senetler" onPress={() => router.push('/cekler')} />
          </>
        )}
      </Section>

    </Screen>
  );
}

function Stat(props: { label: string; value: string; sub: string }) {
  const { c, type } = useTheme();
  return (
    <Plate tone="quiet" style={{ flex: 1, padding: space.s4 }}>
      <Text style={[type.bodySmall, { color: c.ink2, fontFamily: 'Barlow_600SemiBold' }]}>{props.label}</Text>
      <Text style={[type.titleMedium, { color: c.ink, fontVariant: ['tabular-nums'] }]} numberOfLines={1} adjustsFontSizeToFit>
        {props.value}
      </Text>
      <Text style={[type.bodySmall, { color: c.ink3 }]}>{props.sub}</Text>
    </Plate>
  );
}

const styles = StyleSheet.create({
  half: { flex: 1, alignItems: 'center', paddingHorizontal: space.s2, paddingVertical: space.s1, borderRadius: 10 },
  divider: { width: 1.5, opacity: 0.5, marginVertical: space.s2 },
  kasa: { flexDirection: 'row', alignItems: 'center', gap: space.s3, padding: space.s4 },
  todayStats: { flexDirection: 'row', gap: space.s3 },
  bandRow: { flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 48 },
  actions: { flexDirection: 'row', gap: space.s3 },
  disc: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
