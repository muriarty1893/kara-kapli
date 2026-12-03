# Stock counts, itemised purchases and profit by product — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Optional per-product stock that follows sales and itemised purchases, an optional itemised purchase flow that offers to update cost and selling prices, and profit by product and group.

**Architecture:** Stock is derived, never stored: `StockCount` records plus product lines on entries go through one pure function (`lib/stock.ts`). Purchases reuse `Entry.items` on `alis`/`gider`. UI reuses one cart component extracted from the sale form.

**Tech Stack:** Expo SDK 58, React Native, TypeScript (strict), expo-sqlite (JSON records), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-stock-purchases-profit-design.md`

## Global Constraints

- Work in `mobile/`. Run `npx tsc --noEmit`, `npx vitest run` and `npx expo lint` (no new problems) before each commit.
- Money is integer kuruş; quantities may be fractional (3 decimals, as `parseQty`).
- UI text plain Turkish; code, comments, commits English. Tap targets stay large.
- Pure logic in `src/lib` must not import React Native.
- Nothing ever blocks a sale because of stock.
- Products without an active count are untracked and show no stock anywhere.
- Backup `BACKUP_VERSION` becomes 4; version ≤ 3 files still restore.

## Review Focus

1. A sale edited after a count (date moved before the count) → stock ignores it, no double subtraction. Test in Task 1.
2. Same-day count and sale entered in either order → order by `createdAt` decides. Test in Task 1.
3. Purchase line for a product with no cost price → dialog offers to set it, no "%" shown. Test in Task 3.
4. Restoring a version-3 backup on a phone with counts → counts are replaced by `[]`, nothing crashes. Test in Task 2.
5. Excel "Stok" cell with text like "12,5" or "" → 12.5 count or no count. Test in Task 5.

---

### Task 1: Stock levels (pure)

**Files:** Modify `src/lib/types.ts` · Create `src/lib/stock.ts`, `src/lib/stock.test.ts`

**Interfaces — Produces:**
- `interface StockCount extends BaseRecord { productId: string; qty: number; date: ISODate; note: string }` in `types.ts`; `LedgerData.stockCounts: StockCount[]`.
- `interface StockLevel { qty: number; needsCount: boolean; countedAt: ISODate }`
- `stockLevels(counts: StockCount[], entries: Entry[]): Map<string, StockLevel>`
- `isPurchase(e: Entry): boolean` (`alis` | `gider`)

- [ ] Tests (`stock.test.ts`): `starts from the latest count`; `sales subtract and purchases add after the count`; `stops at 0 and sets needsCount`; `a later count clears needsCount`; `cancelled sales and cancelled counts are ignored (falls back to the previous count)`; `entries dated before the count are ignored`; `same-day order follows createdAt`; `fractional qty (1.5 kg) is kept to 3 decimals`; `products without a count are absent`; `lines without productId are ignored`.
- [ ] Run `npx vitest run src/lib/stock.test.ts` → fails (module missing).
- [ ] Implement: group active counts by product → latest by (`date`, `createdAt`); walk active entries sorted by (`date`, `createdAt`), skipping those not after the product's count; clamp at 0 with the flag; round qty to 3 decimals.
- [ ] Tests pass; fix any `LedgerData` typing fallout with `stockCounts: []` in literals (db/store/backup are Task 2).
- [ ] Commit `Stock levels derived from counts and entry lines`.

### Task 2: Persisting counts, store API, backup v4

**Files:** Modify `src/lib/db.ts`, `src/lib/store.ts`, `src/lib/backup.ts`, `src/lib/backup.test.ts`

**Interfaces — Consumes:** Task 1. **Produces:**
- `RecordStore` gains `'stockCounts'`; `loadAll`/`replaceAll` handle it.
- store: `useLedger().stockLevels: Map<string, StockLevel>` (memoLast on `stockCounts, entries`), `activeCounts` not needed.
- `saveStockCount(productId: string, qty: number, date?: ISODate, note?: string): Promise<StockCount>`
- `setStockCountDeleted(id: string, deleted: boolean): Promise<void>`
- `snapshot`, `replaceData`, `addData`, `removeDemo`, `wipeEverything` include `stockCounts` (`StockCount` gets `demo?` from `BaseRecord`).
- backup: `BACKUP_VERSION = 4`; `readBackup` validates `stockCounts` (`productId` string, `qty` finite ≥ 0, `date` ISO), missing → `[]`.

- [ ] Tests (`backup.test.ts`): `round-trips stock counts`; `a version 3 file restores with no counts`; `rejects a count with negative qty`.
- [ ] Run → fail. Implement. Run all tests + tsc → pass.
- [ ] Commit `Store stock counts; backup version 4`.

### Task 3: Cost update plan after a purchase (pure)

**Files:** Create `src/lib/purchase.ts`, `src/lib/purchase.test.ts`

**Interfaces — Produces:**
- `interface CostChange { productId: string; name: string; oldCost: Kurus | null; newCost: Kurus; pct: number | null; newPrice: Kurus }`
  (`pct` = rounded % change of cost, null when there was no cost; `newPrice` = `bumpPrice(price, pct, priceStep(price))`, equals `price` when `pct` is null)
- `planCostChanges(items: SaleItem[], products: Product[]): CostChange[]` — one per product line whose `unitPrice` differs from the product's cost (last line wins for repeats); skips free lines, deleted products, `unitPrice` 0.

- [ ] Tests: `lists products whose purchase price differs from the cost`; `skips unchanged, free and deleted lines`; `product without a cost gets pct null and price unchanged`; `raise uses priceStep rounding (8550 at +10% → 9400)`.
- [ ] Run → fail; implement; pass. Commit `Plan cost and price updates from a purchase`.

### Task 4: Profit by product and group (pure)

**Files:** Modify `src/lib/ledger.ts`, `src/lib/ledger.test.ts`

**Interfaces — Produces:**
- `interface ProfitRow { key: string; name: string; revenue: Kurus; profit: Kurus; pct: number }` (pct = profit / revenue × 100, 1 decimal)
- `profitBy(entries: Entry[], from: ISODate, to: ISODate, by: 'product' | 'group', groupOf: (productId: string | null) => string): ProfitRow[]` — income entries only, lines with `unitCost` only; sorted with losses first, then profit descending. Product key as in `topProducts`; group name `''` shown as `Grupsuz` by the UI.

- [ ] Tests: `profit by product skips lines without cost`; `groups sum their products`; `losses come first`.
- [ ] Run → fail; implement; pass. Commit `Profit by product and by group`.

### Task 5: Excel "Stok" column

**Files:** Modify `src/lib/excel.ts`, `src/lib/excel.test.ts`, `src/ui/excelActions.tsx`

**Interfaces — Consumes:** Tasks 1–2. **Produces:**
- `ExportInput.stock?: Map<string, StockLevel>`; `PRODUCT_HEADER` gains `'Stok'` after `'Birim'`.
- `ImportPlan.counts: StockCount[]` — one per product row with a parseable non-negative `Stok` cell, `date: ctx.today`; empty cell → none. Header matcher: `h === 'stok' || h.startsWith('stok') || h === 'adetstok' || h === 'mevcut'`.
- `excelActions` passes `L.stockLevels` on export and saves `plan.counts` (via `addData({ stockCounts })`) on import; the import summary mentions the count number.

- [ ] Tests: `exports the current stock and leaves untracked empty`; `imports "12,5" as a 12.5 count for the matched product`; `empty Stok cell creates no count`.
- [ ] Run → fail; implement; pass. Commit `Stock column in Excel`.

### Task 6: Shared ProductCart (refactor) with stock hints

**Files:** Create `src/ui/ProductCart.tsx` · Modify `src/ui/SaleForm.tsx`

**Interfaces — Produces:**
- `type CartLine = SaleItem & { key: string }`, `newLineKey(): string`, `parseQty` moved here.
- `ProductCart(props: { lines: CartLine[]; onLines: (f: (ls: CartLine[]) => CartLine[]) => void; priceOf: (p: Product) => Kurus; costOf: (p: Product) => Kurus | null; disabled?: boolean; error?: string | null; emptyHint: string; scanTitle: string; recentFrom: EntryType[] })` — renders the cart plate (total, lines, stepper) and the picker (barcode, search, group chips, list, "Listede olmayan" free line). Picker rows show "N kaldı" (or "Sayım gerekli") from `useLedger().stockLevels` for tracked products.
- `SaleForm` keeps payment, party, date, note, voice and saving; voice fill uses `newLineKey`.

- [ ] Move code; SaleForm passes `priceOf: p => p.price`, `costOf: p => p.cost ?? null`, `recentFrom: ['gelir','veresiye']`.
- [ ] `npx tsc --noEmit`, `npx vitest run` (sales tests) pass; `npx expo lint` no new problems.
- [ ] Commit `Extract the product cart from the sale form; show stock in the picker`.

### Task 7: Itemised purchases in the entry form

**Files:** Modify `src/ui/EntryForm.tsx`, `src/lib/store.ts`

**Interfaces — Consumes:** Tasks 3, 6. **Produces:**
- store: `applyCostChanges(changes: CostChange[], raisePrices: boolean): Promise<() => Promise<void>>` (returns undo; uses `setPrices` for `cost` and, if asked, `price`).
- EntryForm for `alis` and `gider`: a "Ürün ürün gir" switch (`Btn` variant outline toggling); when on: `ProductCart` with `priceOf: p => p.cost ?? 0`, `costOf: () => null`, `recentFrom: ['alis','gider']`; amount = `itemsTotal(lines)`, AmountField hidden and replaced by the cart total; saving stores `items`. Editing an entry with items opens with the switch on.
- After a new or edited purchase with items: `planCostChanges`; if non-empty, `confirmDialog`-style sheet listing "Ad: geliş 60 → 66 ₺ (%10)" (or "geliş yok → 66 ₺") with two checkboxes (cost ☑, price ☐ hidden when every pct is null); then toast with "Geri al" calling the undo.

- [ ] tsc, vitest, lint pass. Commit `Itemised purchases with cost and price update`.

### Task 8: Stock on product screens

**Files:** Modify `src/app/urunler/form.tsx`, `src/app/urunler/fiyat.tsx`, `src/app/(tabs)/urunler.tsx` · Create `src/app/urunler/sayim.tsx`

**Interfaces — Consumes:** Task 2.
- Product form: field "Stok (isteğe bağlı)" (decimal, `parseQty` rules, 0 allowed); on save create a count only if tracked state or qty differs from `stockLevels`.
- Price screen header: "Stok: 12 paket" / red "Sayım gerekli" / nothing; "Say" button opens an inline numeric field + "Kaydet" → `saveStockCount`, toast "Geri al" → `setStockCountDeleted`.
- List: sub-line part "Stok 12" or "Sayım gerekli" (red via `Row` sub color not available → append text; acceptable plain). Button "Sırayla stok say" next to "Sırayla fiyat gir" → `/urunler/sayim?grup=&q=`.
- `sayim.tsx`: walk like `fiyat.tsx?sira=1` (fixed order on open, index, "Atla" / "Kaydet, sonraki" / "Kaydet, bitir"), input prefilled with current level, unit label, toast count at the end.

- [ ] tsc, vitest, lint pass. Commit `Stock on product screens and a counting walk`.

### Task 9: Profit by product and group in Raporlar

**Files:** Modify `src/app/(tabs)/raporlar.tsx`
- Under "Satışlardan kâr", when `profit.revenue > 0`: `Seg` Gruplar/Ürünler, a `List` of up to 10 `ProfitRow`s: title name (`Grupsuz` for ''), sub "Satış X · %Y", trailing profit (red with − for losses). Uses `profitBy` with `groupOf` from `L.products`.
- [ ] tsc, lint pass. Commit `Profit by product and group in reports`.

### Task 10: Demo data and docs

**Files:** Modify `src/lib/demo.ts`, `src/lib/demo.test.ts`, `src/lib/store.ts` (`fillDemoCosts` untouched), `README.md`, `PRODUCT.md`
- Demo: counts for all demo products except the last two, dated at the demo start (`addDays(today, -62)`), qty 20–80 (kg/metre larger); every Tuesday supplier purchase gets 2–4 product lines at cost × qty with amount = total; ensure at least one product ends at "Sayım gerekli" (a small count for Teflon bant, e.g. 2).
- [ ] Test (`demo.test.ts`): `demo has tracked stock and one product needs a count`; `itemised demo purchases total their lines`.
- [ ] README features + PRODUCT capabilities: stock counts, itemised purchases, profit by product/group.
- [ ] Full checks; commit `Demo stock and purchases; docs`.
