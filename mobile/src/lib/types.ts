/** Money is always an integer number of kuruş (1 ₺ = 100 kuruş). Never a float. */
export type Kurus = number;

/** YYYY-MM-DD in the phone's local time. */
export type ISODate = string;

/**
 * Every stored record carries these fields so a sync backend can be added later
 * without migrating data: stable id, timestamps, and a soft-delete marker.
 */
export interface BaseRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  /** Set when the record is cancelled (İPTAL). Cancelled records stay visible and can be restored. */
  deletedAt: number | null;
  /** Example data created from onboarding; removable in one tap. */
  demo?: boolean;
}

/**
 * gelir    peşin satış / gelir        kasa +
 * gider    peşin gider                kasa −
 * veresiye müşteriye veresiye satış   alacak +   (satış sayılır)
 * tahsilat müşteriden tahsilat        kasa +, alacak −
 * alis     tedarikçiden vadeli alış   borç +     (gider sayılır)
 * odeme    tedarikçiye ödeme          kasa −, borç −
 * devir    açılış / kasa devri        kasa +     (gelir sayılmaz)
 * acilisAlacak  kişinin eski borcu (deftere başlamadan önce)   alacak +   (satış sayılmaz)
 * acilisBorc    kişiye eski borcumuz                           borç +     (gider sayılmaz)
 * iade     müşteri malı geri getirdi  alacak −   (satıştan düşer, mal stoğa döner)
 */
export type EntryType = 'gelir' | 'gider' | 'veresiye' | 'tahsilat' | 'alis' | 'odeme' | 'devir' | 'acilisAlacak' | 'acilisBorc' | 'iade';

export type PayMethod = 'nakit' | 'kart' | 'havale';

export type KdvRate = 0 | 1 | 10 | 20;

export interface Entry extends BaseRecord {
  type: EntryType;
  amount: Kurus;
  date: ISODate;
  categoryId: string | null;
  partyId: string | null;
  method: PayMethod | null;
  /** KDV rate included in the amount, or null when not tracked. */
  kdvRate: KdvRate | null;
  note: string;
  /** Set when the entry was created by settling a cheque/promissory note. */
  chequeId: string | null;
  /** Product lines of a sale. The amount is their total. Absent for plain entries. */
  items?: SaleItem[] | null;
  /**
   * For card/transfer money: which extra bank account it went to (a second bank, or a
   * relative's account). Null or absent means his own main account.
   */
  accountId?: string | null;
  /** The handwritten receipt (elle fiş) this was read from, when it was. */
  handwrittenId?: string | null;
  /**
   * "Kontrol edilecek": read from a handwritten receipt whose sums did not add up, or whose
   * customer could not be told for sure. Cleared when he checks it or edits the record.
   */
  check?: boolean | null;
}

/** An extra bank account money can be sent to, besides his own main account. */
export interface Account extends BaseRecord {
  name: string;
  note: string;
}

/** One line of a sale. Name and price are copied, so later price changes never rewrite history. */
export interface SaleItem {
  productId: string | null;
  name: string;
  /** May be fractional (1,5 kg). */
  qty: number;
  unit: ProductUnit;
  unitPrice: Kurus;
  /**
   * The product's cost (geliş fiyatı) at the moment of the sale, for profit reports. Null or absent
   * when it was not known (free lines, products without a cost, sales made before 1.5).
   * Never printed on a receipt.
   */
  unitCost?: Kurus | null;
}

export type ProductUnit = 'adet' | 'kg' | 'metre' | 'litre' | 'paket' | 'koli';

/** A catalogue item: what he sells and at what price. Stock on hand is not tracked here. */
export interface Product extends BaseRecord {
  name: string;
  /** Selling price (satış fiyatı). */
  price: Kurus;
  /**
   * What he pays the wholesaler for it (geliş fiyatı). Optional; absent on products made before 1.5.
   * Private to him: never printed on a catalogue, receipt or anything sent to a customer.
   */
  cost?: Kurus | null;
  unit: ProductUnit;
  /** Free-text group, e.g. "Vida", "Boya". Used for filtering and bulk price changes. */
  group: string;
  /** Optional code or barcode, used to match rows on Excel import. */
  code: string;
  note: string;
  priceUpdatedAt: number;
}

/**
 * A stock count: "this many were on the shelf on this day". A product's stock is worked out from
 * its latest count plus the product lines of later sales and purchases (see lib/stock.ts).
 * Products without a count aren't tracked.
 */
export interface StockCount extends BaseRecord {
  productId: string;
  /** May be fractional (12,5 kg). Never negative. */
  qty: number;
  date: ISODate;
  note: string;
}

/**
 * A receipt written by hand on the phone (elle fiş), kept once it is sent so it can be found and
 * sent again. The printed form is redrawn from `shop` and `date` as they were; `ink` is the
 * writing, packed by lib/handwritten.ts (encodeInk).
 */
export interface HandwrittenReceipt extends BaseRecord {
  date: ISODate;
  shop: string[];
  ink: string;
  /** Rows in its table: 8 on a usual receipt, more on a long one. Missing on receipts from before 1.7. */
  rows?: number;
  /** Last time it went out (PDF or picture). */
  sentAt: number;
  /**
   * Sent from a version that reads receipts into the ledger. Receipts from before that are never
   * read on their own (he may have entered those sales by hand); he can still ask for one.
   */
  autoBook?: boolean;
  /** The ink that was last read into the ledger; differs from `ink` until the latest writing is read. */
  readInk?: string;
  /** Ledger records made from it, by role: 'satis', 'iade', 'tahsilat:nakit', 'tahsilat:kart', 'tahsilat:havale'. */
  booked?: Record<string, string>;
  /** Why it needs a look ("kontrol edilecek"), in Turkish; empty when everything fit. */
  marks?: string[];
  /** He looked at the marks and said it is fine. */
  checked?: boolean;
  /** Line totals (by row) and TOPLAM the phone worked out and printed on it as it was sent. */
  printed?: { amounts: Record<string, Kurus>; total: Kurus | null };
}

export type PartyKind = 'musteri' | 'tedarikci';

export interface Party extends BaseRecord {
  name: string;
  phone: string;
  /** Free-text address (mahalle, sokak, no, ilçe). Missing on records made before 1.3. */
  address?: string;
  kind: PartyKind;
  note: string;
}

export type ChequeKind = 'cek' | 'senet';
export type ChequeDirection = 'alinan' | 'verilen';
export type ChequeStatus = 'bekliyor' | 'odendi' | 'karsiliksiz' | 'ciro';

export interface Cheque extends BaseRecord {
  kind: ChequeKind;
  direction: ChequeDirection;
  amount: Kurus;
  dueDate: ISODate;
  partyId: string | null;
  bank: string;
  number: string;
  status: ChequeStatus;
  settledOn: ISODate | null;
  note: string;
}

export type CategoryKind = 'gelir' | 'gider';

export interface Category extends BaseRecord {
  name: string;
  kind: CategoryKind;
}

export type TextSize = 'buyuk' | 'cokbuyuk';
export type ThemePref = 'sistem' | 'acik' | 'koyu';

/** The shop's details, printed at the top of statements and receipts. Empty fields are left out. */
export interface ShopInfo {
  name: string;
  phone: string;
  address: string;
  taxOffice: string;
  taxNumber: string;
  fax: string;
  website: string;
  email: string;
}

export interface Settings {
  /** The user's own name, shown on the home screen. (Stored under its old key.) */
  businessName: string;
  textSize: TextSize;
  theme: ThemePref;
  pinHash: string | null;
  pinSalt: string | null;
  lastBackupAt: number | null;
  onboarded: boolean;
  shop: ShopInfo;
  /** Product groups he added before any product uses them. Groups in use come from the products. */
  productGroups: string[];
  /** Set once the one-off shop-name upgrade has run (lib/documents.ts seedShopName). */
  shopNameSeeded?: boolean;
  /** Elle fiş: print Tutar and TOPLAM as he writes. Missing means on. */
  autoTotals?: boolean;
  /** When the shared keys (businessName, shop, productGroups, textSize, theme, autoTotals) last changed; used by cloud sync. */
  sharedUpdatedAt?: number;
  /** Per-key stamps for the shared keys, so two phones editing different keys both keep their change. */
  sharedStamps?: Record<string, number>;
}

export interface LedgerData {
  entries: Entry[];
  parties: Party[];
  cheques: Cheque[];
  categories: Category[];
  products: Product[];
  accounts: Account[];
  stockCounts: StockCount[];
  handwritten: HandwrittenReceipt[];
}
