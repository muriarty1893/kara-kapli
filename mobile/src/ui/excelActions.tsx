import { todayISO } from '../lib/dates';
import { buildWorkbook, ImportError, planImport, readWorkbook, templateWorkbook, workbookToBase64, type ExportInput } from '../lib/excel';
import { pickSpreadsheet, shareBase64, XLSX_MIME } from '../lib/files';
import { newId } from '../lib/ids';
import { stockLevels } from '../lib/stock';
import { getState, upsertMany } from '../lib/store';
import { confirmDialog, toast } from './feedback';

async function share(name: string, input: ExportInput | null) {
  try {
    const b64 = workbookToBase64(input ? buildWorkbook(input) : templateWorkbook());
    if (!(await shareBase64(name, b64, XLSX_MIME, 'Excel dosyasını gönder'))) toast('Bu telefonda paylaşma açılamadı.');
  } catch {
    toast('Excel dosyası hazırlanamadı.');
  }
}

/** Everything in one workbook: products, people with balances, every transaction. */
export function exportAllToExcel(lookups: Pick<ExportInput, 'partyById' | 'categoryById' | 'balances' | 'accountById'>) {
  const s = getState();
  return share(`kara-kapli-${todayISO()}.xlsx`, {
    ...lookups,
    products: s.products.filter((p) => p.deletedAt === null),
    parties: s.parties.filter((p) => p.deletedAt === null),
    entries: s.entries,
  });
}

export function exportProductsToExcel() {
  const s = getState();
  return share(`urunler-${todayISO()}.xlsx`, {
    products: s.products.filter((p) => p.deletedAt === null),
    stock: stockLevels(s.stockCounts, s.entries),
    partyById: new Map(),
    categoryById: new Map(),
  });
}

export function exportEntriesToExcel(name: string, input: ExportInput) {
  return share(name, input);
}

export const shareTemplate = () => share('kara-kapli-sablon.xlsx', null);

/**
 * Picks an Excel file, shows what it will add or change, and applies it after one confirmation.
 * Products are matched by code or name (new price wins); people already in the book are left alone.
 */
export async function importFromExcel(): Promise<boolean> {
  let picked;
  try {
    picked = await pickSpreadsheet();
  } catch {
    toast('Dosya açılamadı.');
    return false;
  }
  if (!picked) return false;
  const s = getState();
  let plan;
  try {
    plan = planImport(readWorkbook(picked.base64), { products: s.products, parties: s.parties, today: s.today, now: Date.now(), makeId: newId });
  } catch (err) {
    toast(err instanceof ImportError ? err.message : 'Dosya okunamadı.', undefined, 9000);
    return false;
  }
  const otherChanges = plan.changedProducts.length - plan.priceChanges;
  const lines = [
    plan.newProducts.length > 0 && `${plan.newProducts.length} yeni ürün eklenecek.`,
    plan.priceChanges > 0 && `${plan.priceChanges} ürünün fiyatı değişecek.`,
    plan.counts.length > 0 && `${plan.counts.length} ürünün stoğu dosyadaki sayıya ayarlanacak.`,
    otherChanges > 0 && `${otherChanges} ürünün grubu ya da birimi güncellenecek.`,
    plan.newParties.length > 0 && `${plan.newParties.length} yeni kişi eklenecek${plan.openings.length > 0 ? `, ${plan.openings.length} kişinin eski bakiyesi yazılacak` : ''}.`,
    plan.knownParties > 0 && `${plan.knownParties} kişi zaten defterde; onlara dokunulmayacak.`,
    plan.skippedRows > 0 && `${plan.skippedRows} satır okunamadı ve atlanacak.`,
  ].filter(Boolean) as string[];
  const nothing = plan.newProducts.length + plan.changedProducts.length + plan.newParties.length + plan.counts.length === 0;
  if (nothing) {
    toast(plan.knownParties > 0 ? 'Dosyadaki her şey zaten defterde. Değişen bir şey yok.' : 'Dosyada eklenecek bir şey bulunamadı.', undefined, 7000);
    return false;
  }
  const ok = await confirmDialog({
    title: 'Excel’den yüklensin mi?',
    body: lines.join('\n'),
    confirm: 'Yükle',
  });
  if (!ok) return false;
  await upsertMany({ products: [...plan.newProducts, ...plan.changedProducts], parties: plan.newParties, entries: plan.openings, stockCounts: plan.counts });
  toast('Excel dosyası yüklendi.');
  return true;
}
