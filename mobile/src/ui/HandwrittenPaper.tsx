import { memo, useMemo, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { formatDateNumeric } from '../lib/dates';
import { shareImage, sharePdf } from '../lib/files';
import type { Printed } from '../lib/autoTotals';
import { formSvg, handwrittenHtml, PAPER, paperHeight, pdfPage, PDF_FONTS, printedSvg, ROWS, strokePath, svgDocument, type FormFonts, type Stroke } from '../lib/handwritten';
import { formatNumber } from '../lib/money';
import type { ISODate } from '../lib/types';
import { font, radius } from './theme';

export type PaperRef = ComponentRef<typeof View>;

const PHONE_FONTS = { regular: font.regular, bold: font.bold, boldWeight: false };

/** Worked-out amounts are written like a shop writes them: "1.250", "12,50". */
const printedLayer = (p: Printed | undefined, fonts: FormFonts, rows: number) => (p ? printedSvg(p, { fonts, rows, format: (k) => formatNumber(k) }) : '');

const InkLayer = memo(function InkLayer({ strokes, w, h, ph }: { strokes: Stroke[]; w: number; h: number; ph: number }) {
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${PAPER.w} ${ph}`} style={StyleSheet.absoluteFill} pointerEvents="none">
      {strokes.map((s, i) => (
        <Path key={i} d={strokePath(s.points)} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
});

/**
 * The printed receipt form with its ink, `width` wide. Used live under the pen, for the archive
 * thumbnails and full views, and as the source of the picture (captured through `ref`).
 * `children` go on top (the touch layer while writing).
 */
export function HandwrittenPaper({ ref, ...props }: {
  shop: string[];
  date: ISODate;
  strokes: Stroke[];
  rows?: number;
  /** Tutar and TOPLAM worked out by the phone, printed under the ink. */
  printed?: Printed;
  width: number;
  ref?: RefObject<PaperRef | null>;
  children?: ReactNode;
  shadow?: string;
}) {
  const { shop, date, width: w } = props;
  const rows = props.rows ?? ROWS;
  const ph = paperHeight(rows);
  const h = (w * ph) / PAPER.w;
  const form = useMemo(() => svgDocument(formSvg({ shop, date: formatDateNumeric(date), fonts: PHONE_FONTS, rows }), rows), [shop, date, rows]);
  const printedInner = printedLayer(props.printed, PHONE_FONTS, rows);
  const printed = useMemo(() => (printedInner ? svgDocument(printedInner, rows) : ''), [printedInner, rows]);
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.paper, { width: w, height: h, borderRadius: w > 200 ? radius.sm / 2 : 2 }, props.shadow ? { elevation: 4, shadowColor: props.shadow } : null]}
    >
      <SvgXml xml={form} width={w} height={h} />
      {printed !== '' && <SvgXml xml={printed} width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none" />}
      <InkLayer strokes={props.strokes} w={w} h={h} ph={ph} />
      {props.children}
    </View>
  );
}

/** File name WhatsApp shows: "Fis-2026-12-05-1432". */
export function handwrittenFileName(date: ISODate, at = new Date()): string {
  return `Fis-${date}-${String(at.getHours()).padStart(2, '0')}${String(at.getMinutes()).padStart(2, '0')}`;
}

/** Opens the share sheet with the receipt as a PDF (drawn from the strokes) or a picture of `paper`. */
export async function sendHandwritten(
  how: 'pdf' | 'resim',
  r: { shop: string[]; date: ISODate; strokes: Stroke[]; rows?: number; printed?: Printed },
  paper: RefObject<PaperRef | null>,
  name: string,
): Promise<boolean> {
  if (how === 'pdf') {
    const rows = r.rows ?? ROWS;
    const form = formSvg({ shop: r.shop, date: formatDateNumeric(r.date), fonts: PDF_FONTS, rows }) + printedLayer(r.printed, PDF_FONTS, rows);
    return sharePdf(handwrittenHtml(form, r.strokes, rows), name, pdfPage(rows), 'Fişi gönder');
  }
  const tmp = await captureRef(paper, { format: 'png', quality: 1, result: 'tmpfile', width: PAPER.w * 3, height: Math.round(paperHeight(r.rows) * 3) });
  return shareImage(tmp, name, 'Fişi gönder');
}

const styles = StyleSheet.create({
  paper: { backgroundColor: '#fff', overflow: 'hidden', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
});
