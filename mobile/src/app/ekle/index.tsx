import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ENTRY_META } from '../../lib/ledger';
import type { EntryType } from '../../lib/types';
import { Disc, Section, TopBar, TypeDisc, type IconName } from '../../ui/components';
import { Screen } from '../../ui/shell';
import { radius, space, useTheme } from '../../ui/theme';

function Choice(props: { title: string; sub: string; leading: React.ReactNode; onPress: () => void }) {
  const { c, type } = useTheme();
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      android_ripple={{ color: c.cobaltTint }}
      style={[styles.choice, { backgroundColor: c.plate, shadowColor: c.shadow }]}
    >
      {props.leading}
      <View style={{ flex: 1 }}>
        <Text style={[type.titleMedium, { color: c.ink }]}>{props.title}</Text>
        <Text style={[type.bodySmall, { color: c.ink3, marginTop: 2 }]}>{props.sub}</Text>
      </View>
    </Pressable>
  );
}

export default function AddChooser() {
  // Replace, so after saving, Back returns to where he started rather than to this list.
  const entry = (t: EntryType) => (
    <Choice key={t} title={ENTRY_META[t].label} sub={ENTRY_META[t].hint} leading={<TypeDisc type={t} size={52} />} onPress={() => router.replace(`/ekle/${t}`)} />
  );
  const other = (title: string, sub: string, icon: IconName, to: string) => (
    <Choice title={title} sub={sub} leading={<Disc icon={icon} tone="cobalt" size={52} />} onPress={() => router.replace(to as never)} />
  );
  return (
    <Screen header={<TopBar title="Ne yazalım?" back />}>
      {other('Sesle yaz', 'Söyleyin, form kendiliğinden dolsun', 'microphone', '/sesle')}
      <Section title="Satış">
        <View style={{ gap: space.s3 }}>
          {other('Satış yap', 'Üründen seç, peşin ya da veresiye', 'cart-outline', '/satis')}
          {entry('tahsilat')}
          {other('Elle fiş yaz', 'Kâğıt fiş gibi parmakla ya da kalemle yazıp gönderin', 'draw', '/elle')}
          {other('Gönderilen fişler', 'Elle yazıp gönderdiğiniz fişleri açın, tekrar gönderin', 'archive-outline', '/fisler')}
        </View>
      </Section>
      <Section title="Gider">
        <Choice title="Gider yaz" sub={ENTRY_META.gider.hint} leading={<TypeDisc type="gider" size={52} />} onPress={() => router.replace('/ekle/gider')} />
      </Section>
      <Section title="Veresiye ve borç">
        <View style={{ gap: space.s3 }}>
          {entry('veresiye')}
          {entry('alis')}
          {entry('odeme')}
        </View>
      </Section>
      <Section title="Diğer">
        <View style={{ gap: space.s3 }}>
          {entry('devir')}
          {entry('acilisAlacak')}
          {entry('acilisBorc')}
          {other('Çek veya senet', 'Vadesi olan kâğıt: aldığınız ya da verdiğiniz', 'checkbook', '/cek/yeni')}
          {other('Yeni kişi', 'Müşteri ya da toptancı', 'account-plus-outline', '/kisiler/form')}
          {other('KDV hesapla', 'KDV dahil ya da hariç tutarı bulun', 'calculator-variant-outline', '/kdv')}
        </View>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s4,
    minHeight: 84,
    padding: space.s3,
    paddingLeft: space.s4,
    borderRadius: radius.plate,
    elevation: 1,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    overflow: 'hidden',
  },
});
