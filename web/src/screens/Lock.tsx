import { useState } from 'preact/hooks';
import { confirmDialog } from '../components/ui';
import { hashPin } from '../lib/pin';
import { settings, wipeEverything } from '../lib/store';
import { PinDots, PinPad } from './Settings';
import { Brand } from './Welcome';

export function LockScreen(props: { onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(0);

  const digit = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length < 4) return;
    const s = settings.value;
    if ((await hashPin(next, s.pinSalt ?? '')) === s.pinHash) {
      props.onUnlock();
    } else {
      setWrong((w) => w + 1);
      setTimeout(() => setPin(''), 380);
    }
  };

  return (
    <main class="screen-cobalt on-cobalt">
      <Brand small />
      <h1 class="band__name" style={{ flex: 'none', marginTop: 'var(--s6)', textAlign: 'center' }}>
        Şifrenizi girin
      </h1>
      <PinDots length={pin.length} wrong={wrong > 0 && pin.length === 4} key={wrong} />
      <p class="pin-msg" role="alert">
        {wrong > 0 ? 'Şifre yanlış, tekrar deneyin.' : ''}
      </p>
      <PinPad
        length={pin.length}
        onDigit={digit}
        onDelete={() => setPin(pin.slice(0, -1))}
        extra={
          wrong >= 3 ? (
            <button
              type="button"
              class="key key--plain"
              style={{ fontSize: '0.889rem', lineHeight: 1.15 }}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: 'Şifrenizi mi unuttunuz?',
                  body: 'Şifre olmadan kayıtlar açılamaz. Uygulamayı sıfırlayıp yedek dosyanızdan geri yükleyebilirsiniz. Sıfırlayınca telefondaki kayıtlar silinir.',
                  confirm: 'Sıfırla',
                  danger: true,
                  typeToConfirm: 'SİL',
                });
                if (!ok) return;
                await wipeEverything();
                props.onUnlock();
              }}
            >
              Unuttum
            </button>
          ) : undefined
        }
      />
    </main>
  );
}
