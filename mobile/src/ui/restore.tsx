import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { BackupError, readBackup } from '../lib/backup';
import { formatDate } from '../lib/dates';
import { localBackups, pickTextFile, readTextFile } from '../lib/files';
import { getState, replaceData } from '../lib/store';
import { Icon } from './components';
import { confirmDialog, toast } from './feedback';
import { space, useTheme } from './theme';

const PICK_FILE = 'dosya';

/** Radio list inside the dialog; `onChange` reports the choice, since the dialog itself only says yes or no. */
function BackupChoice(props: { options: { key: string; title: string; sub?: string }[]; initial: string; onChange: (key: string) => void }) {
  const { c, type } = useTheme();
  const [sel, setSel] = useState(props.initial);
  return (
    <ScrollView style={{ maxHeight: 340 }}>
      {props.options.map((o) => (
        <Pressable
          key={o.key}
          onPress={() => {
            setSel(o.key);
            props.onChange(o.key);
          }}
          accessibilityRole="radio"
          accessibilityState={{ checked: sel === o.key }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 56, paddingVertical: space.s2 }}
        >
          <Icon name={sel === o.key ? 'radiobox-marked' : 'radiobox-blank'} size={24} color={sel === o.key ? c.cobalt : c.ink3} />
          <View style={{ flex: 1 }}>
            <Text style={[type.bodyStrong, { color: c.ink }]}>{o.title}</Text>
            {o.sub ? <Text style={[type.bodySmall, { color: c.ink3 }]}>{o.sub}</Text> : null}
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * The backup's text: one of the app's own safety backups on this phone (yedekler/, which the file picker
 * cannot see) or a file he picks. Null when he gives up.
 */
async function chooseBackupText(): Promise<string | null> {
  const local = await localBackups().catch(() => []);
  let choice = PICK_FILE;
  if (local.length > 0) {
    choice = local[0]!.uri;
    const ok = await confirmDialog({
      title: 'Hangi yedek?',
      body: (
        <BackupChoice
          initial={choice}
          onChange={(k) => (choice = k)}
          options={[
            ...local.map((b) => ({ key: b.uri, title: b.label, sub: b.sub })),
            { key: PICK_FILE, title: 'Başka bir dosya seç', sub: 'WhatsApp, Drive ya da indirilenlerden' },
          ]}
        />
      ),
      confirm: 'Devam',
    });
    if (!ok) return null;
  }
  return choice === PICK_FILE ? pickTextFile() : readTextFile(choice);
}

/** Lets him pick a backup (one kept on the phone, or a file), asks once, and replaces the phone's data. Returns true when restored. */
export async function restoreFromPicker(replacing: boolean): Promise<boolean> {
  let raw: string | null;
  try {
    raw = await chooseBackupText();
  } catch {
    toast('Dosya açılamadı.');
    return false;
  }
  if (raw === null) return false;
  let parsed;
  try {
    parsed = readBackup(JSON.parse(raw));
  } catch (err) {
    toast(err instanceof BackupError ? err.message : 'Dosya okunamadı. Doğru yedek dosyasını seçtiğinizden emin olun.', undefined, 8000);
    return false;
  }
  const when = parsed.exportedAt ? formatDate(parsed.exportedAt.slice(0, 10)) : 'bilinmeyen bir tarihte';
  const ok = await confirmDialog({
    title: 'Yedek geri yüklensin mi?',
    body:
      `Bu yedek ${when} alınmış. İçinde ${parsed.data.entries.length} işlem, ${parsed.data.parties.length} kişi ve ${parsed.data.products.length} ürün var.` +
      (replacing ? ' Telefondaki şu anki kayıtların yerine geçecek.' : ''),
    confirm: 'Geri yükle',
    danger: replacing,
  });
  if (!ok) return false;
  try {
    await replaceData(parsed.data, parsed.businessName || getState().settings.businessName, parsed.shop);
  } catch (err) {
    toast(err instanceof Error ? err.message : 'Yedek geri yüklenemedi.', undefined, 8000);
    return false;
  }
  toast('Yedek geri yüklendi.');
  return true;
}
