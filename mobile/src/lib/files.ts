import * as DocumentPicker from 'expo-document-picker';
import { cacheDirectory, deleteAsync, documentDirectory, EncodingType, moveAsync, readAsStringAsync, readDirectoryAsync, writeAsStringAsync } from 'expo-file-system/legacy';
import { LOCAL_BACKUP_DIR, listLocalBackups, type LocalBackup } from './backup';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Writes text to a cache file and opens Android's share sheet (WhatsApp, Drive, e-posta…). */
export async function shareText(name: string, contents: string, mimeType: string, dialogTitle: string): Promise<boolean> {
  const uri = `${cacheDirectory}${name}`;
  await writeAsStringAsync(uri, contents);
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, { mimeType, dialogTitle });
  return true;
}

/** Same as shareText, for binary files such as .xlsx. */
export async function shareBase64(name: string, base64: string, mimeType: string, dialogTitle: string): Promise<boolean> {
  const uri = `${cacheDirectory}${name}`;
  await writeAsStringAsync(uri, base64, { encoding: EncodingType.Base64 });
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, { mimeType, dialogTitle, UTI: 'org.openxmlformats.spreadsheetml.sheet' });
  return true;
}

/** Lets him pick a file (e.g. a backup sent to himself on WhatsApp) and returns its text, or null if cancelled. */
export async function pickTextFile(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  return readAsStringAsync(r.assets[0].uri);
}

/** The safety backups the app wrote itself (before joining or recovering a shop), newest first. */
export async function localBackups(): Promise<(LocalBackup & { uri: string })[]> {
  if (!documentDirectory) return [];
  const dir = `${documentDirectory}${LOCAL_BACKUP_DIR}`;
  let names: string[];
  try {
    names = await readDirectoryAsync(dir);
  } catch {
    return []; // no folder yet
  }
  return listLocalBackups(names).map((b) => ({ ...b, uri: dir + b.name }));
}

/** Reads a text file the app wrote. */
export const readTextFile = (uri: string) => readAsStringAsync(uri);

/** Picks a spreadsheet (xlsx, xls, csv) and returns it as base64, or null if cancelled. */
export async function pickSpreadsheet(): Promise<{ name: string; base64: string } | null> {
  const r = await DocumentPicker.getDocumentAsync({
    type: [XLSX_MIME, 'application/vnd.ms-excel', 'text/csv', 'text/comma-separated-values', '*/*'],
    copyToCacheDirectory: true,
  });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return { name: a.name, base64: await readAsStringAsync(a.uri, { encoding: EncodingType.Base64 }) };
}

/** Moves a temp file to a readable name in the cache, so WhatsApp shows "Ekstre-Ahmet-Usta.pdf". */
async function rename(from: string, name: string): Promise<string> {
  const to = `${cacheDirectory}${name}`;
  await deleteAsync(to, { idempotent: true });
  await moveAsync({ from, to });
  return to;
}

/** A4 and A5 in points, the size expo-print expects. */
export const PAGE = { a4: { width: 595, height: 842 }, a5: { width: 420, height: 595 } } as const;

/** Renders HTML to a PDF and opens the share sheet. `name` has no extension. */
export async function sharePdf(html: string, name: string, size: keyof typeof PAGE | { width: number; height: number }, dialogTitle: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const { uri } = await Print.printToFileAsync({ html, ...(typeof size === 'string' ? PAGE[size] : size) });
  const file = await rename(uri, `${name}.pdf`);
  await Sharing.shareAsync(file, { mimeType: 'application/pdf', dialogTitle, UTI: 'com.adobe.pdf' });
  return true;
}

/** Shares an image file made by react-native-view-shot under a readable name. */
export async function shareImage(tmpUri: string, name: string, dialogTitle: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = await rename(tmpUri, `${name}.png`);
  await Sharing.shareAsync(file, { mimeType: 'image/png', dialogTitle, UTI: 'public.png' });
  return true;
}
