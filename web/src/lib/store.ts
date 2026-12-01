import { computed, signal } from '@preact/signals';
import * as db from './db';
import { todayISO } from './dates';
import { newId } from './ids';
import { isActive, kasaBalance, partyBalances, receivables } from './ledger';
import type { Category, CategoryKind, Cheque, ChequeStatus, Entry, LedgerData, Party, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  businessName: '',
  textSize: 'buyuk',
  pinHash: null,
  pinSalt: null,
  lastBackupAt: null,
  onboarded: false,
};

const DEFAULT_CATEGORIES: [string, CategoryKind][] = [
  ['Satış', 'gelir'],
  ['Hizmet / işçilik', 'gelir'],
  ['Diğer gelir', 'gelir'],
  ['Mal alımı', 'gider'],
  ['Kira', 'gider'],
  ['Elektrik, su, doğalgaz', 'gider'],
  ['Personel', 'gider'],
  ['Vergi, SGK', 'gider'],
  ['Yakıt, ulaşım', 'gider'],
  ['Çay, yemek', 'gider'],
  ['Bakım, onarım', 'gider'],
  ['Diğer gider', 'gider'],
];

export const ready = signal(false);
export const entries = signal<Entry[]>([]);
export const parties = signal<Party[]>([]);
export const cheques = signal<Cheque[]>([]);
export const categories = signal<Category[]>([]);
export const settings = signal<Settings>(DEFAULT_SETTINGS);
/** Bumped by the clock so "today" stays right if the app is left open past midnight. */
export const today = signal(todayISO());

export const activeEntries = computed(() => entries.value.filter(isActive));
export const activeParties = computed(() =>
  parties.value.filter(isActive).sort((a, b) => a.name.localeCompare(b.name, 'tr')),
);
/** Most-used first as seeded, user-added after, "Diğer …" always last. */
export const activeCategories = computed(() =>
  categories.value
    .filter(isActive)
    .sort(
      (x, y) =>
        Number(x.name.startsWith('Diğer')) - Number(y.name.startsWith('Diğer')) ||
        x.createdAt - y.createdAt ||
        x.name.localeCompare(y.name, 'tr'),
    ),
);
export const kasa = computed(() => kasaBalance(entries.value));
export const balances = computed(() => partyBalances(entries.value));
export const owed = computed(() => receivables(balances.value, new Set(activeParties.value.map((p) => p.id))));
export const partyById = computed(() => new Map(parties.value.map((p) => [p.id, p])));
export const categoryById = computed(() => new Map(categories.value.map((c) => [c.id, c])));
export const hasDemo = computed(
  () => entries.value.some((e) => e.demo) || parties.value.some((p) => p.demo) || cheques.value.some((c) => c.demo),
);

function stamp<T extends object>(r: T & { id?: string; createdAt?: number }): T & { id: string; createdAt: number; updatedAt: number } {
  const now = Date.now();
  return { ...r, id: r.id || newId(), createdAt: r.createdAt || now, updatedAt: now };
}

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const copy = list.slice();
  copy[i] = item;
  return copy;
}

export async function init() {
  const data = await db.loadAll();
  let cats = data.categories;
  if (cats.length === 0) {
    const t0 = Date.now();
    cats = DEFAULT_CATEGORIES.map(([name, kind], i) => stamp({ name, kind, deletedAt: null, createdAt: t0 + i }) as Category);
    await db.putMany('categories', cats);
  }
  entries.value = data.entries;
  parties.value = data.parties;
  cheques.value = data.cheques;
  categories.value = cats;
  settings.value = { ...DEFAULT_SETTINGS, ...(data.settings ?? {}) };
  ready.value = true;
  void db.requestPersistence();
  setInterval(() => {
    const t = todayISO();
    if (t !== today.value) today.value = t;
  }, 30_000);
}

export type EntryDraft = Omit<Entry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<Pick<Entry, 'id' | 'createdAt' | 'deletedAt'>>;

export async function saveEntry(draft: EntryDraft): Promise<Entry> {
  const e = stamp({ deletedAt: null, ...draft }) as Entry;
  entries.value = upsert(entries.value, e);
  await db.putRecord('entries', e);
  return e;
}

async function setEntryDeleted(id: string, deletedAt: number | null) {
  const e = entries.value.find((x) => x.id === id);
  if (!e) return;
  const next = { ...e, deletedAt, updatedAt: Date.now() };
  entries.value = upsert(entries.value, next);
  await db.putRecord('entries', next);
}

/** Cancels (İPTAL) a record. It stays in the history and can be restored. */
export const cancelEntry = (id: string) => setEntryDeleted(id, Date.now());
export const restoreEntry = (id: string) => setEntryDeleted(id, null);

export type PartyDraft = Omit<Party, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<Pick<Party, 'id' | 'createdAt'>>;

export async function saveParty(draft: PartyDraft): Promise<Party> {
  const p = stamp({ deletedAt: null, ...draft }) as Party;
  parties.value = upsert(parties.value, p);
  await db.putRecord('parties', p);
  return p;
}

export async function setPartyDeleted(id: string, deleted: boolean) {
  const p = parties.value.find((x) => x.id === id);
  if (!p) return;
  const next = { ...p, deletedAt: deleted ? Date.now() : null, updatedAt: Date.now() };
  parties.value = upsert(parties.value, next);
  await db.putRecord('parties', next);
}

export type ChequeDraft = Omit<Cheque, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<Pick<Cheque, 'id' | 'createdAt'>>;

export async function saveCheque(draft: ChequeDraft): Promise<Cheque> {
  const c = stamp({ deletedAt: null, ...draft }) as Cheque;
  cheques.value = upsert(cheques.value, c);
  await db.putRecord('cheques', c);
  return c;
}

export async function setChequeDeleted(id: string, deleted: boolean) {
  const c = cheques.value.find((x) => x.id === id);
  if (!c) return;
  const next = { ...c, deletedAt: deleted ? Date.now() : null, updatedAt: Date.now() };
  cheques.value = upsert(cheques.value, next);
  await db.putRecord('cheques', next);
}

/**
 * Changes a cheque's status. When it is paid and `book` is set, the money is written to the till
 * as a collection/payment against the person (or as plain income/expense when no person is linked).
 * Returning it to "bekliyor" cancels the entry that settling created.
 */
export async function setChequeStatus(id: string, status: ChequeStatus, book: boolean, on = today.value) {
  const c = cheques.value.find((x) => x.id === id);
  if (!c) return;
  const linked = entries.value.filter((e) => e.chequeId === id && isActive(e));
  for (const e of linked) await cancelEntry(e.id);
  const next: Cheque = { ...c, status, settledOn: status === 'bekliyor' ? null : on, updatedAt: Date.now() };
  cheques.value = upsert(cheques.value, next);
  await db.putRecord('cheques', next);
  if (status === 'odendi' && book) {
    const incoming = c.direction === 'alinan';
    const label = c.kind === 'cek' ? 'Çek' : 'Senet';
    await saveEntry({
      type: c.partyId ? (incoming ? 'tahsilat' : 'odeme') : incoming ? 'gelir' : 'gider',
      amount: c.amount,
      date: on,
      categoryId: null,
      partyId: c.partyId,
      method: 'havale',
      kdvRate: null,
      note: `${label}${c.number ? ' no ' + c.number : ''}${incoming ? ' tahsil edildi' : ' ödendi'}`,
      chequeId: id,
      demo: c.demo,
    });
  }
}

export async function saveCategory(name: string, kind: CategoryKind, id?: string): Promise<Category> {
  const existing = id ? categories.value.find((c) => c.id === id) : undefined;
  const c = stamp({ ...(existing ?? {}), name, kind, deletedAt: null }) as Category;
  categories.value = upsert(categories.value, c);
  await db.putRecord('categories', c);
  return c;
}

export async function removeCategory(id: string) {
  const c = categories.value.find((x) => x.id === id);
  if (!c) return;
  const next = { ...c, deletedAt: Date.now(), updatedAt: Date.now() };
  categories.value = upsert(categories.value, next);
  await db.putRecord('categories', next);
}

export async function updateSettings(patch: Partial<Settings>) {
  settings.value = { ...settings.value, ...patch };
  await db.saveSettings(settings.value);
}

export function snapshot(): LedgerData {
  return {
    entries: entries.value,
    parties: parties.value,
    cheques: cheques.value,
    categories: categories.value,
  };
}

/** Replaces everything on the phone with `data`. Keeps this phone's PIN and text size. */
export async function replaceData(data: LedgerData, businessName?: string) {
  const nextSettings: Settings = {
    ...settings.value,
    businessName: businessName ?? settings.value.businessName,
    onboarded: true,
  };
  await db.replaceAll(data, nextSettings);
  entries.value = data.entries;
  parties.value = data.parties;
  cheques.value = data.cheques;
  categories.value = data.categories;
  settings.value = nextSettings;
}

export async function addData(data: Partial<LedgerData>) {
  if (data.entries?.length) {
    await db.putMany('entries', data.entries);
    entries.value = [...entries.value, ...data.entries];
  }
  if (data.parties?.length) {
    await db.putMany('parties', data.parties);
    parties.value = [...parties.value, ...data.parties];
  }
  if (data.cheques?.length) {
    await db.putMany('cheques', data.cheques);
    cheques.value = [...cheques.value, ...data.cheques];
  }
}

/** Removes example data for good (it was never his). Real records are untouched. */
export async function removeDemo() {
  const de = entries.value.filter((e) => e.demo).map((e) => e.id);
  const dp = parties.value.filter((p) => p.demo).map((p) => p.id);
  const dc = cheques.value.filter((c) => c.demo).map((c) => c.id);
  await db.deleteMany('entries', de);
  await db.deleteMany('parties', dp);
  await db.deleteMany('cheques', dc);
  entries.value = entries.value.filter((e) => !e.demo);
  parties.value = parties.value.filter((p) => !p.demo);
  cheques.value = cheques.value.filter((c) => !c.demo);
}

export async function wipeEverything() {
  const t0 = Date.now();
  const cats = DEFAULT_CATEGORIES.map(([name, kind], i) => stamp({ name, kind, deletedAt: null, createdAt: t0 + i }) as Category);
  const fresh: Settings = { ...DEFAULT_SETTINGS, textSize: settings.value.textSize };
  await db.replaceAll({ entries: [], parties: [], cheques: [], categories: cats }, fresh);
  entries.value = [];
  parties.value = [];
  cheques.value = [];
  categories.value = cats;
  settings.value = fresh;
}
