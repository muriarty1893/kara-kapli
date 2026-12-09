import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hashPin } from '../lib/pin';
import { forgetPinAndWipe } from '../lib/cloud';
import { getState, isCloudOn } from '../lib/store';
import { Brand } from './Brand';
import { confirmDialog, toast } from './feedback';
import { PinDots, PinPad, PlainKey } from './PinPad';
import { space, useTheme } from './theme';

export function LockScreen(props: { onUnlock: () => void }) {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(0);

  const digit = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    const s = getState().settings;
    if ((await hashPin(next, s.pinSalt ?? '')) === s.pinHash) {
      props.onUnlock();
    } else {
      setWrong((w) => w + 1);
      setTimeout(() => setPin(''), 380);
    }
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.cobalt, alignItems: 'center', paddingTop: insets.top + space.s6, paddingHorizontal: space.s5 }]} accessibilityViewIsModal>
      <Brand small />
      <Text style={[type.title, { color: c.onCobalt, marginTop: space.s6 }]} accessibilityRole="header">
        ŞİFRENİZİ GİRİN
      </Text>
      <PinDots length={pin.length} wrongKey={wrong} />
      <Text style={[type.bodyStrong, { color: '#ffd27a', minHeight: 26, textAlign: 'center' }]} accessibilityLiveRegion="assertive">
        {wrong > 0 ? 'Şifre yanlış, tekrar deneyin.' : ''}
      </Text>
      <PinPad
        onDigit={digit}
        onDelete={() => setPin(pin.slice(0, -1))}
        canDelete={pin.length > 0}
        extra={
          wrong >= 3 ? (
            <PlainKey
              label="Unuttum"
              onPress={async () => {
                const ok = await confirmDialog({
                  title: 'Şifrenizi mi unuttunuz?',
                  body: isCloudOn()
                    ? 'Şifre olmadan kayıtlar açılamaz. Bu telefon buluttan ayrılacak ve içindeki defter silinecek. Dükkânın defteri bulutta durur; aynı Google hesabıyla Ayarlar → Bulut yedek → Defterimi geri getir diyerek geri alabilirsiniz.'
                    : 'Şifre olmadan kayıtlar açılamaz. Uygulamayı sıfırlayıp yedek dosyanızdan geri yükleyebilirsiniz. Sıfırlayınca telefondaki kayıtlar silinir.',
                  confirm: 'Sıfırla',
                  danger: true,
                  typeToConfirm: 'SİL',
                });
                if (!ok) return;
                try {
                  // With cloud on this leaves the cloud first (wiping is refused while it is on).
                  await forgetPinAndWipe();
                } catch (err) {
                  toast(err instanceof Error ? err.message : 'Sıfırlanamadı.', undefined, 8000);
                  return;
                }
                props.onUnlock();
              }}
            />
          ) : undefined
        }
      />
    </View>
  );
}
