import { router, useLocalSearchParams } from 'expo-router';
import { Linking, Text, View } from 'react-native';
import { formatShort } from '../../lib/dates';
import { balanceSentence, ENTRY_META, entryTone, statement } from '../../lib/ledger';
import { amountToWordsTR, formatTL } from '../../lib/money';
import { setPartyDeleted, useLedger } from '../../lib/store';
import { Banner, Btn, Empty, IconBtn, List, MoreLink, Plate, Row, Section, TopBar } from '../../ui/components';
import { toast } from '../../ui/feedback';
import { ChequeRow } from '../../ui/rows';
import { Screen } from '../../ui/shell';
import { space, trUpper, useTheme } from '../../ui/theme';

/** "0555 123 45 67" → "905551234567" for WhatsApp links. */
export function waNumber(phone: string): string | null {
  let d = phone.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '90' + d.slice(1);
  else if (d.length === 10 && d.startsWith('5')) d = '90' + d;
  return d.length >= 11 ? d : null;
}

async function open(url: string, fallbackMsg: string) {
  try {
    await Linking.openURL(url);
  } catch {
    toast(fallbackMsg);
  }
}

export default function PartyDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const L = useLedger();
  const { c, type } = useTheme();
  const p = L.parties.find((x) => x.id === id);
  if (!p) {
    return (
      <Screen header={<TopBar title="Kişi bulunamadı" back />}>
        <Banner text="Bu kişi silinmiş olabilir." />
      </Screen>
    );
  }
  const b = L.balances.get(p.id) ?? 0;
  const s = balanceSentence(b);
  const rows = statement(L.entries, p.id).reverse();
  const theirCheques = L.cheques.filter((q) => q.partyId === p.id && q.deletedAt === null).sort((a, z) => a.dueDate.localeCompare(z.dueDate));
  const wa = waNumber(p.phone);
  const business = L.settings.businessName || 'dükkânımız';
  const reminder = `Merhaba ${p.name}, ${business} olarak hatırlatmak isteriz: hesabınızda ${formatTL(b)} bakiye bulunuyor. Uygun olduğunuzda ödemenizi rica ederiz. İyi günler dileriz.`;
  const lookups = { partyById: L.partyById, categoryById: L.categoryById, accountById: L.accountById, today: L.today };
  const toneColor = s.tone === 'alacak' ? c.green : s.tone === 'borc' ? c.red : c.ink3;

  return (
    <Screen
      header={
        <TopBar
          title={p.name}
          back
          right={<IconBtn icon="pencil-outline" label="Kişiyi düzenle" color={c.onCobalt} onPress={() => router.push(`/kisiler/form?id=${p.id}`)} />}
        />
      }
    >
      {p.deletedAt !== null && (
        <Banner
          text="Bu kişi silindi. Geçmiş kayıtları duruyor."
          action={
            <Btn
              label="Geri getir"
              variant="outline"
              compact
              onPress={async () => {
                await setPartyDeleted(p.id, false);
                toast(`${p.name} geri getirildi.`);
              }}
            />
          }
        />
      )}

      <Plate keyline={s.tone === 'kapali' ? undefined : toneColor} style={{ padding: space.s5, alignItems: 'center' }}>
        <Text style={[type.legend, { color: c.ink2 }]}>{trUpper(s.short)}</Text>
        <Text style={[type.headline, { color: toneColor, marginTop: space.s1, fontVariant: ['tabular-nums'] }]}>{b === 0 ? '0 ₺' : formatTL(Math.abs(b))}</Text>
        {b !== 0 && <Text style={[type.bodySmall, { color: c.ink2, marginTop: space.s2, textAlign: 'center' }]}>Yalnız {amountToWordsTR(Math.abs(b))}</Text>}
      </Plate>

      <View style={{ flexDirection: 'row', gap: space.s3 }}>
        {p.kind === 'musteri' ? (
          <>
            <Btn label="Satış yaptım" variant="outline" style={{ flex: 1 }} onPress={() => router.push(`/satis?kisi=${p.id}`)} />
            <Btn label="Tahsilat aldım" variant="green" style={{ flex: 1 }} onPress={() => router.push(`/ekle/tahsilat?kisi=${p.id}`)} />
          </>
        ) : (
          <>
            <Btn label="Vadeli aldım" variant="outline" style={{ flex: 1 }} onPress={() => router.push(`/ekle/alis?kisi=${p.id}`)} />
            <Btn label="Ödeme yaptım" variant="red" style={{ flex: 1 }} onPress={() => router.push(`/ekle/odeme?kisi=${p.id}`)} />
          </>
        )}
      </View>

      <Btn label="Hesap ekstresi gönder" icon="file-document-outline" variant="outline" onPress={() => router.push(`/belge?tur=ekstre&kisi=${p.id}`)} />

      {p.phone ? (
        <View style={{ gap: space.s2 }}>
          <View style={{ flexDirection: 'row', gap: space.s3 }}>
            <Btn label="Ara" icon="phone" variant="outline" style={{ flex: 1 }} onPress={() => open(`tel:${p.phone.replace(/\s/g, '')}`, 'Arama açılamadı.')} />
            {wa && (
              <Btn
                label={b > 0 ? 'Hatırlat' : 'WhatsApp'}
                icon="whatsapp"
                variant="outline"
                style={{ flex: 1 }}
                onPress={() => open(b > 0 ? `https://wa.me/${wa}?text=${encodeURIComponent(reminder)}` : `https://wa.me/${wa}`, 'WhatsApp açılamadı.')}
              />
            )}
          </View>
          {wa && b > 0 && <Text style={[type.bodySmall, { color: c.ink3 }]}>“Hatırlat” WhatsApp’ı hazır bir mesajla açar; göndermeden önce okuyabilirsiniz.</Text>}
        </View>
      ) : (
        <MoreLink label="Telefon numarası ekleyin" onPress={() => router.push(`/kisiler/form?id=${p.id}`)} />
      )}

      {p.address ? <Text style={[type.body, { color: c.ink2, paddingHorizontal: space.s1 }]}>{p.address}</Text> : null}

      {p.note ? <Text style={[type.body, { color: c.ink2, paddingHorizontal: space.s1 }]}>{p.note}</Text> : null}

      {theirCheques.length > 0 && (
        <Section title="Çek ve senetler">
          <List>
            {theirCheques.map((q) => (
              <ChequeRow key={q.id} cheque={q} l={lookups} />
            ))}
          </List>
        </Section>
      )}

      <Section title="Hesap dökümü" aside={rows.length > 0 ? <Text style={[type.bodySmall, { color: c.ink3 }]}>{rows.length} işlem</Text> : undefined}>
        {rows.length === 0 ? (
          <Empty title="Henüz işlem yok" body="Veresiye, tahsilat, alış ve ödemeler burada sırayla görünür; her satırda kalan borç yazar." />
        ) : (
          <List>
            {rows.map((r) => {
              const tone = entryTone(r.entry);
              return (
                <Row
                  key={r.entry.id}
                  onPress={() => router.push(`/kayit/${r.entry.id}`)}
                  title={ENTRY_META[r.entry.type].verb}
                  sub={`${formatShort(r.entry.date, L.today)}${r.entry.note ? ` · ${r.entry.note}` : ''}`}
                  trailing={
                    <>
                      <Text style={[type.amount, { color: tone === 'in' ? c.green : tone === 'out' ? c.red : c.ink, fontVariant: ['tabular-nums'] }]}>
                        {tone === 'in' ? '+' : tone === 'out' ? '−' : ''}
                        {formatTL(r.entry.amount)}
                      </Text>
                      <Text style={[type.bodySmall, { color: c.ink3, fontVariant: ['tabular-nums'] }]}>Kalan {formatTL(Math.abs(r.balance))}</Text>
                    </>
                  }
                />
              );
            })}
          </List>
        )}
      </Section>

      <MoreLink label="Bu kişiye çek veya senet ekle" onPress={() => router.push(`/cek/yeni?kisi=${p.id}`)} />
    </Screen>
  );
}
