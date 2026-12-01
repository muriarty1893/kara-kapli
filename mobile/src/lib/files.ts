import * as DocumentPicker from 'expo-document-picker';
import { cacheDirectory, EncodingType, readAsStringAsync, writeAsStringAsync } from 'expo-file-system/legacy';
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
