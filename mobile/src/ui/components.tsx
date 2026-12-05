import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Children, Fragment, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { entryTone, type EntryTone } from '../lib/ledger';
import { amountToWordsTR, formatNumber, formatTL, parseAmount, toInputValue } from '../lib/money';
import type { ChequeStatus, EntryType, Kurus } from '../lib/types';
import { radius, space, trUpper, useTheme, type Colors, type TypeRole } from './theme';

export type IconName = keyof typeof MaterialCommunityIcons.glyphMap;

export function Icon(props: { name: IconName; size?: number; color: string }) {
  return <MaterialCommunityIcons name={props.name} size={props.size ?? 24} color={props.color} accessible={false} importantForAccessibility="no" />;
}

/* ── Text ───────────────────────────────────────────────── */

export function T(props: {
  role?: TypeRole;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  upper?: boolean;
  tabular?: boolean;
  accessibilityRole?: 'header' | 'text' | 'alert';
  selectable?: boolean;
}) {
  const { c, type } = useTheme();
  const base = type[props.role ?? 'body'];
  const content = props.upper && typeof props.children === 'string' ? trUpper(props.children) : props.children;
  return (
    <Text
      style={[base, { color: props.color ?? c.ink }, props.tabular && { fontVariant: ['tabular-nums'] }, props.style]}
      numberOfLines={props.numberOfLines}
      accessibilityRole={props.accessibilityRole}
      selectable={props.selectable}
    >
      {content}
    </Text>
  );
}

/* ── The plate ──────────────────────────────────────────── */

type PlateTone = 'plate' | 'cobalt' | 'green' | 'red' | 'quiet';

function plateColors(c: Colors, tone: PlateTone) {
  switch (tone) {
    case 'cobalt':
      return { bg: c.cobaltDeep, key: 'rgba(255,255,255,0.85)' };
    case 'green':
      return { bg: c.greenFill, key: 'rgba(255,255,255,0.8)' };
    case 'red':
      return { bg: c.redFill, key: 'rgba(255,255,255,0.8)' };
    case 'quiet':
      return { bg: c.plate, key: 'transparent' };
    default:
      return { bg: c.plate, key: c.dark ? c.ruleStrong : c.cobalt };
  }
}

/** An enamel plate: rounded, with the sign's inset keyline and (when mounted) four screw holes. */
export function Plate(props: {
  tone?: PlateTone;
  keyline?: string;
  mounted?: boolean;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { c } = useTheme();
  const tone = props.tone ?? 'plate';
  const pc = plateColors(c, tone);
  const gap = props.gap ?? (props.mounted ? 16 : 4);
  return (
    <View
      style={[
        styles.plate,
        { backgroundColor: pc.bg, shadowColor: c.shadow, elevation: tone === 'quiet' ? 1 : 3 },
        props.style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { margin: gap, borderRadius: radius.plate - Math.min(gap, 8), borderWidth: 1.5, borderColor: props.keyline ?? pc.key },
        ]}
      />
      {props.mounted &&
        [
          { top: 7, left: 7 },
          { top: 7, right: 7 },
          { bottom: 7, left: 7 },
          { bottom: 7, right: 7 },
        ].map((pos, i) => <View key={i} pointerEvents="none" style={[styles.screw, pos]} />)}
      {props.children}
    </View>
  );
}

/* ── Buttons ────────────────────────────────────────────── */

type BtnVariant = 'primary' | 'green' | 'red' | 'outline' | 'text' | 'danger';

export function Btn(props: {
  label: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  big?: boolean;
  accessibilityLabel?: string;
  compact?: boolean;
  /** dense: a slim tool button for a grid of secondary actions (44 dp, one line that shrinks to fit). */
  dense?: boolean;
}) {
  const { c, type } = useTheme();
  const v = props.variant ?? 'primary';
  const filled = v === 'primary' || v === 'green' || v === 'red';
  const bg = v === 'primary' ? c.cobalt : v === 'green' ? c.greenFill : v === 'red' ? c.redFill : v === 'text' ? 'transparent' : c.plate;
  const fg = filled ? '#fff' : v === 'danger' ? c.red : c.cobaltInk;
  const border = v === 'outline' ? c.dark ? c.cobaltInk : c.cobalt : v === 'danger' ? c.red : undefined;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      android_ripple={{ color: filled ? 'rgba(255,255,255,0.22)' : c.cobaltTint, foreground: true }}
      style={({ pressed }) => [
        styles.btn,
        props.compact && styles.btnCompact,
        props.dense && styles.btnDense,
        props.big && styles.btnBig,
        { backgroundColor: bg, opacity: props.disabled ? 0.45 : 1 },
        border && { borderWidth: 2, borderColor: border },
        filled && { elevation: pressed ? 1 : 3, shadowColor: c.shadow },
        props.style,
      ]}
    >
      {filled && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.btnKeyline]} />}
      {props.icon && (
        <View style={props.big ? [styles.bigSign, { borderColor: 'rgba(255,255,255,0.85)' }] : undefined}>
          <Icon name={props.icon} size={props.big ? 30 : props.dense ? 20 : 22} color={fg} />
        </View>
      )}
      <Text
        style={[props.big ? type.titleMedium : type.label, { color: fg, textAlign: 'center' }, props.dense && { flexShrink: 1 }]}
        numberOfLines={props.dense ? 1 : undefined}
        adjustsFontSizeToFit={props.dense}
        minimumFontScale={0.8}
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

export function IconBtn(props: { icon: IconName; label: string; onPress: () => void; color: string; showLabel?: boolean; rippleLight?: boolean }) {
  const { type } = useTheme();
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      android_ripple={{ color: props.rippleLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.2)', borderless: !props.showLabel, radius: 26 }}
      style={styles.iconBtn}
      hitSlop={4}
    >
      <Icon name={props.icon} size={26} color={props.color} />
      {props.showLabel && <Text style={[type.label, { color: props.color }]}>{props.label}</Text>}
    </Pressable>
  );
}

/* ── Shell ──────────────────────────────────────────────── */

/** Material top app bar in the cobalt shell. The arrow and the system Back both go back. */
export function TopBar(props: { title: string; back?: boolean; right?: ReactNode }) {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topbar, { backgroundColor: c.cobalt, paddingTop: insets.top + 4 }]}>
      {props.back && (
        <IconBtn
          icon="arrow-left"
          label="Geri"
          color={c.onCobalt}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
      )}
      <Text style={[type.title, { color: c.onCobalt, flex: 1, paddingLeft: props.back ? 4 : 12 }]} numberOfLines={1} accessibilityRole="header">
        {trUpper(props.title)}
      </Text>
      {props.right}
    </View>
  );
}

export function Section(props: { title: string; aside?: ReactNode; children: ReactNode }) {
  const { c, type } = useTheme();
  return (
    <View style={{ gap: space.s3 }}>
      <View style={styles.sectionHead}>
        <Text style={[type.section, { color: c.ink2 }]} accessibilityRole="header">
          {trUpper(props.title)}
        </Text>
        {props.aside}
      </View>
      {props.children}
    </View>
  );
}

/** A plate holding rows, separated by hairlines. */
export function List(props: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  const items = Children.toArray(props.children).filter(isValidElement);
  return (
    <View style={[styles.list, { backgroundColor: c.plate, shadowColor: c.shadow }, props.style]}>
      {items.map((child, i) => (
        <Fragment key={(child.key as string) ?? i}>
          {i > 0 && <View style={[styles.hairline, { backgroundColor: c.rule }]} />}
          {child}
        </Fragment>
      ))}
    </View>
  );
}

export function Row(props: {
  leading?: ReactNode;
  title: string;
  sub?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  dim?: boolean;
  accessibilityLabel?: string;
}) {
  const { c, type } = useTheme();
  const body = (
    <>
      {props.leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[type.bodyStrong, { color: props.dim ? c.ink3 : c.ink }]}>{props.title}</Text>
        {props.sub !== undefined && props.sub !== '' && (
          <Text style={[type.bodySmall, { color: c.ink3, marginTop: 2 }]}>{props.sub}</Text>
        )}
      </View>
      {props.trailing !== undefined && <View style={{ alignItems: 'flex-end', maxWidth: '50%' }}>{props.trailing}</View>}
      {props.chevron && <Icon name="chevron-right" size={22} color={c.ruleStrong} />}
    </>
  );
  if (!props.onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      android_ripple={{ color: c.cobaltTint }}
      style={styles.row}
    >
      {body}
    </Pressable>
  );
}

export function Empty(props: { icon?: IconName; title: string; body?: string; action?: ReactNode }) {
  const { c, type } = useTheme();
  return (
    <View style={[styles.empty, { backgroundColor: c.plate, shadowColor: c.shadow }]}>
      {props.icon && <Icon name={props.icon} size={40} color={c.cobaltInk} />}
      <Text style={[type.titleMedium, { color: c.ink, textAlign: 'center' }]}>{props.title}</Text>
      {props.body && <Text style={[type.body, { color: c.ink2, textAlign: 'center', maxWidth: 320 }]}>{props.body}</Text>}
      {props.action}
    </View>
  );
}

export function Banner(props: { text: string; action?: ReactNode; icon?: IconName; tone?: 'mustard' | 'red' }) {
  const { c, type } = useTheme();
  const red = props.tone === 'red';
  return (
    <View
      accessibilityRole="summary"
      style={[styles.banner, { backgroundColor: red ? c.redTint : c.mustardTint, borderColor: red ? c.red : c.mustard }]}
    >
      {props.icon && <Icon name={props.icon} color={c.ink} />}
      <Text style={[type.body, { color: c.ink, flex: 1 }]}>{props.text}</Text>
      {props.action}
    </View>
  );
}

/* ── Money ──────────────────────────────────────────────── */

const ICONS: Record<EntryType, IconName> = {
  gelir: 'plus',
  gider: 'minus',
  veresiye: 'notebook-edit-outline',
  tahsilat: 'hand-coin-outline',
  alis: 'package-variant-plus',
  odeme: 'cash-fast',
  devir: 'wallet-outline',
  acilisAlacak: 'book-arrow-right-outline',
  acilisBorc: 'book-arrow-left-outline',
  iade: 'keyboard-return',
};

export function toneColors(c: Colors, tone: EntryTone | 'void' | 'cobalt') {
  switch (tone) {
    case 'in':
      return { fg: c.green, bg: c.greenTint };
    case 'out':
      return { fg: c.red, bg: c.redTint };
    case 'credit':
      return { fg: c.mustardInk, bg: c.mustardTint };
    case 'void':
      return { fg: c.ink3, bg: c.ground2 };
    default:
      return { fg: c.cobaltInk, bg: c.cobaltTint };
  }
}

export function Disc(props: { icon: IconName; tone: EntryTone | 'void' | 'cobalt'; size?: number }) {
  const { c } = useTheme();
  const t = toneColors(c, props.tone);
  const s = props.size ?? 44;
  return (
    <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={props.icon} size={Math.round(s * 0.52)} color={t.fg} />
    </View>
  );
}

export function TypeDisc(props: { type: EntryType; void?: boolean; size?: number }) {
  return <Disc icon={ICONS[props.type]} tone={props.void ? 'void' : entryTone(props)} size={props.size} />;
}

export function PersonDisc(props: { name: string }) {
  const { c, type } = useTheme();
  return (
    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.cobaltTint, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[type.legend, { color: c.cobaltInk, fontSize: 18 }]}>{initials(props.name)}</Text>
    </View>
  );
}

/** An entry's amount: signed when it moved through the till, tagged when it is credit. */
export function EntryAmount(props: { type: EntryType; amount: Kurus; void?: boolean }) {
  const { c, type } = useTheme();
  const tone = entryTone(props);
  const sign = tone === 'in' ? '+' : tone === 'out' ? '−' : '';
  const color = props.void ? c.ink3 : tone === 'in' ? c.green : tone === 'out' ? c.red : c.ink;
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text
        style={[type.amount, { color, fontVariant: ['tabular-nums'] }, props.void && { textDecorationLine: 'line-through' }]}
        accessibilityLabel={`${formatTL(props.amount)} ${tone === 'in' ? 'giren' : tone === 'out' ? 'çıkan' : ''}`}
      >
        {sign}
        {formatTL(props.amount)}
      </Text>
      {tone === 'credit' && !props.void && (
        <Text style={[type.tag, { color: c.mustardInk }]}>{props.type === 'veresiye' ? 'VERESİYE' : props.type === 'alis' ? 'VADELİ' : props.type === 'iade' ? 'İADE' : 'ESKİ HESAP'}</Text>
      )}
    </View>
  );
}

export function Stamp(props: { large?: boolean }) {
  const { c, type } = useTheme();
  return (
    <View
      style={{
        borderWidth: props.large ? 3 : 2,
        borderColor: c.red,
        borderRadius: 4,
        paddingHorizontal: props.large ? 12 : 6,
        paddingVertical: props.large ? 2 : 0,
        transform: [{ rotate: '-6deg' }],
        alignSelf: 'flex-end',
        marginTop: 4,
      }}
    >
      <Text style={[type.tag, { color: c.red, letterSpacing: 2, fontSize: props.large ? 22 : 14, lineHeight: props.large ? 28 : 18, fontFamily: 'BarlowCondensed_700Bold' }]}>
        İPTAL
      </Text>
    </View>
  );
}

/** Status in one fixed cell: hollow = waiting, filled = settled. */
export function StatusMark(props: { status: ChequeStatus; level?: 'gecti' | 'yakin' | 'uzak' }) {
  const { c } = useTheme();
  let color = c.dark ? c.cobaltInk : c.cobalt;
  let filled = false;
  let square = false;
  let label = 'Bekliyor';
  let thick = 3;
  if (props.status === 'odendi') [color, filled, label] = [c.green, true, 'Ödendi'];
  else if (props.status === 'karsiliksiz') [color, filled, square, label] = [c.red, true, true, 'Karşılıksız'];
  else if (props.status === 'ciro') [color, filled, square, label] = [c.ink3, true, true, 'Ciro edildi'];
  else if (props.level === 'gecti') [color, label, thick] = [c.red, 'Vadesi geçti', 4];
  else if (props.level === 'yakin') [color, label] = [c.mustard, 'Vadesi yakın'];
  return (
    <View accessible accessibilityLabel={label} style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: square ? 4 : 9,
          borderWidth: thick,
          borderColor: color,
          backgroundColor: filled ? color : 'transparent',
          transform: props.status === 'ciro' ? [{ rotate: '45deg' }, { scale: 0.85 }] : undefined,
        }}
      />
    </View>
  );
}

const lastShown = new Map<string, Kurus>();

/**
 * The till's figure. When the balance changes (a save happens on another screen) the digits roll
 * from the figure this plate last showed to the new one; instant with Remove animations on.
 */
export function StrikingAmount(props: {
  value: Kurus;
  memoryKey: string;
  active: boolean;
  onStrike?: () => void;
  style: StyleProp<TextStyle>;
  /** Spoken before the figure. */
  label?: string;
  /** Shrinks to stay on one line (half-width plates). */
  fit?: boolean;
}) {
  const remembered = lastShown.get(props.memoryKey) ?? props.value;
  const [shown, setShown] = useState(remembered);
  const from = useRef(remembered);
  useEffect(() => {
    // Saves happen on other screens while this one waits underneath in the stack:
    // hold the old figure until the screen is on view again, then strike.
    if (!props.active) return;
    const start = from.current;
    const end = props.value;
    if (start === end) {
      lastShown.set(props.memoryKey, end);
      return;
    }
    from.current = end;
    lastShown.set(props.memoryKey, end);
    let raf = 0;
    let cancelled = false;
    const wait = new Promise((r) => setTimeout(r, 260)); // let the screen transition settle first
    Promise.all([AccessibilityInfo.isReduceMotionEnabled(), wait]).then(([reduced]) => {
      if (cancelled) return;
      props.onStrike?.();
      if (reduced) {
        setShown(end);
        return;
      }
      const t0 = Date.now();
      const step = () => {
        const p = Math.min(1, (Date.now() - t0) / 450);
        const eased = 1 - Math.pow(1 - p, 4);
        setShown(Math.round(start + (end - start) * eased));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [props.value, props.active]);
  const display = shown === props.value ? shown : Math.round(shown / 100) * 100;
  return (
    <Text
      style={props.style}
      accessibilityLabel={`${props.label ?? 'Kasada'} ${formatTL(props.value)}`}
      numberOfLines={props.fit ? 1 : undefined}
      adjustsFontSizeToFit={props.fit}
      minimumFontScale={0.6}
    >
      {formatNumber(display)}
      {' ₺'}
    </Text>
  );
}

/* ── Inputs ─────────────────────────────────────────────── */

export function Field(props: { label: string; hint?: string | null; error?: string | null; children: ReactNode }) {
  const { c, type } = useTheme();
  return (
    <View style={{ gap: space.s2 }}>
      <Text style={[type.bodyStrong, { color: c.ink }]}>{props.label}</Text>
      {props.children}
      {props.hint ? <Text style={[type.bodySmall, { color: c.ink3 }]}>{props.hint}</Text> : null}
      {props.error ? (
        <Text style={[type.bodyStrong, { color: c.red }]} accessibilityRole="alert">
          {props.error}
        </Text>
      ) : null}
    </View>
  );
}

export function Input(props: TextInputProps & { invalid?: boolean }) {
  const { c, type } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <TextInput
      placeholderTextColor={c.ink3}
      selectionColor={c.cobaltInk}
      cursorColor={c.cobaltInk}
      {...props}
      onFocus={(e) => {
        setFocus(true);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocus(false);
        props.onBlur?.(e);
      }}
      style={[
        type.body,
        styles.input,
        {
          color: c.ink,
          backgroundColor: c.plate,
          borderColor: props.invalid ? c.red : focus ? (c.dark ? c.cobaltInk : c.cobalt) : c.ruleStrong,
        },
        props.multiline && { minHeight: 96, textAlignVertical: 'top' },
        props.style,
      ]}
    />
  );
}

export function SearchBox(props: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const { c } = useTheme();
  return (
    <View style={{ justifyContent: 'center' }}>
      <Input
        value={props.value}
        onChangeText={props.onChange}
        placeholder={props.placeholder}
        accessibilityLabel={props.placeholder}
        returnKeyType="search"
        style={{ paddingLeft: 48 }}
      />
      <View style={{ position: 'absolute', left: 14 }} pointerEvents="none">
        <Icon name="magnify" color={c.ink3} />
      </View>
    </View>
  );
}

/** The amount field: huge, Turkish-formatted, and read back in words like a cheque. */
export function AmountField(props: {
  value: Kurus | null;
  onChange: (k: Kurus | null) => void;
  label?: string;
  error?: string | null;
  autoFocus?: boolean;
  /** Selects the whole figure on focus, so typing replaces it (price updates). */
  selectOnFocus?: boolean;
  hint?: string;
}) {
  const { c, type } = useTheme();
  const [text, setText] = useState(toInputValue(props.value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (parseAmount(text) !== props.value) setText(toInputValue(props.value));
  }, [props.value]);
  const parsed = parseAmount(text);
  const bad = text.trim() !== '' && parsed === null;
  return (
    <Plate keyline={focus ? (c.dark ? c.cobaltInk : c.cobalt) : undefined} style={{ paddingHorizontal: space.s5, paddingVertical: space.s4 }}>
      <Text style={[type.legend, { color: c.ink2 }]}>{trUpper(props.label ?? 'Tutar')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
        <TextInput
          value={text}
          autoFocus={props.autoFocus}
          selectTextOnFocus={props.selectOnFocus}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          onChangeText={(v) => {
            const clean = v.replace(/[^0-9.,]/g, '');
            setText(clean);
            props.onChange(parseAmount(clean));
          }}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={c.ruleStrong}
          cursorColor={c.cobaltInk}
          selectionColor={c.cobaltInk}
          accessibilityLabel={props.label ?? 'Tutar'}
          style={[type.headline, { flex: 1, color: c.ink, paddingVertical: 4, fontSize: type.headline.fontSize + 6, lineHeight: type.headline.lineHeight + 8 }]}
        />
        <Text style={[type.headlineSmall, { color: c.ink3 }]}>₺</Text>
      </View>
      <Text style={[type.bodySmall, { color: bad || props.error ? c.red : c.ink2, minHeight: 22 }]} accessibilityLiveRegion="polite">
        {bad ? 'Tutar anlaşılmadı. Örnek: 1250 veya 1.250,50' : props.error ? props.error : parsed !== null && parsed > 0 ? `Yalnız ${amountToWordsTR(parsed)}` : props.hint ?? 'Kuruş için virgül kullanın: 12,50'}
      </Text>
    </Plate>
  );
}

/** compact: a slimmer filter bar (44 dp) for list screens; forms keep the full size. */
export function Seg<V extends string>(props: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; label: string; compact?: boolean }) {
  const { c, type } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={props.label}
      style={[styles.seg, props.compact && styles.segCompact, { backgroundColor: c.ground2, borderColor: c.rule }]}
    >
      {props.options.map((o) => {
        const on = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => props.onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            android_ripple={{ color: c.cobaltTint, borderless: false }}
            style={[
              styles.segItem,
              props.compact && styles.segItemCompact,
              on && { backgroundColor: c.plate, borderColor: c.dark ? c.cobaltInk : c.cobalt, borderWidth: 1.5, elevation: 1, shadowColor: c.shadow },
            ]}
          >
            <Text
              style={[props.compact ? type.bodySmall : type.label, props.compact && { fontFamily: 'Barlow_600SemiBold' }, { color: on ? c.cobaltInk : c.ink2, textAlign: 'center' }]}
              numberOfLines={props.compact ? 1 : 2}
              adjustsFontSizeToFit={props.compact}
              minimumFontScale={0.85}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * compact: slimmer chips. scroll: one row that scrolls sideways instead of wrapping,
 * so a long list of groups never pushes the content down.
 */
export function Chips<V extends string>(props: {
  value: V | null;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
  label: string;
  compact?: boolean;
  scroll?: boolean;
}) {
  const { c, type } = useTheme();
  const items = props.options.map((o) => {
    const on = o.value === props.value;
    return (
      <Pressable
        key={o.value}
        onPress={() => props.onChange(o.value)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        android_ripple={{ color: c.cobaltTint }}
        style={[styles.chip, props.compact && styles.chipCompact, { borderColor: on ? c.cobalt : c.ruleStrong, backgroundColor: on ? c.cobalt : c.plate }]}
      >
        {on && !props.compact && <Icon name="check" size={18} color="#fff" />}
        <Text style={[props.compact ? type.bodySmall : type.label, props.compact && { fontFamily: 'Barlow_600SemiBold' }, { color: on ? '#fff' : c.ink }]}>{o.label}</Text>
      </Pressable>
    );
  });
  if (props.scroll) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="radiogroup"
        accessibilityLabel={props.label}
        style={{ marginHorizontal: -space.s4, flexGrow: 0 }}
        contentContainerStyle={{ gap: space.s2, paddingHorizontal: space.s4 }}
        keyboardShouldPersistTaps="handled"
      >
        {items}
      </ScrollView>
    );
  }
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={props.label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 }}>
      {items}
    </View>
  );
}

export function MoreLink(props: { label: string; onPress: () => void }) {
  const { c, type } = useTheme();
  return (
    <Pressable onPress={props.onPress} accessibilityRole="link" android_ripple={{ color: c.cobaltTint }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s1, minHeight: 52, borderRadius: 10, marginTop: -space.s2 }}>
      <Text style={[type.label, { color: c.cobaltInk }]}>{props.label}</Text>
      <Icon name="chevron-right" size={22} color={c.cobaltInk} />
    </Pressable>
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const s = (parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '');
  return trUpper(s) || '?';
}

const styles = StyleSheet.create({
  plate: { borderRadius: radius.plate, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  screw: { position: 'absolute', width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.55)' },
  btn: {
    minHeight: 56,
    borderRadius: radius.plate,
    paddingHorizontal: space.s5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s2,
    overflow: 'hidden',
  },
  btnCompact: { minHeight: 48, paddingHorizontal: space.s4 },
  btnDense: { minHeight: 44, paddingHorizontal: space.s2, gap: 6 },
  btnBig: { minHeight: 116, flexDirection: 'column', paddingVertical: space.s4 },
  btnKeyline: { margin: 4, borderRadius: radius.plate - 4, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' },
  bigSign: { width: 46, height: 46, borderRadius: 23, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { minWidth: 48, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 24 },
  topbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 8, minHeight: 64, gap: 4 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.s3, paddingHorizontal: space.s1, paddingTop: space.s2 },
  list: { borderRadius: radius.plate, paddingHorizontal: space.s4, paddingVertical: space.s1, elevation: 1, shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  hairline: { height: StyleSheet.hairlineWidth * 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s3, minHeight: 72, paddingVertical: space.s3 },
  empty: { borderRadius: radius.plate, padding: space.s5, paddingVertical: space.s6, alignItems: 'center', gap: space.s3, elevation: 1, shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.s3, padding: space.s3, paddingLeft: space.s4, borderRadius: radius.plate, borderWidth: 1.5 },
  input: { minHeight: 56, borderWidth: 2, borderRadius: radius.sm, paddingHorizontal: space.s4, paddingVertical: space.s3 },
  seg: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.plate, borderWidth: 1 },
  segItem: { flex: 1, minHeight: 48, borderRadius: radius.plate - 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, overflow: 'hidden' },
  segCompact: { padding: 3, gap: 3, borderRadius: 12 },
  segItemCompact: { minHeight: 40, borderRadius: 9, paddingHorizontal: 2 },
  chipCompact: { minHeight: 40, paddingHorizontal: space.s3, borderWidth: 1.5, borderRadius: 20 },
  chip: { minHeight: 48, borderRadius: 24, borderWidth: 2, paddingHorizontal: space.s4, flexDirection: 'row', alignItems: 'center', gap: 6, overflow: 'hidden' },
});
