import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Category, Cheque, Entry, LedgerData, Party, Settings } from './types';

interface KaraKapliDB extends DBSchema {
  entries: { key: string; value: Entry };
  parties: { key: string; value: Party };
  cheques: { key: string; value: Cheque };
  categories: { key: string; value: Category };
  meta: { key: string; value: unknown };
}

export type RecordStore = 'entries' | 'parties' | 'cheques' | 'categories';

let dbp: Promise<IDBPDatabase<KaraKapliDB>> | null = null;

function db() {
  dbp ??= openDB<KaraKapliDB>('kara-kapli', 1, {
    upgrade(d) {
      d.createObjectStore('entries', { keyPath: 'id' });
      d.createObjectStore('parties', { keyPath: 'id' });
      d.createObjectStore('cheques', { keyPath: 'id' });
      d.createObjectStore('categories', { keyPath: 'id' });
      d.createObjectStore('meta');
    },
  });
  return dbp;
}

export async function loadAll(): Promise<LedgerData & { settings: Settings | null }> {
  const d = await db();
  const [entries, parties, cheques, categories, settings] = await Promise.all([
    d.getAll('entries'),
    d.getAll('parties'),
    d.getAll('cheques'),
    d.getAll('categories'),
    d.get('meta', 'settings') as Promise<Settings | undefined>,
  ]);
  return { entries, parties, cheques, categories, settings: settings ?? null };
}

export async function putRecord<S extends RecordStore>(store: S, value: KaraKapliDB[S]['value']) {
  const d = await db();
  await d.put(store, value);
}

export async function putMany<S extends RecordStore>(store: S, values: KaraKapliDB[S]['value'][]) {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  await Promise.all([...values.map((v) => tx.store.put(v)), tx.done]);
}

export async function deleteMany(store: RecordStore, ids: string[]) {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
}

export async function saveSettings(s: Settings) {
  const d = await db();
  await d.put('meta', s, 'settings');
}

/** Replaces every record in one transaction, so a failed restore leaves the old data intact. */
export async function replaceAll(data: LedgerData, settings: Settings) {
  const d = await db();
  const tx = d.transaction(['entries', 'parties', 'cheques', 'categories', 'meta'], 'readwrite');
  const ops: Promise<unknown>[] = [];
  for (const s of ['entries', 'parties', 'cheques', 'categories'] as const) {
    ops.push(tx.objectStore(s).clear());
  }
  for (const e of data.entries) ops.push(tx.objectStore('entries').put(e));
  for (const p of data.parties) ops.push(tx.objectStore('parties').put(p));
  for (const c of data.cheques) ops.push(tx.objectStore('cheques').put(c));
  for (const c of data.categories) ops.push(tx.objectStore('categories').put(c));
  ops.push(tx.objectStore('meta').put(settings, 'settings'));
  await Promise.all([...ops, tx.done]);
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
