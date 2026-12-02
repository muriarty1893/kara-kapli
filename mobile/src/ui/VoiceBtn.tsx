import * as IntentLauncher from 'expo-intent-launcher';
import { useState } from 'react';
import { Btn } from './components';
import { toast } from './feedback';

/**
 * Opens Android's own speech screen (Google) and returns what was said, or null.
 * The recognizer app holds the microphone, so this app needs no audio permission.
 */
export async function listen(prompt: string): Promise<string | null> {
  try {
    const r = await IntentLauncher.startActivityAsync('android.speech.action.RECOGNIZE_SPEECH', {
      extra: {
        'android.speech.extra.LANGUAGE_MODEL': 'free_form',
        'android.speech.extra.LANGUAGE': 'tr-TR',
        'android.speech.extra.PROMPT': prompt,
        'android.speech.extra.MAX_RESULTS': 1,
      },
    });
    if (r.resultCode !== IntentLauncher.ResultCode.Success) return null;
    const list = (r.extra as Record<string, unknown> | undefined)?.['android.speech.extra.RESULTS'];
    const said = Array.isArray(list) ? list[0] : typeof list === 'string' ? list : null;
    if (typeof said === 'string' && said.trim()) return said.trim();
    toast('Anlaşılamadı. Bir daha deneyin.');
    return null;
  } catch {
    toast('Bu telefonda ses tanıma açılamadı. Klavyedeki mikrofon tuşuyla yazabilirsiniz.', undefined, 7000);
    return null;
  }
}

/** Microphone button that sits next to a form's save button and hands the spoken text to the form. */
export function VoiceBtn(props: { prompt: string; onText: (text: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Btn
      label="Sesle"
      icon="microphone"
      variant="outline"
      accessibilityLabel="Sesle doldur"
      disabled={busy}
      onPress={async () => {
        setBusy(true);
        const said = await listen(props.prompt);
        setBusy(false);
        if (said) props.onText(said);
      }}
    />
  );
}
