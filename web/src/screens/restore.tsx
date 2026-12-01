import { confirmDialog, toast } from '../components/ui';
import { BackupError, readBackup } from '../lib/backup';
import { formatDate } from '../lib/dates';
import { replaceData, settings } from '../lib/store';

/** Reads a backup file, asks once, and replaces the phone's data. Returns true when restored. */
export async function restoreFromFile(file: File, replacing: boolean): Promise<boolean> {
  let parsed;
  try {
    parsed = readBackup(JSON.parse(await file.text()));
  } catch (err) {
    toast(err instanceof BackupError ? err.message : 'Dosya okunamadı. Doğru yedek dosyasını seçtiğinizden emin olun.', undefined, 8000);
    return false;
  }
  const n = parsed.data.entries.length;
  const when = parsed.exportedAt ? formatDate(parsed.exportedAt.slice(0, 10)) : 'bilinmeyen bir tarihte';
  const ok = await confirmDialog({
    title: 'Yedek geri yüklensin mi?',
    body: (
      <>
        Bu yedek <b>{when}</b> alınmış, içinde <b>{n} hareket</b> var.
        {replacing && (
          <>
            {' '}
            Telefondaki şu anki kayıtların <b>yerine geçecek</b>.
          </>
        )}
      </>
    ),
    confirm: 'Geri yükle',
    danger: replacing,
  });
  if (!ok) return false;
  await replaceData(parsed.data, parsed.businessName || settings.value.businessName);
  toast('Yedek geri yüklendi.');
  return true;
}
