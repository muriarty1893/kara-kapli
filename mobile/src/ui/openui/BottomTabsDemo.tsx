import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../components';
import { useReducedMotion } from '../motion';
import { radius, space, useTheme } from '../theme';
import { demoFont, type DemoProps } from './kit';

const TABS: { key: string; title: string; hint: string; icon: IconName; iconActive: IconName }[] = [
  { key: 'home', title: 'Ana Sayfa', hint: 'Bugünün özeti burada.', icon: 'home-outline', iconActive: 'home' },
  { key: 'search', title: 'Ara', hint: 'Malzeme ve fiş ara.', icon: 'magnify', iconActive: 'magnify' },
  { key: 'add', title: 'Ekle', hint: 'Yeni kayıt ekle.', icon: 'plus-circle-outline', iconActive: 'plus-circle' },
  { key: 'profile', title: 'Profil', hint: 'Ayarlar ve hesap.', icon: 'account-outline', iconActive: 'account' },
];

function TabButton(props: { tab: (typeof TABS)[number]; focused: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [bounce] = useState(() => new Animated.Value(0));
  const { tab, focused, onPress } = props;

  useEffect(() => {
    if (!focused) {
      bounce.setValue(0);
      return;
    }
    if (reduced) {
      bounce.setValue(0);
      return;
    }
    bounce.setValue(0);
    const anim = Animated.sequence([
      Animated.timing(bounce, { toValue: 1, duration: 130, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(bounce, { toValue: 0, friction: 3, tension: 170, useNativeDriver: true }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [bounce, focused, reduced]);

  return (
    <Pressable
      onPress={onPress}
      style={styles.tab}
      accessibilityRole="tab"
      accessibilityLabel={tab.title}
      accessibilityState={{ selected: focused }}
    >
      <Animated.View
        style={[
          styles.iconWrap,
          { backgroundColor: focused ? c.cobaltTint : 'transparent' },
          {
            transform: [
              { translateY: bounce.interpolate({ inputRange: [0, 1], outputRange: [0, -7] }) },
              { scale: bounce.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) },
            ],
          },
        ]}
      >
        <Icon name={focused ? tab.iconActive : tab.icon} size={22} color={focused ? c.cobalt : c.ink3} />
      </Animated.View>
      <Text style={[styles.tabLabel, { color: focused ? c.cobaltInk : c.ink3, fontFamily: focused ? demoFont.strong.fontFamily : demoFont.small.fontFamily }]} numberOfLines={1}>
        {tab.title}
      </Text>
    </Pressable>
  );
}

export default function BottomTabsDemo({ active = true }: DemoProps) {
  const { c } = useTheme();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setIndex((i) => (i + 1) % TABS.length), 2600);
    return () => clearTimeout(t);
  }, [active, index]);

  const select = (i: number) => {
    void Haptics.selectionAsync().catch(() => {});
    setIndex(i);
  };

  const current = TABS[index];

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={[styles.device, { backgroundColor: c.plate, borderColor: c.rule }]}>
        <View style={styles.screen}>
          <Text style={[demoFont.tiny, { color: c.ink3 }]}>PHANTOM</Text>
          <Text style={[demoFont.title, { color: c.ink, fontSize: 20, lineHeight: 25 }]}>{current.title}</Text>
          <Text style={[demoFont.small, { color: c.ink2 }]}>{current.hint}</Text>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <View style={[styles.ghost, { backgroundColor: c.cobaltTint, borderColor: c.rule }]}>
              <Icon name={current.iconActive} size={34} color={c.cobaltInk} />
            </View>
          </View>
        </View>
        <View style={[styles.tabBar, { borderTopColor: c.rule, backgroundColor: c.plate }]}>
          {TABS.map((t, i) => (
            <TabButton key={t.key} tab={t} focused={i === index} onPress={() => select(i)} />
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: space.s3,
  },
  device: {
    flex: 1,
    borderRadius: radius.plate,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  screen: {
    flex: 1,
    padding: 14,
    gap: 3,
  },
  ghost: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    height: 62,
    borderTopWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
    paddingTop: 4,
  },
  iconWrap: {
    width: 44,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 11,
    lineHeight: 14,
  },
});
