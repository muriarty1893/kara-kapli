import { memo, useMemo, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, SvgXml } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import { formatDateNumeric } from '../lib/dates';
import { shareImage, sharePdf } from '../lib/files';
import { formSvg, handwrittenHtml, PAPER, PDF_FONTS, strokePath, svgDocument, type Stroke } from '../lib/handwritten';
import type { ISODate } from '../lib/types';
import { font, radius } from './theme';

export type PaperRef = ComponentRef<typeof View>;

const PHONE_FONTS = { regular: font.regular, bold: font.bold, boldWeight: false };

const InkLayer = memo(function InkLayer({ strokes, w, h }: { strokes: Stroke[]; w: number; h: number }) {
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${PAPER.w} ${PAPER.h}`} style={StyleSheet.absoluteFill} pointerEvents="none">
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
export function HandwrittenPaper({ ref, ...props }: { shop: string[]; date: ISODate; strokes: Stroke[]; width: number; ref?: RefObject<PaperRef | null>; children?: ReactNode; shadow?: string }) {
  const { shop, date, width: w } = props;
  const h = (w * PAPER.h) / PAPER.w;
  const form = useMemo(() => svgDocument(formSvg({ shop, date: formatDateNumeric(date), fonts: PHONE_FONTS })), [shop, date]);
  return (
    <View
      ref={ref}
      collapsable={false}
      style={[styles.paper, { width: w, height: h, borderRadius: w > 200 ? radius.sm / 2 : 2 }, props.shadow ? { elevation: 4, shadowColor: props.shadow } : null]}
    >
      <SvgXml xml={form} width={w} height={h} />
      <InkLayer strokes={props.strokes} w={w} h={h} />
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
  r: { shop: string[]; date: ISODate; strokes: Stroke[] },
  paper: RefObject<PaperRef | null>,
  name: string,
): Promise<boolean> {
  if (how === 'pdf') {
    return sharePdf(handwrittenHtml(formSvg({ shop: r.shop, date: formatDateNumeric(r.date), fonts: PDF_FONTS }), r.strokes), name, 'a5', 'Fişi gönder');
  }
  const tmp = await captureRef(paper, { format: 'png', quality: 1, result: 'tmpfile', width: PAPER.w * 3, height: PAPER.h * 3 });
  return shareImage(tmp, name, 'Fişi gönder');
}

const styles = StyleSheet.create({
  paper: { backgroundColor: '#fff', overflow: 'hidden', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
});
