import { BackupError, readBackup } from '../lib/backup';
import { formatDate } from '../lib/dates';
import { pickTextFile } from '../lib/files';
import { getState, replaceData } from '../lib/store';
import { confirmDialog, toast } from './feedback';

/** Lets him pick a backup file, asks once, and replaces the phone's data. Returns true when restored. */
export async function restoreFromPicker(replacing: boolean): Promise<boolean> {
  let raw: string | null;
  try {
    raw = await pickTextFile();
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
