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
 */
export type EntryType = 'gelir' | 'gider' | 'veresiye' | 'tahsilat' | 'alis' | 'odeme' | 'devir';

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
}

export type PartyKind = 'musteri' | 'tedarikci';

export interface Party extends BaseRecord {
  name: string;
  phone: string;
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

export interface Settings {
  businessName: string;
  textSize: TextSize;
  pinHash: string | null;
  pinSalt: string | null;
  lastBackupAt: number | null;
  onboarded: boolean;
}

export interface LedgerData {
  entries: Entry[];
  parties: Party[];
  cheques: Cheque[];
  categories: Category[];
}
