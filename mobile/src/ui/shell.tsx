import { useIsFocused } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './components';
import { setSnackLift } from './feedback';
import { space, useTheme } from './theme';

const NAV_H = 80;

type Dest = { path: '/' | '/kisiler' | '/urunler' | '/raporlar'; route: string; label: string; icon: IconName; iconOn: IconName };
const DESTS: Dest[] = [
  { path: '/', route: 'index', label: 'Ana sayfa', icon: 'home-outline', iconOn: 'home' },
  { path: '/kisiler', route: 'kisiler', label: 'Müşteriler', icon: 'account-group-outline', iconOn: 'account-group' },
  { path: '/urunler', route: 'urunler', label: 'Ürünler', icon: 'tag-multiple-outline', iconOn: 'tag-multiple' },
  { path: '/raporlar', route: 'raporlar', label: 'Raporlar', icon: 'chart-box-outline', iconOn: 'chart-box' },
];

/**
 * Material 3 navigation bar, four destinations, in the cobalt shell. It is the tab bar of
 * app/(tabs): it stays still while the pages slide under it. The system Back from any
 * destination returns to Ana sayfa (backBehavior "firstRoute").
 */
export const NavBar = memo(function NavBar(props: BottomTabBarProps) {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const { state, navigateToTab } = props;
  const current = state.routes[state.index]?.name;
  const go = (route: string) => {
    if (route === current) return;
    const target = state.routes.find((r) => r.name === route);
    if (target) navigateToTab(target.key);
  };
  return (
    <View
      style={[styles.nav, styles.navWrap, { backgroundColor: c.cobalt, paddingBottom: insets.bottom, height: NAV_H + insets.bottom }]}
      accessibilityRole="tablist"
    >
      {DESTS.map((d) => {
        const on = d.route === current;
        return (
          <Pressable
            key={d.path}
            onPress={() => go(d.route)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={d.label}
            android_ripple={{ color: 'rgba(255,255,255,0.18)', borderless: true, radius: 44 }}
            style={styles.navItem}
          >
            <View style={[styles.indicator, on && { backgroundColor: 'rgba(255,255,255,0.2)', borderColor: 'rgba(255,255,255,0.8)', borderWidth: 1.5 }]}>
              <Icon name={on ? d.iconOn : d.icon} size={26} color={on ? c.onCobalt : c.onCobalt2} />
            </View>
            <Text
              style={[type.legend, { color: on ? c.onCobalt : c.onCobalt2, letterSpacing: 0.2, fontSize: Math.min(type.legend.fontSize, 16) }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {d.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
});

/**
 * How many rows of a long list to draw: a screenful at first, so the page slides in at once,
 * then the full `max` a moment later.
 */
export function useGrowingLimit(max: number, first = 25): number {
  const [limit, setLimit] = useState(first);
  useEffect(() => {
    const id = setTimeout(() => setLimit(max), 350);
    return () => clearTimeout(id);
  }, [max]);
  return Math.min(limit, max);
}

/** Extended FAB: the one primary action of a list screen. */
export function Fab(props: { label: string; icon: IconName; onPress: () => void; aboveNav?: boolean }) {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
      style={[styles.fab, { backgroundColor: c.cobalt, bottom: (props.aboveNav === false ? 0 : NAV_H) + insets.bottom + space.s4, shadowColor: c.shadow }]}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fabKeyline]} />
      <Icon name={props.icon} size={26} color="#fff" />
      <Text style={[type.label, { color: '#fff' }]}>{props.label}</Text>
    </Pressable>
  );
}

/**
 * Screen frame: header slot, scrolling body, then either the navigation bar (a destination)
 * or a sticky save bar (a form). Keeps the snackbar above whichever bar is showing.
 */
export function Screen(props: {
  header: ReactNode;
  children: ReactNode;
  nav?: Dest['path'];
  footer?: ReactNode;
  fab?: ReactNode;
  scroll?: boolean;
  /** The header scrolls away with the content (Home's band and till plate). */
  scrollHeader?: boolean;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  // Keep the snackbar clear of the navigation bar, the save bar, and the FAB.
  const lift = (props.nav ? NAV_H + insets.bottom : props.footer ? 88 + insets.bottom : 0) + (props.fab ? 60 + space.s3 : 0);
  useEffect(() => {
    if (focused) setSnackLift(lift);
  }, [lift, focused]);
  const bottomPad = (props.nav ? NAV_H + insets.bottom : props.footer ? 96 + insets.bottom : insets.bottom) + (props.fab ? 80 : space.s5);
  const body =
    props.scroll === false ? (
      <View style={{ flex: 1 }}>{props.children}</View>
    ) : (
      <ScrollView contentContainerStyle={{ paddingBottom: bottomPad }} keyboardShouldPersistTaps="handled">
        {props.scrollHeader && props.header}
        <View style={{ padding: space.s4, gap: space.s5 }}>{props.children}</View>
      </ScrollView>
    );
  return (
    <View style={{ flex: 1, backgroundColor: c.ground }}>
      {!props.scrollHeader && props.header}
      {props.footer ? (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          {body}
          <View style={[styles.footer, { paddingBottom: (keyboard ? 0 : insets.bottom) + space.s3, backgroundColor: c.ground, borderTopColor: c.rule }]}>
            {props.footer}
          </View>
        </KeyboardAvoidingView>
      ) : (
        body
      )}
      {props.scrollHeader && <View pointerEvents="none" style={[styles.statusStrip, { height: insets.top, backgroundColor: c.cobalt }]} />}
      {props.fab}
    </View>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', paddingHorizontal: space.s1, elevation: 8 },
  navWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 10, paddingBottom: 12 },
  indicator: { width: 56, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderColor: 'transparent', borderWidth: 1.5 },
  fab: {
    position: 'absolute',
    right: space.s4,
    minHeight: 60,
    borderRadius: 18,
    paddingHorizontal: space.s5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    elevation: 6,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    overflow: 'hidden',
  },
  fabKeyline: { margin: 4, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' },
  footer: { paddingHorizontal: space.s4, paddingTop: space.s3, borderTopWidth: 1 },
  statusStrip: { position: 'absolute', top: 0, left: 0, right: 0 },
});
