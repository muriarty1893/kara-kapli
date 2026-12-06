import { router } from 'expo-router';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { downloadModel, inkReaderAvailable, isModelReady, recognize } from '../../modules/ink-reader';
import { computePrinted, isEmptyPrinted, NOTHING_PRINTED, stillPrinted, toStored, type LivePrinted, type Printed, type ReadPieces } from '../lib/autoTotals';
import { shopLines } from '../lib/documents';
import {
  addPoint,
  addStroke,
  encodeInk,
  INKS,
  PAPER,
  paperHeight,
  PEN_WIDTHS,
  ROWS,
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
import { readAndBook } from '../lib/handwrittenReader';
import { saveHandwritten, updateSettings, useLedger } from '../lib/store';
import { Btn, Icon, IconBtn, TopBar, type IconName } from '../ui/components';
import { confirmDialog, toast } from '../ui/feedback';
import { handwrittenFileName, HandwrittenPaper, sendHandwritten, type PaperRef } from '../ui/HandwrittenPaper';
import { Screen } from '../ui/shell';
import { radius, space, useTheme } from '../ui/theme';

/** How far around the finger the eraser reaches, in paper points (a row is 38). */
const ERASER_R = 8;

// The page in progress, its undo steps and the pen outlive the screen, so stepping out to answer
// the phone loses nothing. The eraser is not kept: back on the page, the finger writes again.
let draft: InkHistory = startHistory();
let draftInk: Ink = 'mavi';
let draftWidth: PenWidth = 'ince';
/** Once sent, the page is in the archive under this id; sending again after more writing updates it. */
let sent: { id: string; ink: string } | null = null;
let hintShown = false;
let growHintShown = false;
const keepDraft = (h: InkHistory) => (draft = h);
const keepInk = (i: Ink) => (draftInk = i);
const keepWidth = (w: PenWidth) => (draftWidth = w);
const keepSent = (v: typeof sent) => (sent = v);
const markHintShown = () => (hintShown = true);
const markGrowHintShown = () => (growHintShown = true);
let printHintShown = false;
const markPrintHintShown = () => (printHintShown = true);

// Readings of the cells already read, by their strokes, so each pause reads only what changed.
const readCache = new Map<string, string[]>();
// The handwriting model is fetched once if missing; without internet the sums just wait for later.
let modelTried = false;
const readPieces: ReadPieces = async (pieces) => {
  if (!(await isModelReady())) {
    if (modelTried) throw new Error('no handwriting model');
    modelTried = true;
    await downloadModel();
  }
  return recognize(pieces);
};
/** How long the pen rests before the row is read and its total printed. */
const PRINT_PAUSE_MS = 800;
const nextFrames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 60))));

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
 * One button of the action bar under the pens: icon over a short label, all four the same size.
 * `state` makes it a switch (Hesapla), drawn as a small on/off switch so the state is not colour alone.
 */
function ActionSlot(props: { label: string; a11y: string; onPress: () => void; icon?: IconName; enabled?: boolean; state?: boolean }) {
  const { c, type } = useTheme();
  const enabled = props.enabled ?? true;
  const isSwitch = props.state !== undefined;
  const tone = !enabled ? c.ink3 : isSwitch && !props.state ? c.ink2 : c.cobaltInk;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={!enabled}
      accessibilityRole={isSwitch ? 'switch' : 'button'}
      accessibilityState={isSwitch ? { checked: props.state } : { disabled: !enabled }}
      accessibilityLabel={props.a11y}
      android_ripple={{ color: 'rgba(127,127,127,0.18)' }}
      style={({ pressed }) => [styles.slot, pressed && { backgroundColor: c.cobaltTint }]}
    >
      {isSwitch ? (
        <View style={styles.swBox}>
          <View style={[styles.swTrack, props.state ? { backgroundColor: c.cobaltInk, borderColor: c.cobaltInk } : { backgroundColor: 'transparent', borderColor: c.ruleStrong }]}>
            <View style={[styles.swKnob, props.state ? { alignSelf: 'flex-end', backgroundColor: c.plate } : { alignSelf: 'flex-start', backgroundColor: c.ink3 }]} />
          </View>
        </View>
      ) : (
        <Icon name={props.icon!} size={24} color={tone} />
      )}
      <Text numberOfLines={1} style={[type.bodySmall, styles.slotLabel, { color: enabled ? c.ink : c.ink3 }]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

/** Two fingers open the page up to this many times its fitted size. */
const MAX_ZOOM = 4;
/** A stroke this short (paper points) when a second finger lands was the start of a pinch, not writing. */
const PINCH_GRACE_LEN = 6;

type View2 = { z: number; x: number; y: number };

/** Room around the page on the desk. */
const pad = space.s3;
/** At 1× an ordinary (A5) receipt fits the desk whole, as before; a long one runs below it. */
const baseScale = (d: { w: number; h: number }) => Math.min((d.w - 2 * pad) / PAPER.w, (d.h - 2 * pad) / PAPER.h);

function strokeLength(p: number[]): number {
  let len = 0;
  for (let i = 2; i + 1 < p.length; i += 2) len += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
  return len;
}

/**
 * A blank receipt to fill in by hand, like the paper receipt book: shop, date and columns are
 * printed, he writes with a finger or a pen, then sends it as a PDF or a picture.
 *
 * One finger always writes (or erases). Two fingers open the page up and move it around, as with
 * a photo; that is also how a long receipt is scrolled. Writing in the last row adds more rows.
 */
export default function HandwrittenReceipt() {
  const L = useLedger();
  const { c, type } = useTheme();
  const [hist, setHist] = useState<InkHistory>(draft);
  const [ink, setInkState] = useState<Ink>(draftInk);
  const [width, setWidthState] = useState<PenWidth>(draftWidth);
  const [erasing, setErasing] = useState(false);
  const [live, setLive] = useState('');
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [desk, setDesk] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View2>({ z: 1, x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [printed, setPrinted] = useState<LivePrinted>(NOTHING_PRINTED);
  const paper = useRef<PaperRef>(null);
  const strokes = hist.now.strokes;
  const rows = hist.now.rows;
  const ph = paperHeight(rows);
  const autoOn = inkReaderAvailable && L.settings.autoTotals !== false;

  // When the pen rests, the rows with Miktar and Birim fiyatı get their Tutarı, and the page its TOPLAM.
  const page = hist.now;
  useEffect(() => {
    if (!autoOn) return;
    let current = true;
    const t = setTimeout(() => {
      computePrinted(page.strokes, page.rows, readPieces, readCache).then(
        (p) => current && setPrinted(p),
        () => {},
      );
    }, PRINT_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [page, autoOn]);
  // Shown only while the writing it came from is unchanged; what he writes himself wins.
  const shown = useMemo<Printed | undefined>(() => (autoOn ? stillPrinted(printed, strokes, rows) : undefined), [autoOn, printed, strokes, rows]);
  useEffect(() => {
    if (!shown || isEmptyPrinted(shown) || printHintShown) return;
    markPrintHintShown();
    toast('Tutarı telefon hesapladı. Kendiniz yazarsanız sizin yazdığınız geçer.');
  }, [shown]);

  const toggleAuto = () => {
    void updateSettings({ autoTotals: !autoOn });
    toast(autoOn ? 'Tutar ve TOPLAM artık kendiliğinden yazılmaz.' : 'Miktar ve birim fiyat yazılınca Tutar ve TOPLAM kendiliğinden yazılır.');
  };

  // The page moves under two fingers without re-rendering it; the new size is drawn when they lift.
  const [tx] = useState(() => new Animated.Value(0));
  const [ty] = useState(() => new Animated.Value(0));
  const [sc] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (draft.now.strokes.length === 0 && !hintShown) {
      markHintShown();
      toast('Kâğıda yazar gibi parmağınızla yazın. Büyütmek için iki parmağınızla açın.');
    }
  }, []);

  const base = desk ? baseScale(desk) : 0;

  /** Keeps the page on the desk: centred when it fits, otherwise no further than its edges. */
  const clampView = (v: View2, pageH = ph, d = desk): View2 => {
    if (!d) return v;
    const base = baseScale(d);
    const desk = d;
    const z = Math.min(MAX_ZOOM, Math.max(1, v.z));
    const w = PAPER.w * base * z;
    const h = pageH * base * z;
    const x = w + 2 * pad <= desk.w ? (desk.w - w) / 2 : Math.min(pad, Math.max(desk.w - w - pad, v.x));
    const y = h + 2 * pad <= desk.h ? (desk.h - h) / 2 : Math.min(pad, Math.max(desk.h - h - pad, v.y));
    return { z, x, y };
  };

  // The view being shown right now, pinch included; handlers read it, rendering uses `view`.
  const vw = useRef<View2>(view);
  const show = (v: View2) => {
    vw.current = v;
    tx.setValue(v.x);
    ty.setValue(v.y);
    sc.setValue(v.z / view.z);
  };
  const commit = (v: View2) => {
    vw.current = v;
    setView(v);
  };
  // Once the page is drawn at its new size, the stretch that stood in for it is taken off.
  useLayoutEffect(() => {
    tx.setValue(view.x);
    ty.setValue(view.y);
    sc.setValue(1);
  }, [view, tx, ty, sc]);

  const shop = useMemo(() => shopLines(L.settings.shop, L.settings.businessName), [L.settings.shop, L.settings.businessName]);

  const update = (h: InkHistory) => {
    setHist(keepDraft(h));
    // Fewer rows after an undo: keep the page on the desk.
    if (h.now.rows !== rows) commit(clampView(vw.current, paperHeight(h.now.rows)));
  };
  const pickInk = (i: Ink) => {
    setInkState(keepInk(i));
    setErasing(false);
  };
  const pickWidth = (w: PenWidth) => {
    setWidthState(keepWidth(w));
    setErasing(false);
  };

  // While writing: the stroke being drawn, mutated on every move and shown through `live`.
  const pen = useRef<{ pts: number[] } | null>(null);
  // While erasing: the page as it was when the finger went down, what the sweep has taken off so
  // far, and where the finger was; the whole sweep becomes one undo step when the finger lifts.
  const sweep = useRef<{ base: Stroke[]; gone: Set<number>; x: number; y: number } | null>(null);
  // Where the desk is on the screen, and the pinch in progress (null while writing).
  const origin = useRef({ x: 0, y: 0 });
  const pinch = useRef<{ d0: number; mx: number; my: number; v0: View2 } | 'done' | null>(null);

  const onPaper = (pageX: number, pageY: number) => {
    const v = vw.current;
    const k = base * v.z;
    return [(pageX - origin.current.x - v.x) / k, (pageY - origin.current.y - v.y) / k] as const;
  };

  const eraseTo = (x: number, y: number) => {
    const s = sweep.current;
    if (!s) return;
    const before = s.gone.size;
    for (const i of strokesTouched(s.base, s.x, s.y, x, y, ERASER_R)) s.gone.add(i);
    s.x = x;
    s.y = y;
    setCursor({ x, y });
    if (s.gone.size !== before) setHist(keepDraft({ ...hist, now: { ...hist.now, strokes: s.base.filter((_, i) => !s.gone.has(i)) } }));
  };

  const endTouch = (keep: boolean) => {
    const p = pen.current;
    const s = sweep.current;
    pen.current = null;
    sweep.current = null;
    setLive('');
    setCursor(null);
    if (p && keep && p.pts.length >= 2) {
      const next = addStroke(hist.now, { color: INKS[ink], width: PEN_WIDTHS[width], points: p.pts });
      if (next.rows > rows && !growHintShown) {
        markGrowHintShown();
        toast('Fiş uzadı, altına yeni satırlar eklendi. Aşağı inmek için iki parmakla kaydırın.');
      }
      update(pushInk(hist, next));
    } else if (s && s.gone.size > 0) {
      const now = s.base.filter((_, i) => !s.gone.has(i));
      const start = { ...hist, now: { ...hist.now, strokes: s.base } };
      // The sweep showed its result as it went; record it as one step from the page it started on.
      update(keep ? pushInk(start, { ...hist.now, strokes: now }) : start);
    }
  };

  const touch = {
    onStartShouldSetResponder: () => base > 0,
    onMoveShouldSetResponder: () => base > 0,
    // Nothing (a scroll, a back swipe) takes the pen away mid-word.
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: GestureResponderEvent) => {
      const { pageX, pageY, locationX, locationY } = e.nativeEvent;
      origin.current = { x: pageX - locationX, y: pageY - locationY };
      pinch.current = null;
      const [x, y] = onPaper(pageX, pageY);
      if (erasing) {
        sweep.current = { base: strokes, gone: new Set(), x, y };
        eraseTo(x, y);
        return;
      }
      const pts: number[] = [];
      addPoint(pts, x, y);
      pen.current = { pts };
      setLive(strokePath(pts));
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const t = e.nativeEvent.touches;
      if (t.length >= 2) {
        const [a, b] = t;
        const d = Math.max(1, Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY));
        const mx = (a.pageX + b.pageX) / 2 - origin.current.x;
        const my = (a.pageY + b.pageY) / 2 - origin.current.y;
        if (pinch.current === null || pinch.current === 'done') {
          // The finger that went down first may have started a line: keep it only if it had
          // really moved; a finger that sat still was the first half of the pinch.
          const p = pen.current;
          const writing = p !== null && strokeLength(p.pts) > PINCH_GRACE_LEN;
          endTouch(writing || sweep.current !== null);
          pinch.current = { d0: d, mx, my, v0: vw.current };
          return;
        }
        const { d0, mx: mx0, my: my0, v0 } = pinch.current;
        const z = Math.min(MAX_ZOOM, Math.max(1, (v0.z * d) / d0));
        // The spot between the fingers stays under them.
        const px = (mx0 - v0.x) / v0.z;
        const py = (my0 - v0.y) / v0.z;
        show(clampView({ z, x: mx - px * z, y: my - py * z }));
        return;
      }
      // One finger left after a pinch: nothing happens until it lifts too.
      if (pinch.current !== null) {
        if (pinch.current !== 'done') {
          pinch.current = 'done';
          commit(vw.current);
        }
        return;
      }
      const { pageX, pageY } = e.nativeEvent;
      const [x, y] = onPaper(pageX, pageY);
      if (sweep.current) return eraseTo(x, y);
      const p = pen.current;
      if (p && addPoint(p.pts, x, y)) setLive(strokePath(p.pts));
    },
    onResponderRelease: () => {
      if (pinch.current !== null) {
        if (pinch.current !== 'done') commit(vw.current);
        pinch.current = null;
        return;
      }
      endTouch(true);
    },
    onResponderTerminate: () => {
      if (pinch.current !== null) {
        commit(vw.current);
        pinch.current = null;
        return;
      }
      endTouch(false);
    },
  };

  // A new desk size (first layout, rotation, keyboard): back to the whole page, fitted.
  const onDesk = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (desk && Math.abs(desk.w - w) <= 1 && Math.abs(desk.h - h) <= 1) return;
    const d = { w, h };
    setDesk(d);
    commit(clampView({ z: 1, x: 0, y: pad }, ph, d));
  };

  const fit = () => commit(clampView({ z: 1, x: 0, y: pad }));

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
    update(startHistory());
    commit(clampView({ z: 1, x: 0, y: pad }, paperHeight(ROWS)));
  };

  /** Files the page as it was sent; the same page sent again updates its archive copy. */
  const archive = async (out: Printed | undefined) => {
    const encoded = encodeInk(strokes);
    const prev = sent ? L.handwritten.find((h) => h.id === sent!.id) : undefined;
    const saved = await saveHandwritten({ id: prev?.id ?? '', createdAt: prev?.createdAt, date: L.today, shop, ink: encoded, rows, printed: out, sentAt: Date.now(), autoBook: true });
    if (!sent) toast('Fiş, gönderilen fişlere kaydedildi.', { label: 'Gör', run: () => router.push('/fisler') });
    keepSent({ id: saved.id, ink: encoded });
    // Read into the ledger in the background, without asking; he hears how it went.
    void readAndBook(saved.id).then((r) => {
      if (r.status !== 'booked') return;
      const open = { label: 'Gör', run: () => router.push(`/fis/${saved.id}`) };
      toast(r.meaning.marks.length ? 'Fiş deftere işlendi. Kontrol edilecek.' : 'Fiş deftere işlendi.', open);
    });
  };

  const send = async (how: 'pdf' | 'resim') => {
    if (busy) return;
    if (strokes.length === 0) {
      toast('Fiş boş. Önce parmağınızla ya da kalemle yazın.');
      return;
    }
    setBusy(true);
    try {
      // The last row may have been written just now: read it before the receipt goes out.
      let out = shown && toStored(shown);
      if (autoOn) {
        try {
          const p = await computePrinted(strokes, rows, readPieces, readCache);
          setPrinted(p);
          out = toStored(stillPrinted(p, strokes, rows));
          if (how === 'resim') await nextFrames();
        } catch {
          // No model yet: it goes out as it is shown.
        }
      }
      const ok = await sendHandwritten(how, { shop, date: L.today, strokes, rows, printed: out }, paper, handwrittenFileName(L.today));
      if (!ok) toast('Bu telefonda paylaşma açılamadı.');
      else await archive(out);
    } catch {
      toast(how === 'pdf' ? 'PDF hazırlanamadı. Tekrar deneyin.' : 'Resim hazırlanamadı. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  };

  const canUndo = hist.past.length > 0;
  const canRedo = hist.future.length > 0;
  const pw = PAPER.w * base * view.z;
  const pageH = ph * base * view.z;
  const zoomed = view.z > 1.05;
  const tall = desk !== null && pageH + 2 * pad > desk.h;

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
        <View style={styles.actions}>
          <ActionSlot icon="undo-variant" label="Geri al" a11y="Son yazılanı geri al" enabled={canUndo} onPress={() => update(undoInk(hist))} />
          <ActionSlot icon="redo-variant" label="İleri al" a11y="Geri alınanı yeniden yap" enabled={canRedo} onPress={() => update(redoInk(hist))} />
          <View style={[styles.divider, { backgroundColor: c.rule }]} />
          {inkReaderAvailable && <ActionSlot label="Hesapla" a11y="Tutar ve toplamı telefon hesaplasın" state={autoOn} onPress={toggleAuto} />}
          <ActionSlot icon="file-plus-outline" label="Yeni fiş" a11y="Yeni, boş bir fiş aç" enabled={strokes.length > 0 || canUndo} onPress={() => void clear()} />
        </View>
      </View>
      <View style={styles.desk} onLayout={onDesk}>
        {desk && base > 0 && (
          <Animated.View style={[styles.sheet, { transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }] }]}>
            <HandwrittenPaper ref={paper} shop={shop} date={L.today} strokes={strokes} rows={rows} printed={shown} width={pw} shadow={c.shadow}>
              {(live !== '' || cursor) && (
                <Svg width={pw} height={pageH} viewBox={`0 0 ${PAPER.w} ${ph}`} style={StyleSheet.absoluteFill} pointerEvents="none">
                  {live !== '' && <Path d={live} fill="none" stroke={INKS[ink]} strokeWidth={PEN_WIDTHS[width]} strokeLinecap="round" strokeLinejoin="round" />}
                  {cursor && <Circle cx={cursor.x} cy={cursor.y} r={ERASER_R} fill="rgba(120,130,150,0.18)" stroke="#6b7280" strokeWidth={1} strokeDasharray="3 2" />}
                </Svg>
              )}
            </HandwrittenPaper>
          </Animated.View>
        )}
        {/* The touch layer covers the whole desk, so a pinch can start beside the page too. */}
        <View style={StyleSheet.absoluteFill} {...touch} />
        {tall && desk && (
          <View pointerEvents="none" style={[styles.track, { backgroundColor: c.rule }]}>
            <View
              style={[
                styles.thumb,
                {
                  backgroundColor: c.ink3,
                  height: `${Math.max(8, Math.min(100, (desk.h / (pageH + 2 * pad)) * 100))}%`,
                  top: `${Math.max(0, Math.min(92, ((pad - view.y) / (pageH + 2 * pad)) * 100))}%`,
                },
              ]}
            />
          </View>
        )}
        {(zoomed || (tall && view.y < 0)) && (
          <Pressable
            onPress={fit}
            accessibilityRole="button"
            accessibilityLabel="Fişi ekrana sığdır, başına dön"
            style={({ pressed }) => [styles.fit, { backgroundColor: c.cobalt, opacity: pressed ? 0.8 : 0.94 }]}
          >
            <Icon name="fit-to-page-outline" size={20} color={c.onCobalt} />
            <Text style={[type.bodySmall, { color: c.onCobalt, fontSize: 14 }]}>Sığdır</Text>
          </Pressable>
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
  desk: { flex: 1, overflow: 'hidden' },
  sheet: { position: 'absolute', left: 0, top: 0, transformOrigin: 'left top' },
  track: { position: 'absolute', right: 3, top: space.s3, bottom: space.s3, width: 4, borderRadius: 2 },
  thumb: { position: 'absolute', left: 0, right: 0, borderRadius: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s2, marginTop: space.s1 },
  slot: { flex: 1, minHeight: 56, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2, overflow: 'hidden' },
  slotLabel: { fontSize: 13, lineHeight: 16 },
  divider: { width: 1, height: 32 },
  // As tall as the icons, so all four labels sit on one line.
  swBox: { height: 24, justifyContent: 'center' },
  swTrack: { width: 36, height: 22, borderRadius: 11, borderWidth: 2, padding: 2, justifyContent: 'center' },
  swKnob: { width: 14, height: 14, borderRadius: 7 },
  fit: { position: 'absolute', right: space.s3, bottom: space.s3, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.s3, minHeight: 44, borderRadius: 22 },
});
