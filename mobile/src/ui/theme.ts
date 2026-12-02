import { useColorScheme } from 'react-native';
import { useStoreSelect } from '../lib/store';

/**
 * Enamel-plate palette. Light is the shop counter in daylight; dark is the same plates at night.
 * Every colour has one job (cobalt = shell and primary, green = money in, red = money out / borç,
 * mustard = due soon / credit).
 */
const light = {
  dark: false,
  ground: '#edf1f7',
  ground2: '#e2e8f2',
  plate: '#ffffff',
  rule: '#cbd4e3',
  ruleStrong: '#9aa8c0',
  ink: '#101a30',
  ink2: '#34405a',
  ink3: '#56627c',
  cobalt: '#1d3c8f',
  cobaltDeep: '#132b6b',
  cobaltInk: '#1a3787',
  cobaltTint: '#dde6f7',
  onCobalt: '#ffffff',
  onCobalt2: '#c9d6f5',
  red: '#b8261c',
  redFill: '#b8261c',
  redTint: '#fbe4e1',
  green: '#1b6e3c',
  greenFill: '#1b6e3c',
  greenTint: '#dcefe2',
  mustard: '#e3a21a',
  mustardInk: '#7a4e00',
  mustardTint: '#fcefcf',
  snack: '#132b6b',
  onSnack: '#ffffff',
  snackAction: '#f2b544',
  scrim: 'rgba(16,26,48,0.55)',
  shadow: '#101a30',
};

const dark: typeof light = {
  dark: true,
  ground: '#0c1322',
  ground2: '#141d31',
  plate: '#18223a',
  rule: '#2a3754',
  ruleStrong: '#4a5a7c',
  ink: '#e8eef9',
  ink2: '#bac5db',
  ink3: '#93a0ba',
  cobalt: '#1a3474',
  cobaltDeep: '#10224f',
  cobaltInk: '#a9c0ff',
  cobaltTint: '#22325c',
  onCobalt: '#ffffff',
  onCobalt2: '#c3d0f0',
  red: '#ff9a90',
  redFill: '#c22f24',
  redTint: '#3a1e22',
  green: '#86d9a2',
  greenFill: '#1f7a45',
  greenTint: '#173220',
  mustard: '#f2b544',
  mustardInk: '#f2c46a',
  mustardTint: '#382c12',
  snack: '#e8eef9',
  onSnack: '#101a30',
  snackAction: '#1a3787',
  scrim: 'rgba(0,0,0,0.6)',
  shadow: '#000000',
};

export type Colors = typeof light;

export const font = {
  regular: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  semibold: 'Barlow_600SemiBold',
  bold: 'Barlow_700Bold',
  plate: 'BarlowCondensed_600SemiBold',
  plateBold: 'BarlowCondensed_700Bold',
};

/**
 * Material type roles, sized for an older reader. Sizes are sp: React Native scales them with the
 * phone's own font-size setting, and the in-app "Çok büyük" setting multiplies on top.
 */
const baseType = {
  display: { fontFamily: font.semibold, fontSize: 44, lineHeight: 50 },
  headline: { fontFamily: font.semibold, fontSize: 34, lineHeight: 40 },
  headlineSmall: { fontFamily: font.semibold, fontSize: 26, lineHeight: 32 },
  title: { fontFamily: font.plateBold, fontSize: 24, lineHeight: 28, letterSpacing: 0.6 },
  titleMedium: { fontFamily: font.bold, fontSize: 20, lineHeight: 25 },
  body: { fontFamily: font.regular, fontSize: 18, lineHeight: 26 },
  bodyStrong: { fontFamily: font.semibold, fontSize: 18, lineHeight: 24 },
  bodySmall: { fontFamily: font.regular, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: font.semibold, fontSize: 18, lineHeight: 22 },
  section: { fontFamily: font.plateBold, fontSize: 21, lineHeight: 26, letterSpacing: 0.8 },
  legend: { fontFamily: font.plate, fontSize: 16, lineHeight: 20, letterSpacing: 1 },
  tag: { fontFamily: font.plate, fontSize: 14, lineHeight: 17, letterSpacing: 0.8 },
  amount: { fontFamily: font.semibold, fontSize: 20, lineHeight: 25 },
};
export type TypeRole = keyof typeof baseType;

export const space = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 24, s6: 32, s7: 48 };
export const radius = { plate: 14, sm: 10, dialog: 28 };

function scaleType(k: number): typeof baseType {
  return Object.fromEntries(
    Object.entries(baseType).map(([key, v]) => [key, { ...v, fontSize: Math.round(v.fontSize * k), lineHeight: Math.round(v.lineHeight * k) }]),
  ) as typeof baseType;
}
// Built once: two text sizes × two palettes, so every component gets the same stable objects.
const THEMES = {
  light: { c: light, type: baseType, k: 1 },
  dark: { c: dark, type: baseType, k: 1 },
  lightBig: { c: light, type: scaleType(1.17), k: 1.17 },
  darkBig: { c: dark, type: scaleType(1.17), k: 1.17 },
};

/**
 * Colours and type for the current settings. Reads only the two settings it needs, so a new
 * record does not re-render every row and button on screen.
 */
export function useTheme() {
  const system = useColorScheme();
  const theme = useStoreSelect((s) => s.settings.theme);
  const big = useStoreSelect((s) => s.settings.textSize === 'cokbuyuk');
  const isDark = theme === 'koyu' || (theme === 'sistem' && system === 'dark');
  return isDark ? (big ? THEMES.darkBig : THEMES.dark) : big ? THEMES.lightBig : THEMES.light;
}

/** Turkish-correct uppercase for plate legends ("i" → "İ", "ı" → "I"). */
export function trUpper(s: string): string {
  return s.replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
}
