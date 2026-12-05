import { describe, expect, it } from 'vitest';
import { addPoint, addStroke, decodeInk, encodeInk, formLayout, formSvg, handwrittenHtml, INKS, inkSvg, MAX_ROWS, PAPER, paperHeight, pdfPage, PDF_FONTS, PEN_WIDTHS, pushInk, redoInk, ROWS, startHistory, strokePath, strokesTouched, undoInk } from './handwritten';

describe('strokePath', () => {
  it('draws a dot for a tap and a line for two points', () => {
    expect(strokePath([10, 20])).toBe('M10 20l0.01 0');
    expect(strokePath([10, 20, 30, 40])).toBe('M10 20L30 40');
    expect(strokePath([])).toBe('');
  });

  it('curves through longer strokes and ends on the last point', () => {
    const d = strokePath([0, 0, 10, 0, 20, 10, 30, 10]);
    expect(d.startsWith('M0 0Q10 0 15 5Q20 10 25 10')).toBe(true);
    expect(d.endsWith('L30 10')).toBe(true);
  });
});

describe('addPoint', () => {
  it('skips points that barely moved', () => {
    const pts: number[] = [];
    expect(addPoint(pts, 5, 5)).toBe(true);
    expect(addPoint(pts, 5.3, 5.2)).toBe(false);
    expect(addPoint(pts, 7, 5)).toBe(true);
    expect(pts).toEqual([5, 5, 7, 5]);
  });
});

describe('formSvg', () => {
  it('prints the shop, the date and the columns, and escapes text', () => {
    const svg = formSvg({ shop: ['Ali & Oğulları <Hırdavat>', 'Çarşı Cd. 5'], date: '05.12.2026', fonts: PDF_FONTS });
    expect(svg).toContain('Ali &amp; Oğulları &lt;Hırdavat&gt;');
    expect(svg).toContain('05.12.2026');
    for (const h of ['Miktar', 'Malın cinsi', 'Birim fiyatı', 'Tutarı', 'TOPLAM', 'Sayın']) expect(svg).toContain(h);
    expect(svg).toContain('mali değeri yoktur');
  });
});

describe('handwrittenHtml', () => {
  it('puts the form and the ink on one A5 page', () => {
    const html = handwrittenHtml('<rect/>', [{ color: '#1b2f8f', width: 2.2, points: [1, 2, 3, 4] }]);
    expect(html).toContain('width="148mm" height="209mm"');
    expect(html).toContain('<path d="M1 2L3 4"');
    expect(inkSvg([])).toBe('');
  });
});

describe('encodeInk / decodeInk', () => {
  const blue = '#1b2f8f';
  const black = '#16181d';

  it('round-trips strokes to within a quarter point, keeping the ink', () => {
    const strokes = [
      { color: blue, width: 2.2, points: [10.3, 20.7, 11.1, 21.9, 40.2, 22.05, 419.9, 594.9] },
      { color: black, width: 2.2, points: [0, 0] },
    ];
    const back = decodeInk(encodeInk(strokes));
    expect(back.map((s) => s.color)).toEqual([blue, black]);
    back.forEach((s, i) => {
      expect(s.width).toBe(2.2);
      expect(s.points).toHaveLength(strokes[i].points.length);
      s.points.forEach((v, j) => expect(Math.abs(v - strokes[i].points[j])).toBeLessThanOrEqual(0.25));
    });
  });

  it('keeps nothing as nothing', () => {
    expect(encodeInk([])).toBe('1:');
    expect(decodeInk('1:')).toEqual([]);
    expect(decodeInk('')).toEqual([]);
  });

  it('spends about two characters per point on ordinary writing', () => {
    const points: number[] = [];
    for (let i = 0; i < 200; i++) points.push(100 + i * 1.3, 300 + Math.sin(i / 5) * 8);
    const s = encodeInk([{ color: blue, width: 2.2, points }]);
    expect(s.length).toBeLessThan(200 * 2.2);
  });
});

describe('ink widths and colours in storage', () => {
  it('keeps red ink and thick strokes through encode/decode', () => {
    const strokes = [
      { color: INKS.kirmizi, width: PEN_WIDTHS.kalin, points: [10, 10, 20, 10] },
      { color: INKS.siyah, width: PEN_WIDTHS.ince, points: [5, 5, 6, 6] },
    ];
    const back = decodeInk(encodeInk(strokes));
    expect(back.map((s) => [s.color, s.width])).toEqual([
      [INKS.kirmizi, PEN_WIDTHS.kalin],
      [INKS.siyah, PEN_WIDTHS.ince],
    ]);
  });

  it('reads receipts stored before widths existed as thin', () => {
    expect(decodeInk('1:b!a.!a.11')[0].width).toBe(PEN_WIDTHS.ince);
  });
});

describe('ink history', () => {
  const a = { color: INKS.mavi, width: 2.2, points: [1, 1] };
  const b = { color: INKS.mavi, width: 2.2, points: [2, 2] };

  const pg = (...strokes: (typeof a)[]) => ({ strokes, rows: ROWS });

  it('undoes and redoes, and a new action drops the redo trail', () => {
    let h = startHistory();
    h = pushInk(h, pg(a));
    h = pushInk(h, pg(a, b));
    h = undoInk(h);
    expect(h.now).toEqual(pg(a));
    h = redoInk(h);
    expect(h.now).toEqual(pg(a, b));
    h = undoInk(undoInk(h));
    expect(h.now).toEqual(pg());
    expect(undoInk(h)).toBe(h); // nothing left to undo
    h = pushInk(h, pg(b));
    expect(h.future).toEqual([]);
    expect(redoInk(h)).toBe(h);
  });
});

describe('long receipts', () => {
  const L8 = formLayout(ROWS);
  const at = (y: number) => ({ color: INKS.mavi, width: 2.2, points: [100, y - 4, 110, y + 4] });

  it('adds 8 rows when the last row is written in, and moves TOPLAM and the signature down with the box', () => {
    const total = at(L8.totalTop + 20);
    const row1 = at(L8.bodyTop + 10);
    const last = at(L8.totalTop - 10);
    const p = addStroke({ strokes: [row1, total], rows: ROWS }, last);
    expect(p.rows).toBe(16);
    expect(p.strokes[0]).toBe(row1);
    expect(p.strokes[1].points[1]).toBe(total.points[1] + 8 * L8.rowH);
    expect(p.strokes[2]).toBe(last);
    expect(paperHeight(16)).toBe(PAPER.h + 8 * L8.rowH);
    expect(formLayout(16).totalTop).toBe(L8.totalTop + 8 * L8.rowH);
  });

  it('does not grow for other rows, and stops at the most rows', () => {
    expect(addStroke({ strokes: [], rows: ROWS }, at(L8.bodyTop + 10)).rows).toBe(ROWS);
    expect(addStroke({ strokes: [], rows: ROWS }, at(L8.totalTop + 20)).rows).toBe(ROWS);
    expect(addStroke({ strokes: [], rows: MAX_ROWS }, at(formLayout(MAX_ROWS).totalTop - 10)).rows).toBe(MAX_ROWS);
  });

  it('draws the longer form and a PDF page as long as it', () => {
    const svg = formSvg({ shop: ['X'], date: '05.12.2026', fonts: PDF_FONTS, rows: 16 });
    expect(svg).toContain(`height="${paperHeight(16)}"`);
    expect(svg).toContain('>9</text>');
    expect(pdfPage(16)).toEqual({ width: PAPER.w, height: Math.round(paperHeight(16)) });
    const html = handwrittenHtml(svg, [], 16);
    expect(html).toContain('@page{size:148mm 315.8mm;margin:0}');
    expect(handwrittenHtml(formSvg({ shop: ['X'], date: '05.12.2026', fonts: PDF_FONTS }), [])).toContain('@page{size:148mm 209mm;margin:0}');
  });
});

describe('strokesTouched (the eraser)', () => {
  const across = { color: INKS.mavi, width: 2.2, points: [0, 100, 200, 100] };
  const below = { color: INKS.mavi, width: 2.2, points: [0, 140, 200, 140] };
  const dot = { color: INKS.mavi, width: 2.2, points: [300, 300] };

  it('hits a stroke the eraser crosses, even on a fast swipe between samples', () => {
    expect(strokesTouched([across, below], 100, 60, 100, 120, 8)).toEqual([0]);
  });

  it('leaves the next row alone', () => {
    expect(strokesTouched([across, below], 50, 106, 150, 106, 8)).toEqual([0]);
    expect(strokesTouched([across, below], 50, 120, 150, 120, 8)).toEqual([]);
  });

  it('hits a single dot', () => {
    expect(strokesTouched([dot], 305, 300, 305, 300, 8)).toEqual([0]);
  });
});
