import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hashPin, newSalt } from '../../lib/pin';
import { updateSettings, useStore } from '../../lib/store';
import { Btn, TopBar } from '../../ui/components';
import { goBack } from '../../ui/EntryForm';
import { confirmDialog, toast } from '../../ui/feedback';
import { PinDots, PinPad, PlainKey } from '../../ui/PinPad';
import { Screen } from '../../ui/shell';
import { space, useTheme } from '../../ui/theme';

export default function PinSetup() {
  const s = useStore().settings;
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<'menu' | 'first' | 'confirm'>(s.pinHash ? 'menu' : 'first');
  const [first, setFirst] = useState('');
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState('');
  const [wrong, setWrong] = useState(0);

  const digit = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    if (step === 'first') {
      setFirst(next);
      setPin('');
      setStep('confirm');
      setMsg('');
    } else if (next !== first) {
      setPin('');
      setFirst('');
      setStep('first');
      setWrong((w) => w + 1);
      setMsg('İki şifre aynı değil. Baştan yazın.');
    } else {
      const salt = newSalt();
      await updateSettings({ pinSalt: salt, pinHash: await hashPin(next, salt) });
      toast('Şifre kilidi açıldı. Şifrenizi unutmayın.');
      goBack();
    }
  };

  if (step === 'menu') {
    return (
      <Screen header={<TopBar title="Şifre kilidi" back />}>
        <Text style={[type.body, { color: c.ink2 }]}>Uygulama açılırken ve bir dakikadan uzun arka planda kaldıktan sonra 4 haneli şifre sorulur.</Text>
        <Btn label="Şifreyi değiştir" onPress={() => setStep('first')} />
        <Btn
          label="Şifre kilidini kapat"
          variant="danger"
          onPress={async () => {
            const ok = await confirmDialog({ title: 'Şifre kilidi kapatılsın mı?', confirm: 'Kapat', danger: true });
            if (!ok) return;
            await updateSettings({ pinHash: null, pinSalt: null });
            toast('Şifre kilidi kapatıldı.');
            goBack();
          }}
        />
        <Text style={[type.bodySmall, { color: c.ink3 }]}>Şifre, telefonu başkasına verdiğinizde kayıtları gizler. Kayıtları şifrelemez; yedek dosyası şifresizdir.</Text>
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.cobalt, alignItems: 'center', paddingTop: insets.top + space.s7, paddingHorizontal: space.s5 }}>
      <Text style={[type.title, { color: c.onCobalt, fontSize: 30, lineHeight: 36 }]} accessibilityRole="header">
        {step === 'first' ? 'YENİ ŞİFRE' : 'TEKRAR YAZIN'}
      </Text>
      <Text style={[type.body, { color: c.onCobalt2, marginTop: space.s2, textAlign: 'center' }]}>
        {step === 'first' ? '4 rakam seçin. Unutmayacağınız bir şey olsun.' : 'Aynı 4 rakamı bir daha yazın'}
      </Text>
      <PinDots length={pin.length} wrongKey={wrong} />
      <Text style={[type.bodyStrong, { color: '#ffd27a', minHeight: 26, textAlign: 'center' }]} accessibilityLiveRegion="assertive">
        {msg}
      </Text>
      <PinPad onDigit={digit} onDelete={() => setPin(pin.slice(0, -1))} canDelete={pin.length > 0} extra={<PlainKey label="Vazgeç" onPress={goBack} />} />
    </View>
  );
}
