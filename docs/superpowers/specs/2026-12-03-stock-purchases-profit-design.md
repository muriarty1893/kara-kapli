# Stock counts, itemised purchases and profit by product — design

Date: 2026-12-03 · App: Hesap Defteri (`mobile/`) · Status: approved in conversation

## Goal

Let the shopkeeper optionally keep a stock count per product that follows sales and purchases on its
own; let him optionally enter a wholesaler purchase product by product, which updates stock and offers
to update cost and selling prices; and show which products and groups earn the most.

## Decisions (from the user)

| Question | Decision |
|---|---|
| Does a stock count change by itself? | **Yes**: sales subtract, itemised purchases add, a count sets it. |
| Sale when stock is 0? | **Always allowed**; stock stops at 0 and the product is marked **"Sayım gerekli"** until counted again. |
| Purchase price vs. the product's cost price | **Ask** after saving: update the cost, and optionally raise the selling price by the same %. |
| Low-stock warnings | **None.** Stock is only shown. |
| Which purchases can be itemised | **Both**: credit purchase (`alis`) and cash purchase (`gider`). |
| How stock is stored | **Derived** from count records plus entry lines (approach 3). |
| "Sırayla stok say" walk mode | **Keep.** |
| Optional everywhere | Products without a count are not tracked; purchases without lines work as today. |

## 1. Data and stock calculation

**New record: `StockCount`** (`lib/types.ts`)

```ts
interface StockCount extends BaseRecord {
  productId: string;
  qty: number;      // may be fractional (12,5 kg); never negative
  date: ISODate;
  note: string;
}
```

- Stored in a new record store `stockCounts` (`lib/db.ts` `RecordStore`/`STORES`, `LedgerData`,
  `loadAll`, `replaceAll`). Cancelled with `deletedAt` like other records.
- Backup: `BACKUP_VERSION` 3 → 4; `readBackup` accepts a missing `stockCounts` as `[]` and validates
  present ones (`productId` string, `qty` finite and ≥ 0, `date` ISO).

**Purchase lines.** `Entry.items` is allowed on `alis` and `gider` entries too. On a purchase line
`unitPrice` is the purchase price and `unitCost` is unused. The entry amount is the lines' total, as for
sales. No new entry type.

**Stock levels** — pure function in `lib/stock.ts`:

```ts
interface StockLevel { qty: number; needsCount: boolean; countedAt: ISODate }
function stockLevels(counts: StockCount[], entries: Entry[]): Map<string, StockLevel>
```

- A product is **tracked** when it has at least one active count; untracked products have no entry in
  the map and show no stock anywhere.
- Per product, start from its **latest** active count (by `date`, then `createdAt`): `qty` = counted,
  `needsCount = false`.
- Then apply active entries with product lines, in order of `date`, then `createdAt`, that come **after**
  that count (later date, or same date and created later): sales (`gelir`, `veresiye`) subtract the line
  qty, purchases (`alis`, `gider`) add it.
- If a sale would take stock below 0: stock becomes 0 and `needsCount = true`.
- Entries dated before the latest count don't affect stock: the count is what was on the shelf.
- Lines without `productId` are ignored. Counts of deleted products stay but aren't shown; restoring the
  product brings its stock back.
- Computed for all products in one pass, memoised on `entries`/`stockCounts` like the balances in
  `useLedger`.

## 2. Screens and flows

**Shared cart.** The product picker, cart line, stepper and barcode scanning move out of `ui/SaleForm.tsx`
into `ui/ProductCart.tsx`, used by the sale form and the purchase form. The sale form's behaviour must
not change.

**Stock**
- Product form: optional field **"Stok (isteğe bağlı)"**. Empty means untracked. A number saved creates a
  count dated today (only when it differs from the current level, or the product wasn't tracked).
- Price screen (`urunler/fiyat.tsx`): header shows **"Stok: 12 paket"** or red **"Sayım gerekli"**, with a
  **"Say"** button that records a count; toast with "Geri al" cancels it.
- **"Sırayla stok say"** on the product list, like "Sırayla fiyat gir": walks the filtered list, one
  number per product, "Kaydet, sonraki" / "Atla".
- Product list rows: "Stok 12" or red "Sayım gerekli" in the sub-line for tracked products.
- Sale form picker: "12 kaldı" next to tracked products. Information only; never blocks a sale.

**Itemised purchase** (`ui/EntryForm.tsx`, types `alis` and `gider`)
- Optional section **"Ürün ürün gir"**. When open: the shared cart; each line's price starts at the
  product's cost price (editable); the amount field shows the total and is locked. Closed: today's form.
- After saving, if any line's price differs from the product's cost price (or the product has no cost),
  one dialog lists them, e.g. "Vida 4x40: geliş 60 → 66 ₺ (%10)", with
  ☑ "Geliş fiyatını güncelle" and ☐ "Satış fiyatına da aynı oranda zam yap" (rounded with `priceStep`).
  A toast's "Geri al" restores both. The decision logic is a pure function (`lib/purchase.ts`).

**Reports** — under "Satışlardan kâr", a list with two tabs: **Gruplar** (sales, profit, margin per
group) and **Ürünler** (by profit, loss-making ones first and red). Only sale lines with a saved cost
count. Pure function in `lib/ledger.ts` (`profitBy`).

**Excel** — product export gets a **"Stok"** column (current level, empty if untracked). On import a
filled "Stok" cell creates a count dated the import day; an empty cell leaves stock alone.

## 3. Edge cases, errors, testing

- Fractional stock is shown with `formatQty` (12,5 kg).
- Cancelling a count falls back to the previous count; with none left the product is untracked.
- Cancelled or edited sales and purchases are reflected automatically (derived stock).
- Supplier statements already list item names for entries with lines (`entryDescription`).
- Existing sales and profit reports are unchanged: purchases aren't income.
- Demo data: initial counts for most demo products and a few itemised purchases, so stock and
  "Sayım gerekli" show in the demo.
- Out of scope: low-stock warnings, voice entry for purchases, a stock history screen, unit conversion
  (koli → adet).

**Tests (Vitest, `src/lib`)**
- `stock.test.ts`: start from the latest count; sales subtract, purchases add; stop at 0 and flag;
  a new count clears the flag; cancelled sale/count; entries before the count; fractional qty; same-day
  ordering by `createdAt`; untracked products absent.
- `purchase.test.ts`: cost-change plan (changed, unchanged, product without cost, raise % and rounding).
- `profitBy` by product and by group; lines without cost excluded.
- Backup round-trip with counts; version-3 file loads with `stockCounts: []`; bad count rejected.
- Excel "Stok" column export and import.
- Cart extraction: existing sale tests and `tsc` stay green.
