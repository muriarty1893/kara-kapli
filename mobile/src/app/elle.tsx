import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { shopLines } from '../lib/documents';
import {
  addPoint,
  encodeInk,
  INKS,
  PAPER,
  PEN_WIDTHS,
  pushInk,
  redoInk,
  startHistory,
  strokePath,
  strokesTouched,
  undoInk,
  type Ink,
  type InkHistory,
  type PenWidth,
  type Stroke,
} from '../lib/handwritten';
import { saveHandwritten, useLedger } from '../lib/store';
import { Btn, Icon, IconBtn, TopBar } from '../ui/components';
import { confirmDialog, toast } from '../ui/feedback';
import { handwrittenFileName, HandwrittenPaper, sendHandwritten, type PaperRef } from '../ui/HandwrittenPaper';
import { Screen } from '../ui/shell';
import { space, useTheme } from '../ui/theme';

/** How far around the finger the eraser reaches, in paper points (a row is 38). */
const ERASER_R = 8;

// The page in progress, its undo steps and the pen outlive the screen, so stepping out to answer
// the phone loses nothing. The eraser is not kept: back on the page, the finger writes again.
let draft: InkHistory = startHistory([]);
let draftInk: Ink = 'mavi';
let draftWidth: PenWidth = 'ince';
/** Once sent, the page is in the archive under this id; sending again after more writing updates it. */
let sent: { id: string; ink: string } | null = null;
let hintShown = false;
const keepDraft = (h: InkHistory) => (draft = h);
const keepInk = (i: Ink) => (draftInk = i);
const keepWidth = (w: PenWidth) => (draftWidth = w);
const keepSent = (v: typeof sent) => (sent = v);
const markHintShown = () => (hintShown = true);

type Tool = Ink | 'silgi';
const INK_LABEL: Record<Ink, string> = { mavi: 'Mavi', siyah: 'Siyah', kirmizi: 'Kırmızı' };

/** One choice in the pen/eraser group: a round button, ringed when chosen. */
function ToolDot(props: { tool: Tool; on: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const eraser = props.tool === 'silgi';
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: props.on }}
      accessibilityLabel={eraser ? 'Silgi: dokunduğunuz çizgiyi siler' : `${INK_LABEL[props.tool as Ink]} kalem`}
      hitSlop={4}
      style={[styles.ring, { borderColor: props.on ? c.cobaltInk : 'transparent' }]}
    >
      {eraser ? (
        <View style={[styles.dot, styles.eraser, { backgroundColor: props.on ? c.cobaltTint : c.plate, borderColor: c.ruleStrong }]}>
          <Icon name="eraser" size={20} color={c.ink} />
        </View>
      ) : (
        <View style={[styles.dot, { backgroundColor: INKS[props.tool as Ink], borderColor: c.ruleStrong }]} />
      )}
    </Pressable>
  );
}

/** Thin or thick: a sample of the line itself, with its name under it. */
function WidthChoice(props: { width: PenWidth; on: boolean; onPress: () => void }) {
  const { c, type } = useTheme();
  const label = props.width === 'ince' ? 'İnce' : 'Kalın';
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: props.on }}
      accessibilityLabel={`${label} kalem`}
      style={[styles.width, { borderColor: props.on ? c.cobaltInk : c.rule, backgroundColor: props.on ? c.cobaltTint : 'transparent' }]}
    >
      <View style={{ width: 26, height: props.width === 'ince' ? 2 : 5, borderRadius: 3, backgroundColor: c.ink }} />
      <Text style={[type.bodySmall, { color: c.ink, fontSize: 13, lineHeight: 16 }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A blank receipt to fill in by hand, like the paper receipt book: shop, date and columns are
 * printed, he writes with a finger or a pen, then sends it as a PDF or a picture.
 */
export default function HandwrittenReceipt() {
  const L = useLedger();
  const { c } = useTheme();
  const [hist, setHist] = useState<InkHistory>(draft);
  const [ink, setInkState] = useState<Ink>(draftInk);
  const [width, setWidthState] = useState<PenWidth>(draftWidth);
  const [erasing, setErasing] = useState(false);
  const [live, setLive] = useState('');
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const paper = useRef<PaperRef>(null);
  const strokes = hist.now;

  useEffect(() => {
    if (draft.now.length === 0 && !hintShown) {
      markHintShown();
      toast('Kâğıda yazar gibi parmağınızla ya da kalemle yazın.');
    }
  }, []);

  const scale = box ? Math.min(box.w / PAPER.w, box.h / PAPER.h) : 0;
  const pw = PAPER.w * scale;

  const shop = useMemo(() => shopLines(L.settings.shop, L.settings.businessName), [L.settings.shop, L.settings.businessName]);

  const update = (h: InkHistory) => setHist(keepDraft(h));
  const pickInk = (i: Ink) => {
    setInkState(keepInk(i));
    setErasing(false);
  };
  const pickWidth = (w: PenWidth) => {
    setWidthState(keepWidth(w));
    setErasing(false);
  };

  // While writing: the stroke being drawn, mutated on every move and shown through `live`.
  const pen = useRef<number[] | null>(null);
  // While erasing: the page as it was when the finger went down, what the sweep has taken off so
  // far, and where the finger was; the whole sweep becomes one undo step when the finger lifts.
  const sweep = useRef<{ base: Stroke[]; gone: Set<number>; x: number; y: number } | null>(null);

  const at = (e: GestureResponderEvent) => [e.nativeEvent.locationX / scale, e.nativeEvent.locationY / scale] as const;

  const eraseTo = (x: number, y: number) => {
    const s = sweep.current;
    if (!s) return;
    const before = s.gone.size;
    for (const i of strokesTouched(s.base, s.x, s.y, x, y, ERASER_R)) s.gone.add(i);
    s.x = x;
    s.y = y;
    setCursor({ x, y });
    if (s.gone.size !== before) update({ ...hist, now: s.base.filter((_, i) => !s.gone.has(i)) });
  };

  const endTouch = (keep: boolean) => {
    const pts = pen.current;
    const s = sweep.current;
    pen.current = null;
    sweep.current = null;
    setLive('');
    setCursor(null);
    if (pts && keep && pts.length >= 2) {
      update(pushInk(hist, [...strokes, { color: INKS[ink], width: PEN_WIDTHS[width], points: pts }]));
    } else if (s && s.gone.size > 0) {
      const now = s.base.filter((_, i) => !s.gone.has(i));
      // The sweep showed its result as it went; record it as one step from the page it started on.
      update(keep ? pushInk({ ...hist, now: s.base }, now) : { ...hist, now: s.base });
    }
  };

  const touch = {
    onStartShouldSetResponder: () => scale > 0,
    onMoveShouldSetResponder: () => scale > 0,
    // Nothing (a scroll, a back swipe) takes the pen away mid-word.
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      const [x, y] = at(e);
      if (erasing) {
        sweep.current = { base: strokes, gone: new Set(), x, y };
        eraseTo(x, y);
        return;
      }
      const pts: number[] = [];
      addPoint(pts, x, y);
      pen.current = pts;
      setLive(strokePath(pts));
    },
    onResponderMove: (e: GestureResponderEvent) => {
      // A second finger (a palm, a pinch) neither writes nor erases.
      if (e.nativeEvent.touches.length > 1) return;
      const [x, y] = at(e);
      if (sweep.current) return eraseTo(x, y);
      const pts = pen.current;
      if (pts && addPoint(pts, x, y)) setLive(strokePath(pts));
    },
    onResponderRelease: () => endTouch(true),
    onResponderTerminate: () => endTouch(false),
  };

  const onBox = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width - 2 * space.s3;
    const h = e.nativeEvent.layout.height - 2 * space.s3;
    if (!box || Math.abs(box.w - w) > 1 || Math.abs(box.h - h) > 1) setBox({ w, h });
  };

  const clear = async () => {
    if (strokes.length === 0 && hist.past.length === 0) return;
    // A page that went out as it is sits in the archive: a fresh one needs no warning.
    const archived = sent !== null && sent.ink === encodeInk(strokes);
    if (!archived && strokes.length > 0) {
      const ok = await confirmDialog({
        title: 'Yeni fiş açılsın mı?',
        body: sent ? 'Gönderdikten sonra yazdıklarınız silinir. Gönderilen hali arşivde kalır.' : 'Bu fiş gönderilmedi, arşive girmez. Yazılanlar silinir.',
        confirm: 'Sil, yeni fiş',
        danger: true,
      });
      if (!ok) return;
    }
    keepSent(null);
    setErasing(false);
    // A new page: the old page's steps don't carry over.
    update(startHistory([]));
  };

  /** Files the page as it was sent; the same page sent again updates its archive copy. */
  const archive = async () => {
    const encoded = encodeInk(strokes);
    const prev = sent ? L.handwritten.find((h) => h.id === sent!.id) : undefined;
    const saved = await saveHandwritten({ id: prev?.id ?? '', createdAt: prev?.createdAt, date: L.today, shop, ink: encoded, sentAt: Date.now() });
    if (!sent) toast('Fiş, gönderilen fişlere kaydedildi.', { label: 'Gör', run: () => router.push('/fisler') });
    keepSent({ id: saved.id, ink: encoded });
  };

  const send = async (how: 'pdf' | 'resim') => {
    if (busy) return;
    if (strokes.length === 0) {
      toast('Fiş boş. Önce parmağınızla ya da kalemle yazın.');
      return;
    }
    setBusy(true);
    try {
      const ok = await sendHandwritten(how, { shop, date: L.today, strokes }, paper, handwrittenFileName(L.today));
      if (!ok) toast('Bu telefonda paylaşma açılamadı.');
      else await archive();
    } catch {
      toast(how === 'pdf' ? 'PDF hazırlanamadı. Tekrar deneyin.' : 'Resim hazırlanamadı. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  const canUndo = hist.past.length > 0;
  const canRedo = hist.future.length > 0;

  return (
    <Screen
      scroll={false}
      header={
        <TopBar
          title="Elle fiş"
          back
          right={<IconBtn icon="archive-outline" label="Gönderilen fişler" color={c.onCobalt} onPress={() => router.push('/fisler')} />}
        />
      }
      footer={
        <View style={{ flexDirection: 'row', gap: space.s3 }}>
          <Btn label="PDF gönder" icon="file-pdf-box" style={{ flex: 1 }} disabled={busy} onPress={() => void send('pdf')} />
          <Btn label="Resim gönder" icon="image-outline" variant="outline" style={{ flex: 1 }} disabled={busy} onPress={() => void send('resim')} />
        </View>
      }
    >
      <View style={[styles.tools, { borderBottomColor: c.rule }]}>
        <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel="Kalem ya da silgi">
          {(['mavi', 'siyah', 'kirmizi'] as const).map((i) => (
            <ToolDot key={i} tool={i} on={!erasing && ink === i} onPress={() => pickInk(i)} />
          ))}
          <ToolDot tool="silgi" on={erasing} onPress={() => setErasing(true)} />
          <View style={{ flex: 1 }} />
          <View style={[styles.row, { gap: space.s1 }]} accessibilityRole="radiogroup" accessibilityLabel="Kalem kalınlığı">
            <WidthChoice width="ince" on={width === 'ince'} onPress={() => pickWidth('ince')} />
            <WidthChoice width="kalin" on={width === 'kalin'} onPress={() => pickWidth('kalin')} />
          </View>
        </View>
        <View style={styles.row}>
          <IconBtn icon="undo-variant" label="Geri al" showLabel rippleLight color={canUndo ? c.cobaltInk : c.ink3} onPress={() => canUndo && update(undoInk(hist))} />
          <IconBtn icon="redo-variant" label="İleri al" showLabel rippleLight color={canRedo ? c.cobaltInk : c.ink3} onPress={() => canRedo && update(redoInk(hist))} />
          <View style={{ flex: 1 }} />
          <IconBtn icon="file-outline" label="Temizle" showLabel rippleLight color={strokes.length ? c.red : c.ink3} onPress={() => void clear()} />
        </View>
      </View>
      <View style={styles.desk} onLayout={onBox}>
        {box && (
          <HandwrittenPaper ref={paper} shop={shop} date={L.today} strokes={strokes} width={pw} shadow={c.shadow}>
            {/* The touch layer sits on top; the drawings under it never take the touch. */}
            <View style={StyleSheet.absoluteFill} {...touch}>
              {(live !== '' || cursor) && (
                <Svg width={pw} height={(pw * PAPER.h) / PAPER.w} viewBox={`0 0 ${PAPER.w} ${PAPER.h}`} pointerEvents="none">
                  {live !== '' && <Path d={live} fill="none" stroke={INKS[ink]} strokeWidth={PEN_WIDTHS[width]} strokeLinecap="round" strokeLinejoin="round" />}
                  {cursor && <Circle cx={cursor.x} cy={cursor.y} r={ERASER_R} fill="rgba(120,130,150,0.18)" stroke="#6b7280" strokeWidth={1} strokeDasharray="3 2" />}
                </Svg>
              )}
            </View>
          </HandwrittenPaper>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tools: { paddingHorizontal: space.s3, paddingVertical: space.s1, borderBottomWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  ring: { width: 48, height: 48, borderRadius: 24, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16, borderWidth: 1 },
  eraser: { alignItems: 'center', justifyContent: 'center' },
  width: { width: 56, height: 48, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', gap: 4 },
  desk: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.s3 },
});
