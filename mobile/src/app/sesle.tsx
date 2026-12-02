import * as IntentLauncher from 'expo-intent-launcher';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { ENTRY_META } from '../lib/ledger';
import { formatTL } from '../lib/money';
import { useLedger } from '../lib/store';
import type { EntryType } from '../lib/types';
import { parseSpoken } from '../lib/voice';
import { Btn, Chips, Field, Input, Plate, TopBar } from '../ui/components';
import { toast } from '../ui/feedback';
import { Screen } from '../ui/shell';
import { space, useTheme } from '../ui/theme';

const TYPES: EntryType[] = ['tahsilat', 'veresiye', 'gelir', 'odeme', 'alis', 'gider'];
const SHORT: Partial<Record<EntryType, string>> = {
  tahsilat: 'Tahsilat',
  veresiye: 'Veresiye',
  gelir: 'Peşin satış',
  odeme: 'Ödeme',
  alis: 'Vadeli alış',
  gider: 'Gider',
};

/**
 * Voice entry. Android's own speech screen (Google) listens and hands back the text, so the app
 * itself never needs the microphone permission. He checks what was understood, then the usual
 * form opens already filled in; nothing is saved from this screen.
 */
export default function VoiceScreen() {
  const L = useLedger();
  const { c, type } = useTheme();
  const [text, setText] = useState('');
  const [typePick, setTypePick] = useState<EntryType | null>(null);
  const [partyPick, setPartyPick] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const draft = useMemo(() => parseSpoken(text, L.activeParties), [text, L.activeParties]);
  const entryType = typePick ?? draft.type;
  const partyId = partyPick ?? draft.partyId;
  const party = partyId ? L.partyById.get(partyId) : undefined;

  const heard = (said: string) => {
    setText(said);
    setTypePick(null);
    setPartyPick(null);
  };

  const listen = async () => {
    setListening(true);
    try {
      const r = await IntentLauncher.startActivityAsync('android.speech.action.RECOGNIZE_SPEECH', {
        extra: {
          'android.speech.extra.LANGUAGE_MODEL': 'free_form',
          'android.speech.extra.LANGUAGE': 'tr-TR',
          'android.speech.extra.PROMPT': 'Örn. “Ahmet’ten 500 lira tahsilat”',
          'android.speech.extra.MAX_RESULTS': 1,
        },
      });
      if (r.resultCode !== IntentLauncher.ResultCode.Success) return;
      const list = (r.extra as Record<string, unknown> | undefined)?.['android.speech.extra.RESULTS'];
      const said = Array.isArray(list) ? list[0] : typeof list === 'string' ? list : null;
      if (typeof said === 'string' && said.trim()) heard(said.trim());
      else toast('Anlaşılamadı. Bir daha deneyin.');
    } catch {
      toast('Bu telefonda ses tanıma açılamadı. Klavyedeki mikrofon tuşuyla yazabilirsiniz.', undefined, 7000);
    } finally {
      setListening(false);
    }
  };

  const go = () => {
    if (!entryType) return;
    const q = new URLSearchParams();
    if (partyId && ENTRY_META[entryType].needsParty) q.set('kisi', partyId);
    if (draft.amount) q.set('tutar', String(draft.amount));
    const qs = q.toString();
    router.replace(`/ekle/${entryType}${qs ? `?${qs}` : ''}` as never);
  };

  const needsParty = entryType ? ENTRY_META[entryType].needsParty : false;

  return (
    <Screen
      header={<TopBar title="Sesle yaz" back />}
      // Always rendered: adding the footer later rebuilds the screen and closes the keyboard mid-word.
      footer={<Btn label="Formu aç ve kontrol et" icon="arrow-right" disabled={!text.trim() || !entryType} onPress={go} />}
    >
      <Plate tone="quiet" style={{ padding: space.s4, paddingHorizontal: space.s5, gap: space.s1 }}>
        <Text style={[type.body, { color: c.ink2 }]}>Mikrofona dokunun ve ne olduğunu söyleyin. Örneğin:</Text>
        {['“Ahmet’ten 500 lira tahsilat”', '“Mehmet’e 750 lira veresiye”', '“Akdeniz Toptan’a 2 bin lira ödedim”'].map((x) => (
          <Text key={x} style={[type.bodyStrong, { color: c.ink }]}>
            {x}
          </Text>
        ))}
      </Plate>

      <Btn label={listening ? 'Dinleniyor…' : 'Konuşmak için dokunun'} icon="microphone" big disabled={listening} onPress={() => void listen()} />

      <Field label="Anlaşılan" hint="Yanlışsa düzeltebilir ya da klavyeyle yazabilirsiniz.">
        <Input value={text} onChangeText={heard} multiline placeholder="Söyledikleriniz burada görünür" accessibilityLabel="Anlaşılan cümle" />
      </Field>

      {text.trim() !== '' && (
        <>
          <Field label="Ne oldu?" error={entryType ? null : 'Ne olduğunu seçin.'}>
            <Chips<EntryType> label="İşlem türü" value={entryType} onChange={setTypePick} scroll options={TYPES.map((t) => ({ value: t, label: SHORT[t]! }))} />
          </Field>

          {needsParty && (
            <Field label="Kim?" hint={party ? null : 'Anlaşılmadı; formda seçersiniz.'}>
              {party ? (
                <Text style={[type.titleMedium, { color: c.ink, paddingHorizontal: space.s1 }]}>{party.name}</Text>
              ) : draft.candidates.length > 1 ? (
                <Chips<string>
                  label="Hangisi?"
                  value={partyPick}
                  onChange={setPartyPick}
                  scroll
                  options={draft.candidates.map((id) => ({ value: id, label: L.partyById.get(id)?.name ?? '' }))}
                />
              ) : null}
            </Field>
          )}

          <Field label="Tutar" hint={draft.amount ? null : 'Anlaşılmadı; formda yazarsınız.'}>
            {draft.amount ? <Text style={[type.titleMedium, { color: c.ink, paddingHorizontal: space.s1 }]}>{formatTL(draft.amount, true)}</Text> : <View />}
          </Field>
        </>
      )}
    </Screen>
  );
}
