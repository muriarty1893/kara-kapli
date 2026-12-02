/**
 * Turns a spoken Turkish sentence into a draft record, e.g.
 *   "Ahmet'ten beş yüz lira tahsilat"  → tahsilat, Ahmet, 500 ₺
 *   "Akdeniz Toptan'a 2.000 TL ödedim" → ödeme, Akdeniz Toptan, 2.000 ₺
 *   "Mehmet'e 750 lira veresiye"       → veresiye, Mehmet, 750 ₺
 * Nothing is saved from here: the result only fills a form he checks and saves himself.
 */
import type { EntryType, Kurus, Party } from './types';

export interface SpokenDraft {
  type: EntryType | null;
  amount: Kurus | null;
  partyId: string | null;
  /** When several people match equally well, he picks one. */
  candidates: string[];
}

const norm = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/[’'`´]/g, '')
    .replace(/[^\p{L}\p{N}.,\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/* ── Amounts ─────────────────────────────────────────── */

const ONES: Record<string, number> = { sıfır: 0, bir: 1, iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9 };
const TENS: Record<string, number> = { on: 10, yirmi: 20, otuz: 30, kırk: 40, elli: 50, altmış: 60, yetmiş: 70, seksen: 80, doksan: 90 };

/** Speech engines sometimes glue number words: "ikiyüz", "binbeşyüz". Splits them back. */
function splitNumberWord(w: string): string[] | null {
  const words = [...Object.keys(TENS), ...Object.keys(ONES), 'yüz', 'bin', 'milyon', 'buçuk'].sort((a, b) => b.length - a.length);
  const out: string[] = [];
  let rest = w;
  while (rest) {
    const hit = words.find((x) => rest.startsWith(x));
    if (!hit) return null;
    out.push(hit);
    rest = rest.slice(hit.length);
  }
  return out;
}

/** Reads number words starting at token i. Returns the value in kuruş and how many tokens were used. */
function wordsAmount(tokens: string[], i: number): { value: Kurus; used: number } | null {
  let total = 0;
  let current = 0;
  let used = 0;
  let any = false;
  let half = false;
  for (let j = i; j < tokens.length; j++) {
    const parts = splitNumberWord(tokens[j]);
    if (!parts) break;
    for (const p of parts) {
      if (p in ONES) current += ONES[p];
      else if (p in TENS) current += TENS[p];
      else if (p === 'yüz') current = (current || 1) * 100;
      else if (p === 'bin') {
        total += (current || 1) * 1000;
        current = 0;
      } else if (p === 'milyon') {
        total += (current || 1) * 1_000_000;
        current = 0;
      } else if (p === 'buçuk') half = true;
    }
    any = any || parts.some((p) => p !== 'buçuk');
    used++;
  }
  // "bir" alone is usually the article ("bir müşteri"), not an amount.
  if (!any || (used === 1 && tokens[i] === 'bir')) return null;
  return { value: Math.round((total + current + (half ? 0.5 : 0)) * 100), used };
}

/** "1.250", "1250,50", "2 bin", "iki bin beş yüz", "yüz elli buçuk". The largest amount wins. */
export function spokenAmount(text: string): Kurus | null {
  const t = norm(text);
  let best: Kurus | null = null;
  const take = (k: Kurus) => {
    if (k > 0 && (best === null || k > best)) best = k;
  };
  const tokens = t.split(' ');
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(tok.replace(/[.,]$/, '').replace(/(tl|lira)$/, ''));
    if (m) {
      let k = Number(m[1].replace(/\./g, '')) * 100 + (m[2] ? Number(m[2].padEnd(2, '0')) : 0);
      // "2 bin", "1,5 milyon"
      if (tokens[i + 1] === 'bin') k *= 1000;
      else if (tokens[i + 1] === 'milyon') k *= 1_000_000;
      if (tokens[i + 1] === 'buçuk') k += 50;
      take(k);
      continue;
    }
    const w = wordsAmount(tokens, i);
    if (w) {
      take(w.value);
      i += w.used - 1;
    }
  }
  return best;
}

/* ── People ──────────────────────────────────────────── */

/** Names said with Turkish suffixes: "ahmetten", "ahmete", "ahmetin" all mean Ahmet. */
const tokenMatches = (token: string, word: string) => token === word || (token.startsWith(word) && token.length - word.length <= 5);

export function matchParties(text: string, parties: Party[]): { best: string | null; candidates: string[] } {
  const tokens = norm(text).split(' ');
  let top = 0;
  let found: string[] = [];
  for (const p of parties) {
    const words = norm(p.name)
      .split(' ')
      .filter((w) => w.length >= 2);
    if (!words.length) continue;
    const hits = words.filter((w) => tokens.some((t) => tokenMatches(t, w))).length;
    if (!hits) continue;
    // Matching every word of a short name beats matching one word of a long one.
    const score = hits * 10 + (hits === words.length ? 5 : 0);
    if (score > top) {
      top = score;
      found = [p.id];
    } else if (score === top) found.push(p.id);
  }
  return found.length === 1 ? { best: found[0], candidates: found } : { best: null, candidates: found };
}

/* ── What happened ───────────────────────────────────── */

const has = (tokens: string[], ...stems: string[]) => tokens.some((t) => stems.some((s) => t.startsWith(s)));
const exact = (tokens: string[], ...words: string[]) => tokens.some((t) => words.includes(t));

export function spokenType(text: string, kind: Party['kind'] | null): EntryType | null {
  const t = norm(text).split(' ');
  if (has(t, 'veresiye') || ((has(t, 'hesabına', 'hesabina', 'borcuna', 'deftere') && has(t, 'yaz')))) return 'veresiye';
  if (has(t, 'tahsil')) return 'tahsilat';
  if (has(t, 'vadeli')) return 'alis';
  if (has(t, 'masraf', 'gider', 'kira', 'elektrik', 'doğalgaz', 'dogalgaz', 'maaş', 'maas')) return 'gider';
  if (exact(t, 'ödedim', 'odedim', 'verdim') || (has(t, 'ödeme', 'odeme') && exact(t, 'yaptım', 'yaptim'))) return kind === 'musteri' ? 'tahsilat' : 'odeme';
  if (exact(t, 'ödedi', 'odedi', 'verdi', 'getirdi', 'yatırdı', 'yatirdi') || (has(t, 'ödeme', 'odeme', 'para') && exact(t, 'aldım', 'aldim'))) return 'tahsilat';
  if (has(t, 'sattım', 'sattim', 'satış', 'satis', 'sattı', 'satti')) return kind === 'musteri' && !has(t, 'peşin', 'pesin') ? 'veresiye' : 'gelir';
  if (has(t, 'peşin', 'pesin')) return 'gelir';
  if (exact(t, 'aldım', 'aldim')) return kind === 'tedarikci' ? 'alis' : kind === 'musteri' ? 'tahsilat' : null;
  if (kind === 'musteri') return 'tahsilat';
  if (kind === 'tedarikci') return 'odeme';
  return null;
}

export function parseSpoken(text: string, parties: Party[]): SpokenDraft {
  const { best, candidates } = matchParties(text, parties);
  const party = best ? parties.find((p) => p.id === best) : undefined;
  const kinds = new Set(candidates.map((id) => parties.find((p) => p.id === id)?.kind));
  const kind = party?.kind ?? (kinds.size === 1 ? ([...kinds][0] ?? null) : null);
  return { type: spokenType(text, kind), amount: spokenAmount(text), partyId: best, candidates };
}
