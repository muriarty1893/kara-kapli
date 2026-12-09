import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CloudError, CloudUserError, useCloudStatus } from '../lib/cloud';
import { isCloudStale } from '../lib/cloudStatus';
import { Banner, Btn } from './components';
import { space, useTheme } from './theme';

/** Join code as a QR for the other phone to scan. Render only while open. */
export function CloudQr(props: { code: string; onClose: () => void }) {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.ground }}
        contentContainerStyle={{ padding: space.s5, paddingTop: insets.top + space.s5, paddingBottom: insets.bottom + space.s5, gap: space.s5, alignItems: 'center' }}
      >
        <Text style={[type.title, { color: c.ink }]} accessibilityRole="header">
          Telefon ekle
        </Text>
        <View style={{ backgroundColor: '#fff', padding: space.s4, borderRadius: 14 }} accessibilityLabel="Katılma kodu, QR">
          <QRCode value={`kk-join:${props.code}`} size={240} backgroundColor="#fff" color="#000" />
        </View>
        <Text style={[type.body, { color: c.ink2 }]}>
          Öbür telefonda Ayarlar → Bulut yedek → Dükkâna katıl’a basıp bu kodu okutun. Kod 10 dakika geçerli.
        </Text>
        <Btn label="Kapat" big onPress={props.onClose} style={{ alignSelf: 'stretch' }} />
      </ScrollView>
    </Modal>
  );
}

/** Turkish text for a failed cloud action. */
export function cloudErrorText(e: unknown): string {
  if (e instanceof CloudUserError) return e.message;
  const code = e instanceof CloudError ? e.code : '';
  if (code === 'invite_invalid') return 'Kod geçersiz ya da süresi dolmuş';
  if (code === 'rate_limited') return 'Çok fazla deneme. Biraz sonra tekrar deneyin';
  if (code === 'offline') return 'İnternet yok';
  return 'Bir sorun oldu, tekrar deneyin';
}

/** Home warning: cloud is on but nothing has reached it for over a day. */
export function CloudStaleBanner() {
  const status = useCloudStatus();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!isCloudStale(status, now)) return null;
  return (
    <Banner
      icon="cloud-alert-outline"
      text="Bulut 1 günden uzun süredir güncellenmedi"
      action={<Btn label="Bak" variant="outline" compact onPress={() => router.push('/ayarlar/bulut')} />}
    />
  );
}
