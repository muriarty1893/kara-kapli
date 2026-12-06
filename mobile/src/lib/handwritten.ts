/**
 * The handwritten receipt ("elle fiş"): a printed blank form he fills in with a finger or a pen,
 * like the paper receipt book, then sends as a PDF or a picture.
 *
 * Everything is drawn in A5 points (420 × 595), so the form on the phone, the picture and the
 * PDF page are the same drawing at different sizes. Ink is kept as strokes of points in that space.
 */
import { NOT_A_TAX_DOCUMENT } from './documents';

export const PAPER = { w: 420, h: 595 } as const;

/** One finger-down-to-finger-up line: [x0, y0, x1, y1, …] in paper points. */
export interface Stroke {
  color: string;
  width: number;
  points: number[];
}

export const INKS = { mavi: '#1b2f8f', siyah: '#16181d', kirmizi: '#c0262d' } as const;
export type Ink = keyof typeof INKS;
/** Ballpoint and marker. Thin is the width every receipt had before there was a choice. */
export const PEN_WIDTHS = { ince: 2.2, kalin: 4 } as const;
export type PenWidth = keyof typeof PEN_WIDTHS;

const M = 18; // page margin
const RIGHT = PAPER.w - M;
/** Table columns, left to right: Miktar | Malın cinsi | Birim fiyatı | Tutarı. */
const COLS = [M, M + 58, RIGHT - 150, RIGHT - 78, RIGHT];
const TABLE_TOP = 168;
const HEAD_H = 22;
const ROW_H = 38;
/** Rows on a fresh form, and how many more appear each time the last one is written in. */
export const ROWS = 8;
/** Enough for any shop's longest receipt; the page stops growing here. */
export const MAX_ROWS = 64;
const tableBottom = (rows: number) => TABLE_TOP + HEAD_H + rows * ROW_H;

/** The page height for a form with `rows` rows: A5 for the usual 8, longer for long receipts. */
export const paperHeight = (rows = ROWS) => PAPER.h + (rows - ROWS) * ROW_H;

/** Where each field of the form is, for reading the handwriting back (see inkRead.ts). */
export function formLayout(rows = ROWS) {
  return {
    margin: M,
    right: RIGHT,
    /** The "Sayın ……" line: its writing band. */
    nameTop: 104,
    nameLeft: M + 30,
    cols: COLS,
    /** First body row starts here; each row is rowH tall. */
    bodyTop: TABLE_TOP + HEAD_H,
    rowH: ROW_H,
    rows,
    /** The TOPLAM box sits under the last two columns; the amount goes in its right half. */
    totalTop: tableBottom(rows),
    totalH: 40,
  };
}
export type FormLayout = ReturnType<typeof formLayout>;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => Math.round(v * 10) / 10;

/** On the phone the bold face is its own font file; in the PDF it is the same family made bold. */
export interface FormFonts {
  regular: string;
  bold: string;
  boldWeight: boolean;
}

export const PDF_FONTS: FormFonts = { regular: 'Roboto, Arial, sans-serif', bold: 'Roboto, Arial, sans-serif', boldWeight: true };

/**
 * The printed form, without ink, as SVG elements (no <svg> wrapper).
 * `shop`: header lines, the first being the shop's name. `date`: already formatted ("05.12.2026").
 */
export function formSvg(opts: { shop: string[]; date: string; fonts: FormFonts; rows?: number }): string {
  const { regular, bold, boldWeight } = opts.fonts;
  const rows = opts.rows ?? ROWS;
  const H = paperHeight(rows);
  const TABLE_BOTTOM = tableBottom(rows);
  const text = (x: number, y: number, s: string, size: number, o: { bold?: boolean; anchor?: 'start' | 'middle' | 'end'; fill?: string } = {}) =>
    `<text x="${n(x)}" y="${n(y)}" font-family="${esc(o.bold ? bold : regular)}"${o.bold && boldWeight ? ' font-weight="bold"' : ''} font-size="${size}" fill="${o.fill ?? '#15171c'}" text-anchor="${o.anchor ?? 'start'}">${esc(s)}</text>`;
  const line = (x1: number, y1: number, x2: number, y2: number, o: { w?: number; c?: string } = {}) =>
    `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${o.c ?? '#15171c'}" stroke-width="${o.w ?? 0.8}"/>`;
  const guide = '#b9c0cc';
  const out: string[] = [`<rect x="0" y="0" width="${PAPER.w}" height="${H}" fill="#ffffff"/>`];

  // Shop block, top left; the title, number and date top right.
  const [name, ...rest] = opts.shop;
  if (name) out.push(text(M, 38, name.length > 30 ? `${name.slice(0, 29)}…` : name, 16, { bold: true }));
  rest.slice(0, 3).forEach((l, i) => out.push(text(M, 54 + i * 12, l.length > 52 ? `${l.slice(0, 51)}…` : l, 8.5, { fill: '#4a505c' })));
  out.push(text(RIGHT, 38, 'FİŞ', 20, { bold: true, anchor: 'end' }));
  out.push(text(RIGHT - 104, 62, 'No:', 9, { fill: '#4a505c' }), line(RIGHT - 84, 64, RIGHT, 64, { c: guide }));
  out.push(text(RIGHT - 104, 82, 'Tarih:', 9, { fill: '#4a505c' }), text(RIGHT, 82, opts.date, 10.5, { bold: true, anchor: 'end' }));
  out.push(line(M, 100, RIGHT, 100, { w: 1.4 }));

  // Who it is for: a long writing line.
  out.push(text(M, 140, 'Sayın', 10, { bold: true }), line(M + 38, 142, RIGHT, 142, { c: guide }));

  // The table: heading band, ruled rows, column rules.
  out.push(`<rect x="${M}" y="${TABLE_TOP}" width="${RIGHT - M}" height="${HEAD_H}" fill="#eef0f4"/>`);
  const heads = ['Miktar', 'Malın cinsi', 'Birim fiyatı', 'Tutarı'];
  heads.forEach((h, i) => out.push(text((COLS[i] + COLS[i + 1]) / 2, TABLE_TOP + 15, h, 9, { bold: true, anchor: 'middle' })));
  for (let r = 1; r < rows; r++) {
    const y = TABLE_TOP + HEAD_H + r * ROW_H;
    out.push(line(M, y, RIGHT, y, { c: guide, w: 0.7 }));
    // Row numbers in the margin of long receipts, so "the 17th line" can be found.
    if (rows > ROWS && r % ROWS === 0) out.push(text(M - 3, y + 13, String(r + 1), 6.5, { anchor: 'end', fill: '#9aa1ad' }));
  }
  out.push(`<rect x="${M}" y="${TABLE_TOP}" width="${RIGHT - M}" height="${TABLE_BOTTOM - TABLE_TOP}" fill="none" stroke="#15171c" stroke-width="1"/>`);
  out.push(line(M, TABLE_TOP + HEAD_H, RIGHT, TABLE_TOP + HEAD_H, { w: 1 }));
  COLS.slice(1, -1).forEach((x) => out.push(line(x, TABLE_TOP, x, TABLE_BOTTOM, { w: 0.8 })));

  // Total box under the last two columns, signature on the left.
  const totY = TABLE_BOTTOM;
  out.push(`<rect x="${COLS[2]}" y="${totY}" width="${RIGHT - COLS[2]}" height="40" fill="none" stroke="#15171c" stroke-width="1.4"/>`);
  out.push(line(COLS[3], totY, COLS[3], totY + 40, { w: 0.8 }));
  out.push(text((COLS[2] + COLS[3]) / 2, totY + 25, 'TOPLAM', 11, { bold: true, anchor: 'middle' }));
  out.push(text(M, totY + 30, 'İmza', 9, { fill: '#4a505c' }), line(M + 30, totY + 32, COLS[2] - 24, totY + 32, { c: guide }));

  out.push(text(PAPER.w / 2, H - 14, NOT_A_TAX_DOCUMENT, 7.5, { anchor: 'middle', fill: '#6b7280' }));
  return out.join('');
}

/**
 * Worked-out line totals and TOPLAM (autoTotals.ts) as printed text, right-aligned in their cells.
 * `amounts` is by row number, in kuruş; `format` writes an amount ("1.250", "12,50").
 */
export function printedSvg(p: { amounts: Record<string, number>; total: number | null }, opts: { fonts: FormFonts; rows?: number; format: (k: number) => string }): string {
  const { regular, bold, boldWeight } = opts.fonts;
  const rows = opts.rows ?? ROWS;
  const text = (y: number, s: string, size: number, b: boolean) =>
    `<text x="${n(RIGHT - 6)}" y="${n(y)}" font-family="${esc(b ? bold : regular)}"${b && boldWeight ? ' font-weight="bold"' : ''} font-size="${size}" fill="#15171c" text-anchor="end">${esc(s)}</text>`;
  const out: string[] = [];
  for (const [row, k] of Object.entries(p.amounts)) {
    const r = Number(row);
    if (Number.isInteger(r) && r >= 0 && r < rows) out.push(text(TABLE_TOP + HEAD_H + r * ROW_H + ROW_H * 0.64, opts.format(k), 12, false));
  }
  if (p.total !== null) out.push(text(tableBottom(rows) + 26, opts.format(p.total), 13, true));
  return out.join('');
}

/** A smooth path through the points (midpoint quadratic curves); a single tap draws a dot. */
export function strokePath(points: number[]): string {
  if (points.length < 2) return '';
  const x0 = n(points[0]);
  const y0 = n(points[1]);
  if (points.length < 6) {
    if (points.length < 4) return `M${x0} ${y0}l0.01 0`;
    return `M${x0} ${y0}L${n(points[2])} ${n(points[3])}`;
  }
  let d = `M${x0} ${y0}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    const mx = (points[i] + points[i + 2]) / 2;
    const my = (points[i + 1] + points[i + 3]) / 2;
    d += `Q${n(points[i])} ${n(points[i + 1])} ${n(mx)} ${n(my)}`;
  }
  return `${d}L${n(points[points.length - 2])} ${n(points[points.length - 1])}`;
}

export function inkSvg(strokes: Stroke[]): string {
  return strokes
    .map((s) => `<path d="${strokePath(s.points)}" fill="none" stroke="${esc(s.color)}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('');
}

export function svgDocument(inner: string, rows = ROWS): string {
  const h = paperHeight(rows);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAPER.w} ${h}" width="${PAPER.w}" height="${h}">${inner}</svg>`;
}

/** The PDF page in points: A5, or A5's width and as long as the form for a long receipt. */
export const pdfPage = (rows = ROWS) => ({ width: PAPER.w, height: Math.round(paperHeight(rows)) });

/** The filled form as a one-page PDF document: A5, longer for a long receipt. */
export function handwrittenHtml(form: string, strokes: Stroke[], rows = ROWS): string {
  const h = paperHeight(rows);
  const mm = Math.round(((209 * h) / PAPER.h) * 10) / 10;
  const svg = svgDocument(form + inkSvg(strokes), rows).replace(`width="${PAPER.w}" height="${h}"`, `width="148mm" height="${mm}mm"`);
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><style>@page{size:148mm ${mm}mm;margin:0}html,body{margin:0;padding:0}svg{display:block}</style></head><body>${svg}</body></html>`;
}

/** Skips points closer than `min` to the last one kept, so a slow finger does not pile up thousands. */
export function addPoint(points: number[], x: number, y: number, min = 0.8): boolean {
  const len = points.length;
  if (len >= 2 && Math.abs(points[len - 2] - x) < min && Math.abs(points[len - 1] - y) < min) return false;
  points.push(x, y);
  return true;
}

/*
 * Stored ink. A filled receipt has thousands of points; as JSON numbers that is tens of KB per
 * receipt, all of it loaded at start-up and copied into Android's 25 MB auto-backup. So points are
 * kept in half-point steps, each stroke as a start and then small moves, one character per move
 * coordinate when it fits: "1:" then strokes separated by spaces, each opening with its ink letter.
 */
const STEP = 2; // units per point: half-point precision
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_';
const SPAN = 31; // DIGITS covers -31..31; anything bigger is written out as !<base36>.
// Ink letter per stroke: lower case thin, upper case thick.
const INK_CODE: Record<string, string> = { [INKS.mavi]: 'b', [INKS.siyah]: 'k', [INKS.kirmizi]: 'r' };
const CODE_INK: Record<string, string> = { b: INKS.mavi, k: INKS.siyah, r: INKS.kirmizi };

const putNum = (v: number) => (v >= -SPAN && v <= SPAN ? DIGITS[v + SPAN] : `!${v.toString(36)}.`);

export function encodeInk(strokes: Stroke[]): string {
  const parts = strokes.map((s) => {
    const letter = INK_CODE[s.color] ?? 'b';
    let out = s.width > (PEN_WIDTHS.ince + PEN_WIDTHS.kalin) / 2 ? letter.toUpperCase() : letter;
    let px = 0;
    let py = 0;
    for (let i = 0; i + 1 < s.points.length; i += 2) {
      const x = Math.round(s.points[i] * STEP);
      const y = Math.round(s.points[i + 1] * STEP);
      out += i === 0 ? `!${x.toString(36)}.!${y.toString(36)}.` : putNum(x - px) + putNum(y - py);
      px = x;
      py = y;
    }
    return out;
  });
  return `1:${parts.join(' ')}`;
}

export function decodeInk(text: string): Stroke[] {
  const body = text.startsWith('1:') ? text.slice(2) : '';
  if (!body) return [];
  return body.split(' ').map((part) => {
    const color = CODE_INK[part[0].toLowerCase()] ?? INKS.mavi;
    const width = part[0] === part[0].toUpperCase() ? PEN_WIDTHS.kalin : PEN_WIDTHS.ince;
    const nums: number[] = [];
    for (let i = 1; i < part.length; ) {
      if (part[i] === '!') {
        const end = part.indexOf('.', i);
        nums.push(parseInt(part.slice(i + 1, end), 36));
        i = end + 1;
      } else {
        nums.push(DIGITS.indexOf(part[i]) - SPAN);
        i++;
      }
    }
    const points: number[] = [];
    let x = 0;
    let y = 0;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      x = i === 0 ? nums[0] : x + nums[i];
      y = i === 0 ? nums[1] : y + nums[i + 1];
      points.push(x / STEP, y / STEP);
    }
    return { color, width, points };
  });
}

/* ── Undo and redo ─────────────────────────────────────────
 * Each step is a whole page of strokes. Pages share their stroke objects, so a step costs one array.
 */
/** A page being written: its ink and how many rows its table has by now. */
export interface Page {
  strokes: Stroke[];
  rows: number;
}

export interface InkHistory {
  past: Page[];
  now: Page;
  future: Page[];
}
const HISTORY_MAX = 300;

export const startHistory = (now: Page = { strokes: [], rows: ROWS }): InkHistory => ({ past: [], now, future: [] });

/** A new action (a stroke, an eraser sweep): it can be undone, and the redo trail is gone. */
export const pushInk = (h: InkHistory, next: Page): InkHistory => ({ past: [...h.past, h.now].slice(-HISTORY_MAX), now: next, future: [] });

function middleY(points: number[]): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 1; i < points.length; i += 2) {
    lo = Math.min(lo, points[i]);
    hi = Math.max(hi, points[i]);
  }
  return (lo + hi) / 2;
}

/**
 * Adds a stroke. Writing in the last row of the table makes room: ROWS more empty rows appear
 * under it, and whatever was already written below the table (TOPLAM, the signature) moves down
 * with the total box, so it stays where it was written.
 */
export function addStroke(page: Page, stroke: Stroke): Page {
  const strokes = [...page.strokes, stroke];
  const bottom = tableBottom(page.rows);
  const y = middleY(stroke.points);
  if (page.rows >= MAX_ROWS || y < bottom - ROW_H || y >= bottom) return { strokes, rows: page.rows };
  const more = Math.min(ROWS, MAX_ROWS - page.rows);
  const down = more * ROW_H;
  const moved = page.strokes.map((s) =>
    middleY(s.points) >= bottom ? { ...s, points: s.points.map((v, i) => (i % 2 === 1 ? v + down : v)) } : s,
  );
  return { strokes: [...moved, stroke], rows: page.rows + more };
}

export const undoInk = (h: InkHistory): InkHistory =>
  h.past.length === 0 ? h : { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] };

export const redoInk = (h: InkHistory): InkHistory => (h.future.length === 0 ? h : { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) });

/* ── Eraser ────────────────────────────────────────────── */

function pointSegDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segSegDist(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): number {
  const cross = (ox: number, oy: number, px: number, py: number, qx: number, qy: number) => (px - ox) * (qy - oy) - (py - oy) * (qx - ox);
  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(pointSegDist(ax, ay, cx, cy, dx, dy), pointSegDist(bx, by, cx, cy, dx, dy), pointSegDist(cx, cy, ax, ay, bx, by), pointSegDist(dx, dy, ax, ay, bx, by));
}

/**
 * Which strokes the eraser touches moving from (ax, ay) to (bx, by) with reach `r` (paper points).
 * The whole path between two finger samples counts, so a quick swipe misses nothing in between.
 */
export function strokesTouched(strokes: Stroke[], ax: number, ay: number, bx: number, by: number, r: number): number[] {
  const hit: number[] = [];
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minY = Math.min(ay, by);
  const maxY = Math.max(ay, by);
  strokes.forEach((s, i) => {
    const reach = r + s.width / 2;
    const p = s.points;
    for (let j = 0; j + 1 < p.length; j += 2) {
      const x1 = p[j];
      const y1 = p[j + 1];
      const x2 = j + 3 < p.length ? p[j + 2] : x1;
      const y2 = j + 3 < p.length ? p[j + 3] : y1;
      // Cheap box test before the exact distance.
      if (Math.max(x1, x2) < minX - reach || Math.min(x1, x2) > maxX + reach || Math.max(y1, y2) < minY - reach || Math.min(y1, y2) > maxY + reach) continue;
      if (segSegDist(ax, ay, bx, by, x1, y1, x2, y2) <= reach) {
        hit.push(i);
        return;
      }
    }
  });
  return hit;
}
