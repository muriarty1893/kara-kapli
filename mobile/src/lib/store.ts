import { useSyncExternalStore } from 'react';
import * as db from './db';
import { bookedEntryId } from './handwrittenBook';
import { todayISO } from './dates';
import { newId } from './ids';
import { loadStable, nextStamp, SHARED_SETTINGS_KEYS } from './sync';
import { accountBalances, isActive, kasaBalance, partyBalances, receivables } from './ledger';
import { demoTombstones, dropRemovedDemo, fillDemoCosts } from './demo';
import { EMPTY_SHOP, seedShopName } from './documents';
import type { CostChange } from './purchase';
import { stockLevels } from './stock';
import type { Account, Category, CategoryKind, Cheque, ChequeStatus, Entry, HandwrittenReceipt, ISODate, Kurus, LedgerData, Party, Product, Settings, ShopInfo, StockCount } from './types';

const CLOUD_GUARD = 'Önce buluttan ayrılın';

export const DEFAULT_SETTINGS: Settings = {
  businessName: '',
  textSize: 'buyuk',
  theme: 'sistem',
  pinHash: null,
  pinSalt: null,
  lastBackupAt: null,
  onboarded: false,
  // A new install never gets the one-off shop name (seedShopName); only settings saved before it existed lack this.
  shopNameSeeded: true,
  shop: EMPTY_SHOP,
  productGroups: [],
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

export interface State extends LedgerData {
  ready: boolean;
  settings: Settings;
  /** Re-read periodically so "today" stays right if the app is left open past midnight. */
  today: string;
}

let state: State = {
  ready: false,
  entries: [],
  parties: [],
  cheques: [],
  categories: [],
  products: [],
  accounts: [],
  stockCounts: [],
  handwritten: [],
  settings: DEFAULT_SETTINGS,
  today: todayISO(),
};
const listeners = new Set<() => void>();
/** Bumped by every change to the state, so reload() can tell that a save happened while it was reading. */
let generation = 0;
let pendingWrites = 0;
const idleWaiters: (() => void)[] = [];

async function tracked<T>(fn: () => Promise<T>): Promise<T> {
  pendingWrites++;
  try {
    return await fn();
  } finally {
    pendingWrites--;
    if (pendingWrites === 0) idleWaiters.splice(0).forEach((resolve) => resolve());
  }
}

function waitForWrites(): Promise<void> {
  if (pendingWrites === 0) return Promise.resolve();
  return new Promise((resolve) => idleWaiters.push(resolve));
}

function wrapped<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return (...args) => tracked(() => fn(...args));
}

function set(patch: Partial<State>) {
  generation++;
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getState = () => state;

/** The whole state; stable until something changes, so it is safe for useSyncExternalStore. */
export function useStore(): State {
  return useSyncExternalStore(subscribe, getState, getState);
}

/**
 * One slice of the state. The component re-renders only when the selected value changes,
 * so return a primitive or a reference that is already stable (such as `s.settings`).
 */
export function useStoreSelect<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => pick(state),
    () => pick(state),
  );
}

/** Remembers the last result for the last inputs (compared by identity). */
function memoLast<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let lastArgs: A | null = null;
  let last: R;
  return (...args: A) => {
    if (lastArgs && lastArgs.length === args.length && lastArgs.every((a, i) => a === args[i])) return last;
    lastArgs = args;
    last = fn(...args);
    return last;
  };
}

// Shared by every screen: a value is worked out once per change of the records it reads,
// not again for each screen that mounts.
const deriveActiveParties = memoLast((parties: Party[]) => parties.filter(isActive).sort((a, b) => a.name.localeCompare(b.name, 'tr')));
const deriveActiveCategories = memoLast((categories: Category[]) =>
  categories
    .filter(isActive)
    .sort(
      (x, y) =>
        Number(x.name.startsWith('Diğer')) - Number(y.name.startsWith('Diğer')) || x.createdAt - y.createdAt || x.name.localeCompare(y.name, 'tr'),
    ),
);
const deriveActiveProducts = memoLast((products: Product[]) => products.filter(isActive).sort((a, b) => a.name.localeCompare(b.name, 'tr')));
const deriveProductGroups = memoLast((active: Product[], extra: string[]) =>
  [...new Set([...active.map((p) => p.group.trim()), ...extra.map((g) => g.trim())].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr')),
);
const deriveActiveAccounts = memoLast((accounts: Account[]) => accounts.filter(isActive).sort((a, b) => a.createdAt - b.createdAt));
const deriveAccountById = memoLast((accounts: Account[]) => new Map(accounts.map((a) => [a.id, a])));
const deriveKasa = memoLast((entries: Entry[]) => kasaBalance(entries));
const deriveAccountMoney = memoLast((entries: Entry[]) => accountBalances(entries));
const deriveBalances = memoLast((entries: Entry[]) => partyBalances(entries));
const deriveOwed = memoLast((balances: ReturnType<typeof partyBalances>, active: Party[]) => receivables(balances, new Set(active.map((p) => p.id))));
const derivePartyById = memoLast((parties: Party[]) => new Map(parties.map((p) => [p.id, p])));
const deriveCategoryById = memoLast((categories: Category[]) => new Map(categories.map((c) => [c.id, c])));
const deriveHasDemo = memoLast(
  (entries: Entry[], parties: Party[], cheques: Cheque[], products: Product[]) =>
    entries.some((e) => e.demo) || parties.some((p) => p.demo) || cheques.some((c) => c.demo) || products.some((p) => p.demo),
);
const deriveStock = memoLast((counts: StockCount[], entries: Entry[]) => stockLevels(counts, entries));

function derive(s: State) {
  const activeParties = deriveActiveParties(s.parties);
  const activeProducts = deriveActiveProducts(s.products);
  const balances = deriveBalances(s.entries);
  return {
    ...s,
    activeParties,
    activeCategories: deriveActiveCategories(s.categories),
    activeProducts,
    productGroups: deriveProductGroups(activeProducts, s.settings.productGroups ?? []),
    activeAccounts: deriveActiveAccounts(s.accounts),
    accountById: deriveAccountById(s.accounts),
    accountMoney: deriveAccountMoney(s.entries),
    kasa: deriveKasa(s.entries),
    balances,
    owed: deriveOwed(balances, activeParties),
    partyById: derivePartyById(s.parties),
    categoryById: deriveCategoryById(s.categories),
    hasDemo: deriveHasDemo(s.entries, s.parties, s.cheques, s.products),
    /** Stock of tracked products (those with a count). Untracked products are absent. */
    stockLevels: deriveStock(s.stockCounts, s.entries),
  };
}
const deriveState = memoLast(derive);

/** Values every screen derives from the records, worked out once per change and shared. */
export function useLedger() {
  return deriveState(useStore());
}

/**
 * id, createdAt and updatedAt for a save. `list` is the record's store: an existing record's new updatedAt is
 * always past its old one (nextStamp), even when that came from a phone whose clock is ahead.
 */
function stamp<T extends object>(
  r: T & { id?: string; createdAt?: number; updatedAt?: number },
  list: readonly { id: string; updatedAt: number }[] = [],
): T & { id: string; createdAt: number; updatedAt: number } {
  const now = Date.now();
  const prev = r.id ? list.find((x) => x.id === r.id)?.updatedAt : undefined;
  const known = Math.max(prev ?? -Infinity, r.updatedAt ?? -Infinity);
  return { ...r, id: r.id || newId(), createdAt: r.createdAt || now, updatedAt: nextStamp(Number.isFinite(known) ? known : null, now) };
}

/** updatedAt for an edit of `r`: `now`, but past its current stamp. */
const bump = (r: { updatedAt: number }, now = Date.now()) => nextStamp(r.updatedAt, now);

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const copy = list.slice();
  copy[i] = item;
  return copy;
}

function defaultCategories(): Category[] {
  const t0 = Date.now();
  return DEFAULT_CATEGORIES.map(([name, kind], i) => stamp({ name, kind, deletedAt: null, createdAt: t0 + i }) as Category);
}

function loadedPatch(data: Awaited<ReturnType<typeof db.loadAll>>, categories: Category[]): Partial<State> {
  return {
    entries: dropRemovedDemo(data.entries),
    parties: dropRemovedDemo(data.parties),
    cheques: dropRemovedDemo(data.cheques),
    categories,
    products: dropRemovedDemo(data.products),
    accounts: data.accounts,
    stockCounts: dropRemovedDemo(data.stockCounts),
    handwritten: data.handwritten,
    settings: { ...DEFAULT_SETTINGS, ...(data.settings ?? {}), shop: { ...EMPTY_SHOP, ...(data.settings?.shop ?? {}) } },
  };
}

let initing: Promise<void> | null = null;

/** init() once: the root layout and a headless wake-up task may both start the app's data. */
export function initOnce(): Promise<void> {
  initing ??= init().catch((e: unknown) => {
    initing = null;
    throw e;
  });
  return initing;
}

async function initImpl() {
  const data = await db.loadAll();
  let cats = data.categories;
  // A phone interrupted while joining a shop must not seed categories: they would be pushed as duplicates.
  if (cats.length === 0 && (await db.getMeta('cloud')) === null) {
    cats = defaultCategories();
    await db.putMany('categories', cats);
  }
  // One-off upgrade: example data from before 1.5 gets its costs.
  const filled = fillDemoCosts(data);
  if (filled.products.length) {
    await db.putMany('products', filled.products);
    data.products = filled.products.reduce(upsert, data.products);
  }
  if (filled.entries.length) {
    await db.putMany('entries', filled.entries);
    data.entries = filled.entries.reduce(upsert, data.entries);
  }
  // One-off upgrade: phones already in use keep the shop name their documents showed.
  const seeded = seedShopName(data.settings);
  if (seeded) {
    const old = (data.settings ?? {}) as Record<string, unknown>;
    const diff = Object.fromEntries(Object.entries(seeded).filter(([k, v]) => old[k] !== v)) as Partial<Settings>;
    data.settings = await db.patchSettings(diff, false, seeded);
  }
  set({ ...loadedPatch(data, cats), ready: true, today: todayISO() });
  setInterval(() => {
    const t = todayISO();
    if (t !== state.today) set({ today: t });
  }, 30_000);
}

/** Re-reads the database into the state (after a sync pulled records in). Settings come back whole, so per-phone keys stay. */
export async function reload() {
  // A save made while the database was being read would be missing from the snapshot (and vanish from the
  // screen), so the read is repeated. If every try raced a save, the state already has those saves; keep it.
  const data = await loadStable(async () => {
    await waitForWrites();
    return db.loadAll();
  }, () => generation);
  if (data) set(loadedPatch(data, data.categories));
}

/** Whether cloud sync is on. The database's tracking flag is the one source of truth. */
export const isCloudOn = () => db.isTracking();

export type EntryDraft = Omit<Entry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<Pick<Entry, 'id' | 'createdAt' | 'deletedAt'>>;

async function saveEntryImpl(draft: EntryDraft): Promise<Entry> {
  const e = stamp({ deletedAt: null, ...draft }, state.entries) as Entry;
  set({ entries: upsert(state.entries, e) });
  await db.putRecord('entries', e);
  return e;
}

async function setEntryDeletedImpl(id: string, deletedAt: number | null) {
  const e = state.entries.find((x) => x.id === id);
  if (!e) return;
  const next = { ...e, deletedAt, updatedAt: bump(e) };
  set({ entries: upsert(state.entries, next) });
  await db.putRecord('entries', next);
}

/** Cancels (İPTAL) a record. It stays in the history and can be restored. */
export const cancelEntry = (id: string) => setEntryDeleted(id, Date.now());
export const restoreEntry = (id: string) => setEntryDeleted(id, null);

export type PartyDraft = Omit<Party, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<Pick<Party, 'id' | 'createdAt'>>;

async function savePartyImpl(draft: PartyDraft): Promise<Party> {
  const p = stamp({ deletedAt: null, ...draft }, state.parties) as Party;
  set({ parties: upsert(state.parties, p) });
  await db.putRecord('parties', p);
  return p;
}

/**
 * Writes a person's balance from before the app (açılış bakiyesi) as one entry.
 * Positive: they owe you. Negative: you owe them.
 */
async function saveOpeningBalanceImpl(partyId: string, balance: Kurus, demo?: boolean) {
  if (balance === 0) return;
  await saveEntry({
    type: balance > 0 ? 'acilisAlacak' : 'acilisBorc',
    amount: Math.abs(balance),
    date: state.today,
    categoryId: null,
    partyId,
    method: null,
    kdvRate: null,
    note: 'Açılış bakiyesi',
    chequeId: null,
    demo,
  });
}

async function setPartyDeletedImpl(id: string, deleted: boolean) {
  const p = state.parties.find((x) => x.id === id);
  if (!p) return;
  const next = { ...p, deletedAt: deleted ? Date.now() : null, updatedAt: bump(p) };
  set({ parties: upsert(state.parties, next) });
  await db.putRecord('parties', next);
}

export type ProductDraft = Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'priceUpdatedAt'> &
  Partial<Pick<Product, 'id' | 'createdAt' | 'priceUpdatedAt'>>;

async function saveProductImpl(draft: ProductDraft): Promise<Product> {
  const old = draft.id ? state.products.find((p) => p.id === draft.id) : undefined;
  const priceUpdatedAt = !old || old.price !== draft.price ? Date.now() : old.priceUpdatedAt;
  const p = stamp({ deletedAt: null, ...draft, priceUpdatedAt }, state.products) as Product;
  set({ products: upsert(state.products, p) });
  await db.putRecord('products', p);
  return p;
}

async function setProductDeletedImpl(id: string, deleted: boolean) {
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  const next = { ...p, deletedAt: deleted ? Date.now() : null, updatedAt: bump(p) };
  set({ products: upsert(state.products, next) });
  await db.putRecord('products', next);
}

/* ── Stock counts ───────────────────────────────────────── */

/** Records "this many on the shelf" for a product; its stock is worked out from here on. */
async function saveStockCountImpl(productId: string, qty: number, date: ISODate = state.today, note = ''): Promise<StockCount> {
  const c = stamp({ productId, qty: Math.max(0, Math.round(qty * 1000) / 1000), date, note, deletedAt: null }) as StockCount;
  set({ stockCounts: upsert(state.stockCounts, c) });
  await db.putRecord('stockCounts', c);
  return c;
}

/** Cancels a count (the previous one applies again) or restores it. */
async function setStockCountDeletedImpl(id: string, deleted: boolean) {
  const c = state.stockCounts.find((x) => x.id === id);
  if (!c) return;
  const next = { ...c, deletedAt: deleted ? Date.now() : null, updatedAt: bump(c) };
  set({ stockCounts: upsert(state.stockCounts, next) });
  await db.putRecord('stockCounts', next);
}

/* ── Handwritten receipts ───────────────────────────────── */

/**
 * Files a handwritten receipt as sent (or updates it, sent again after more writing). What an
 * earlier reading put in the ledger stays linked, so reading it again replaces rather than adds.
 */
async function saveHandwrittenImpl(r: Omit<HandwrittenReceipt, 'createdAt' | 'updatedAt' | 'deletedAt'> & { createdAt?: number }): Promise<HandwrittenReceipt> {
  const prev = r.id ? state.handwritten.find((x) => x.id === r.id) : undefined;
  const h = stamp({ ...prev, ...r, deletedAt: null }, state.handwritten) as HandwrittenReceipt;
  set({ handwritten: upsert(state.handwritten, h) });
  await db.putRecord('handwritten', h);
  return h;
}

/** Takes a receipt out of the archive, or puts it back (undo). */
async function setHandwrittenDeletedImpl(id: string, deleted: boolean) {
  const h = state.handwritten.find((x) => x.id === id);
  if (!h) return;
  const next = { ...h, deletedAt: deleted ? Date.now() : null, updatedAt: bump(h) };
  set({ handwritten: upsert(state.handwritten, next) });
  await db.putRecord('handwritten', next);
}

/**
 * Puts what was read from a handwritten receipt into the ledger, without asking. A record from an
 * earlier reading of the same receipt is updated in place; one the new reading no longer has is
 * cancelled (İPTAL), so the change stays visible. `inkRead` is the ink the reading was made from.
 */
async function bookHandwrittenImpl(id: string, inkRead: string, plan: { role: string; entry: Omit<Entry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> }[], marks: string[]): Promise<Entry[]> {
  const h = state.handwritten.find((x) => x.id === id);
  if (!h) return [];
  const before = h.booked ?? {};
  const booked: Record<string, string> = {};
  const saved: Entry[] = [];
  let entries = state.entries;
  for (const p of plan) {
    // Receipts booked before 1.9 keep their random ids; new bookings use the fixed one (see bookedEntryId).
    const prevId = before[p.role] ?? bookedEntryId(h.id, p.role);
    const prev = entries.find((e) => e.id === prevId);
    const e = stamp({ ...p.entry, deletedAt: null, id: prevId, createdAt: prev?.createdAt }, entries) as Entry;
    entries = upsert(entries, e);
    saved.push(e);
    booked[p.role] = e.id;
  }
  const now = Date.now();
  const gone: Entry[] = [];
  for (const [role, eid] of Object.entries(before)) {
    const e = booked[role] ? undefined : entries.find((x) => x.id === eid && x.deletedAt === null);
    if (e) gone.push({ ...e, deletedAt: now, updatedAt: bump(e, now) });
  }
  for (const g of gone) entries = upsert(entries, g);
  const next: HandwrittenReceipt = { ...h, readInk: inkRead, booked, marks, checked: marks.length === 0, updatedAt: bump(h, now) };
  set({ entries, handwritten: upsert(state.handwritten, next) });
  if (saved.length || gone.length) await db.putMany('entries', [...saved, ...gone]);
  await db.putRecord('handwritten', next);
  return saved;
}

/** He looked at a marked receipt ("kontrol edilecek") and it is fine: the marks are done with. */
async function markHandwrittenCheckedImpl(id: string) {
  const h = state.handwritten.find((x) => x.id === id);
  if (!h) return;
  const now = Date.now();
  const ids = new Set(Object.values(h.booked ?? {}));
  const changed = state.entries.filter((e) => ids.has(e.id) && e.check).map((e) => ({ ...e, check: false, updatedAt: bump(e, now) }));
  const next = { ...h, checked: true, updatedAt: bump(h, now) };
  set({ entries: changed.reduce(upsert, state.entries), handwritten: upsert(state.handwritten, next) });
  if (changed.length) await db.putMany('entries', changed);
  await db.putRecord('handwritten', next);
}

/**
 * Applies the cost changes from a purchase, and if asked the matching selling-price raises.
 * Returns an undo that puts both back.
 */
async function applyCostChangesImpl(changes: CostChange[], opts: { cost: boolean; price: boolean }): Promise<() => Promise<void>> {
  const costs = opts.cost ? await setPrices(new Map(changes.map((x) => [x.productId, x.newCost])), 'cost') : new Map<string, Kurus | null>();
  const prices = opts.price
    ? await setPrices(new Map(changes.filter((x) => x.pct !== null).map((x) => [x.productId, x.newPrice])), 'price')
    : new Map<string, Kurus | null>();
  return async () => {
    await setPrices(costs, 'cost');
    await setPrices(prices, 'price');
  };
}

/* ── Product groups ─────────────────────────────────────── */

const sameGroup = (a: string, b: string) => a.trim().toLocaleLowerCase('tr-TR') === b.trim().toLocaleLowerCase('tr-TR');

/** Adds an empty group so it can be picked when adding products. */
async function addProductGroupImpl(name: string) {
  const n = name.trim();
  if (!n || state.products.some((p) => p.deletedAt === null && sameGroup(p.group, n)) || state.settings.productGroups.some((g) => sameGroup(g, n))) return;
  await updateSettings({ productGroups: [...state.settings.productGroups, n] });
}

/** Renames a group on every product in it. Renaming onto an existing group merges the two. */
async function renameProductGroupImpl(from: string, to: string) {
  const n = to.trim();
  if (!n) return;
  const moved = await renameProductGroupTo(from, n);
  const extras = state.settings.productGroups.filter((g) => !sameGroup(g, from) && !sameGroup(g, n));
  await updateSettings({ productGroups: moved ? extras : [...extras, n] });
}

/** Removes a group: its products stay, just without a group. */
async function removeProductGroupImpl(name: string) {
  await renameProductGroupTo(name, '');
  await updateSettings({ productGroups: state.settings.productGroups.filter((g) => !sameGroup(g, name)) });
}

/** Moves every product in `from` to `to`; returns how many moved. */
async function renameProductGroupToImpl(from: string, to: string): Promise<number> {
  const now = Date.now();
  const changed = state.products.filter((p) => sameGroup(p.group, from)).map((p) => ({ ...p, group: to, updatedAt: bump(p, now) }));
  if (!changed.length) return 0;
  let list = state.products;
  for (const p of changed) list = upsert(list, p);
  set({ products: list });
  await db.putMany('products', changed);
  return changed.length;
}

/** Which price a change is about: the selling price or the cost (geliş fiyatı). */
export type PriceField = 'price' | 'cost';

/**
 * Sets new prices (or costs) for many products in one transaction. Returns the old values,
 * so the caller can offer "Geri al". Only the selling price moves priceUpdatedAt.
 */
async function setPricesImpl(prices: Map<string, Kurus | null>, field: PriceField = 'price'): Promise<Map<string, Kurus | null>> {
  const now = Date.now();
  const before = new Map<string, Kurus | null>();
  const changed: Product[] = [];
  let list = state.products;
  for (const [id, value] of prices) {
    const p = list.find((x) => x.id === id);
    if (!p) continue;
    const old = field === 'price' ? p.price : (p.cost ?? null);
    if (old === value || (field === 'price' && value === null)) continue;
    before.set(id, old);
    const next: Product = field === 'price' ? { ...p, price: value!, priceUpdatedAt: now, updatedAt: bump(p, now) } : { ...p, cost: value, updatedAt: bump(p, now) };
    changed.push(next);
    list = upsert(list, next);
  }
  if (changed.length === 0) return before;
  set({ products: list });
  await db.putMany('products', changed);
  return before;
}

/** Adds and updates many records at once (Excel import). */
async function upsertManyImpl(data: { products?: Product[]; parties?: Party[]; entries?: Entry[]; stockCounts?: StockCount[] }) {
  const patch: Partial<State> = {};
  if (data.products?.length) {
    await db.putMany('products', data.products);
    patch.products = data.products.reduce(upsert, state.products);
  }
  if (data.parties?.length) {
    await db.putMany('parties', data.parties);
    patch.parties = data.parties.reduce(upsert, state.parties);
  }
  if (data.entries?.length) {
    await db.putMany('entries', data.entries);
    patch.entries = data.entries.reduce(upsert, state.entries);
  }
  if (data.stockCounts?.length) {
    await db.putMany('stockCounts', data.stockCounts);
    patch.stockCounts = data.stockCounts.reduce(upsert, state.stockCounts);
  }
  set(patch);
}

async function saveAccountImpl(name: string, note = '', id?: string): Promise<Account> {
  const existing = id ? state.accounts.find((a) => a.id === id) : undefined;
  const a = stamp({ ...(existing ?? {}), name: name.trim(), note: note.trim(), deletedAt: null }, state.accounts) as Account;
  set({ accounts: upsert(state.accounts, a) });
  await db.putRecord('accounts', a);
  return a;
}

/** Removes an account from the pickers. Its past entries keep pointing at it and still count. */
async function setAccountDeletedImpl(id: string, deleted: boolean) {
  const a = state.accounts.find((x) => x.id === id);
  if (!a) return;
  const next = { ...a, deletedAt: deleted ? Date.now() : null, updatedAt: bump(a) };
  set({ accounts: upsert(state.accounts, next) });
  await db.putRecord('accounts', next);
}

export type ChequeDraft = Omit<Cheque, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & Partial<Pick<Cheque, 'id' | 'createdAt'>>;

async function saveChequeImpl(draft: ChequeDraft): Promise<Cheque> {
  const c = stamp({ deletedAt: null, ...draft }, state.cheques) as Cheque;
  set({ cheques: upsert(state.cheques, c) });
  await db.putRecord('cheques', c);
  return c;
}

async function setChequeDeletedImpl(id: string, deleted: boolean) {
  const c = state.cheques.find((x) => x.id === id);
  if (!c) return;
  const next = { ...c, deletedAt: deleted ? Date.now() : null, updatedAt: bump(c) };
  set({ cheques: upsert(state.cheques, next) });
  await db.putRecord('cheques', next);
}

/**
 * Changes a cheque's status. When it is paid and `book` is set, the money is written to the till
 * as a collection/payment against the person (or as plain income/expense when no person is linked).
 * Returning it to "bekliyor" cancels the entry that settling created.
 */
async function setChequeStatusImpl(id: string, status: ChequeStatus, book: boolean, on = state.today) {
  const c = state.cheques.find((x) => x.id === id);
  if (!c) return;
  for (const e of state.entries.filter((x) => x.chequeId === id && isActive(x))) await cancelEntry(e.id);
  const next: Cheque = { ...c, status, settledOn: status === 'bekliyor' ? null : on, updatedAt: bump(c) };
  set({ cheques: upsert(state.cheques, next) });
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

async function saveCategoryImpl(name: string, kind: CategoryKind, id?: string): Promise<Category> {
  const existing = id ? state.categories.find((c) => c.id === id) : undefined;
  const c = stamp({ ...(existing ?? {}), name, kind, deletedAt: null }, state.categories) as Category;
  set({ categories: upsert(state.categories, c) });
  await db.putRecord('categories', c);
  return c;
}

async function removeCategoryImpl(id: string) {
  const c = state.categories.find((x) => x.id === id);
  if (!c) return;
  const next = { ...c, deletedAt: Date.now(), updatedAt: bump(c) };
  set({ categories: upsert(state.categories, next) });
  await db.putRecord('categories', next);
}

async function updateSettingsImpl(patch: Partial<Settings>) {
  const cloud = isCloudOn();
  const touched = SHARED_SETTINGS_KEYS.filter((k) => k in patch);
  const shared = cloud && touched.length > 0;
  const stamp = touched.length > 0 ? nextStamp(state.settings.sharedUpdatedAt, Date.now()) : undefined;
  const touchedStamps: Record<string, number> = {};
  if (stamp !== undefined) for (const k of touched) touchedStamps[k] = stamp;
  const stamped: Partial<Settings> = {
    ...patch,
    ...(stamp !== undefined ? { sharedStamps: touchedStamps, ...(shared ? { sharedUpdatedAt: stamp } : {}) } : {}),
  };
  // Optimistic for the screen; the database copy is re-read and patched, so a sync's changes to other keys survive.
  set({
    settings: {
      ...state.settings,
      ...patch,
      ...(stamp !== undefined
        ? { sharedStamps: { ...(state.settings.sharedStamps ?? {}), ...touchedStamps }, ...(shared ? { sharedUpdatedAt: stamp } : {}) }
        : {}),
    },
  });
  const saved = await db.patchSettings(stamped, shared, state.settings);
  set({ settings: { ...DEFAULT_SETTINGS, ...saved, shop: { ...EMPTY_SHOP, ...(saved.shop ?? {}) } } });
}

export function snapshot(): LedgerData {
  return {
    entries: state.entries,
    parties: state.parties,
    cheques: state.cheques,
    categories: state.categories,
    products: state.products,
    accounts: state.accounts,
    stockCounts: state.stockCounts,
    handwritten: state.handwritten,
  };
}

/** Replaces everything on the phone with `data`. Keeps this phone's PIN, text size and theme. */
async function replaceDataImpl(data: LedgerData, businessName?: string, shop?: ShopInfo) {
  if (isCloudOn()) throw new Error(CLOUD_GUARD);
  const settings: Settings = {
    ...state.settings,
    businessName: businessName ?? state.settings.businessName,
    shop: shop ? { ...EMPTY_SHOP, ...shop } : state.settings.shop,
    onboarded: true,
  };
  await db.replaceAll(data, settings);
  set({ ...data, settings });
}

async function addDataImpl(data: Partial<LedgerData>) {
  const patch: Partial<State> = {};
  if (data.entries?.length) {
    await db.putMany('entries', data.entries);
    patch.entries = [...state.entries, ...data.entries];
  }
  if (data.parties?.length) {
    await db.putMany('parties', data.parties);
    patch.parties = [...state.parties, ...data.parties];
  }
  if (data.cheques?.length) {
    await db.putMany('cheques', data.cheques);
    patch.cheques = [...state.cheques, ...data.cheques];
  }
  if (data.products?.length) {
    await db.putMany('products', data.products);
    patch.products = [...state.products, ...data.products];
  }
  if (data.stockCounts?.length) {
    await db.putMany('stockCounts', data.stockCounts);
    patch.stockCounts = [...state.stockCounts, ...data.stockCounts];
  }
  set(patch);
}

/** Removes example data for good (it was never his). Real records are untouched. */
async function removeDemoImpl() {
  if (isCloudOn()) {
    // Marked deleted, not erased, so the other phones of the shop lose them too.
    const now = Date.now();
    await db.putMany('entries', demoTombstones(state.entries, now));
    await db.putMany('parties', demoTombstones(state.parties, now));
    await db.putMany('cheques', demoTombstones(state.cheques, now));
    await db.putMany('products', demoTombstones(state.products, now));
    await db.putMany('stockCounts', demoTombstones(state.stockCounts, now));
  } else {
    await db.deleteMany('entries', state.entries.filter((e) => e.demo).map((e) => e.id));
    await db.deleteMany('parties', state.parties.filter((p) => p.demo).map((p) => p.id));
    await db.deleteMany('cheques', state.cheques.filter((c) => c.demo).map((c) => c.id));
    await db.deleteMany('products', state.products.filter((p) => p.demo).map((p) => p.id));
    await db.deleteMany('stockCounts', state.stockCounts.filter((c) => c.demo).map((c) => c.id));
  }
  set({
    stockCounts: state.stockCounts.filter((c) => !c.demo),
    entries: state.entries.filter((e) => !e.demo),
    parties: state.parties.filter((p) => !p.demo),
    cheques: state.cheques.filter((c) => !c.demo),
    products: state.products.filter((p) => !p.demo),
  });
}

async function wipeEverythingImpl() {
  if (isCloudOn()) throw new Error(CLOUD_GUARD);
  const categories = defaultCategories();
  const settings: Settings = { ...DEFAULT_SETTINGS, textSize: state.settings.textSize, theme: state.settings.theme };
  const empty = { entries: [], parties: [], cheques: [], categories, products: [], accounts: [], stockCounts: [], handwritten: [] };
  await db.replaceAll(empty, settings);
  set({ ...empty, settings });
}

/* All database writes run through tracked(), so reload() waits for them instead of reading an older snapshot. */
const setEntryDeleted = wrapped(setEntryDeletedImpl);
const renameProductGroupTo = wrapped(renameProductGroupToImpl);

export const init = wrapped(initImpl);
export const saveEntry = wrapped(saveEntryImpl);
export const saveParty = wrapped(savePartyImpl);
export const saveOpeningBalance = wrapped(saveOpeningBalanceImpl);
export const setPartyDeleted = wrapped(setPartyDeletedImpl);
export const saveProduct = wrapped(saveProductImpl);
export const setProductDeleted = wrapped(setProductDeletedImpl);
export const saveStockCount = wrapped(saveStockCountImpl);
export const setStockCountDeleted = wrapped(setStockCountDeletedImpl);
export const saveHandwritten = wrapped(saveHandwrittenImpl);
export const setHandwrittenDeleted = wrapped(setHandwrittenDeletedImpl);
export const bookHandwritten = wrapped(bookHandwrittenImpl);
export const markHandwrittenChecked = wrapped(markHandwrittenCheckedImpl);
export const applyCostChanges = wrapped(applyCostChangesImpl);
export const addProductGroup = wrapped(addProductGroupImpl);
export const renameProductGroup = wrapped(renameProductGroupImpl);
export const removeProductGroup = wrapped(removeProductGroupImpl);
export const setPrices = wrapped(setPricesImpl);
export const upsertMany = wrapped(upsertManyImpl);
export const saveAccount = wrapped(saveAccountImpl);
export const setAccountDeleted = wrapped(setAccountDeletedImpl);
export const saveCheque = wrapped(saveChequeImpl);
export const setChequeDeleted = wrapped(setChequeDeletedImpl);
export const setChequeStatus = wrapped(setChequeStatusImpl);
export const saveCategory = wrapped(saveCategoryImpl);
export const removeCategory = wrapped(removeCategoryImpl);
export const updateSettings = wrapped(updateSettingsImpl);
export const replaceData = wrapped(replaceDataImpl);
export const addData = wrapped(addDataImpl);
export const removeDemo = wrapped(removeDemoImpl);
export const wipeEverything = wrapped(wipeEverythingImpl);
