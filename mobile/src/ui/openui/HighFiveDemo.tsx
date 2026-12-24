import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components';
import { useReducedMotion } from '../motion';
import { radius, space, useTheme } from '../theme';
import { demoFont, MiniBtn } from './kit';

const TASKS = ['Faturaları kontrol et', 'Kasayı say', 'Siparişi teslim et'];
const START = [true, true, false];
const CONFETTI = [
  { angle: -155, dist: 78, spin: -140, color: '#f2b544' },
  { angle: -120, dist: 94, spin: 160, color: '#7ed99a' },
  { angle: -85, dist: 106, spin: -180, color: '#ffffff' },
  { angle: -55, dist: 84, spin: 130, color: '#ff9a90' },
  { angle: -25, dist: 92, spin: -150, color: '#f2b544' },
  { angle: 155, dist: 88, spin: 170, color: '#7ed99a' },
  { angle: 120, dist: 78, spin: -130, color: '#ffffff' },
  { angle: 80, dist: 100, spin: 150, color: '#ff9a90' },
];

export default function HighFiveDemo() {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [done, setDone] = useState(START);
  const allDone = done.every(Boolean);
  const [hands] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));
  const [burst] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!allDone) {
      hands.setValue(0);
      pop.setValue(0);
      burst.setValue(0);
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (reduced) {
      hands.setValue(1);
      pop.setValue(1);
      burst.setValue(1);
      return;
    }
    hands.setValue(0);
    pop.setValue(0);
    burst.setValue(0);
    const anim = Animated.parallel([
      Animated.timing(hands, { toValue: 1, duration: 250, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.sequence([Animated.delay(130), Animated.spring(pop, { toValue: 1, friction: 4, tension: 140, useNativeDriver: true })]),
      Animated.sequence([Animated.delay(150), Animated.timing(burst, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true })]),
    ]);
    anim.start((result) => {
      if (result.finished) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    });
    return () => anim.stop();
  }, [allDone, burst, hands, pop, reduced]);

  const checkedCount = done.filter(Boolean).length;
  const leftX = hands.interpolate({ inputRange: [0, 1], outputRange: [-78, 0] });
  const rightX = hands.interpolate({ inputRange: [0, 1], outputRange: [78, 0] });
  const handScale = pop.interpolate({ inputRange: [0, 0.75, 1], outputRange: [0.7, 1.16, 1] });
  const ringScale = burst.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.4] });
  const ringOpacity = burst.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.8, 0] });
  const confettiOpacity = burst.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const confettiScale = burst.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.6, 1, 0.7] });
  const textOpacity = burst.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] });
  const textY = burst.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={styles.head}>
        <Text style={[demoFont.title, { color: c.ink }]}>Bugünün görevleri</Text>
        <View style={[styles.count, { backgroundColor: c.cobaltTint }]}>
          <Text style={[demoFont.tiny, { color: c.cobaltInk }]}>{`${checkedCount}/${TASKS.length}`}</Text>
        </View>
      </View>
      <View style={{ gap: space.s2 }}>
        {TASKS.map((task, i) => {
          const checked = done[i];
          return (
            <Pressable
              key={task}
              onPress={() => setDone((prev) => prev.map((v, idx) => (idx === i ? !v : v)))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={task}
              style={({ pressed }) => [
                styles.task,
                { borderColor: checked ? c.cobaltTint : c.rule, backgroundColor: checked ? c.cobaltTint : c.plate, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={[styles.check, { borderColor: checked ? c.cobalt : c.ruleStrong, backgroundColor: checked ? c.cobalt : 'transparent' }]}>
                {checked && <Icon name="check" size={15} color="#ffffff" />}
              </View>
              <Text
                style={[
                  demoFont.body,
                  { color: checked ? c.cobaltInk : c.ink, flex: 1, textDecorationLine: checked ? 'line-through' : 'none' },
                ]}
                numberOfLines={1}
              >
                {task}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={[demoFont.small, { color: c.ink3 }]}>Son görevi işaretle, kutlamayı gör.</Text>
        <MiniBtn label="Hepsini işaretle" tone="ghost" onPress={() => setDone(TASKS.map(() => true))} />
      </View>
      {allDone && (
        <Animated.View style={[StyleSheet.absoluteFill, styles.overlay, { opacity: burst.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1] }) }]}>
          {CONFETTI.map((p, i) => {
            const rad = (p.angle * Math.PI) / 180;
            return (
              <View key={i} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
                <Animated.View
                  style={{
                    width: 7,
                    height: 10,
                    borderRadius: 2,
                    backgroundColor: p.color,
                    opacity: confettiOpacity,
                    transform: [
                      { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(rad) * p.dist] }) },
                      { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(rad) * p.dist] }) },
                      { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] }) },
                      { scale: confettiScale },
                    ],
                  }}
                />
              </View>
            );
          })}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
            <Animated.View
              style={[styles.ring, { borderColor: '#f2b544', opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
            />
          </View>
          <View style={styles.center}>
            <View style={styles.hands}>
              <Animated.View style={[styles.hand, { transform: [{ translateX: leftX }, { scale: handScale }] }]}>
                <View style={{ transform: [{ rotate: '-18deg' }] }}>
                  <Icon name="hand-back-right" size={36} color="#ffffff" />
                </View>
              </Animated.View>
              <Animated.View style={[styles.hand, { transform: [{ translateX: rightX }, { scale: handScale }] }]}>
                <View style={{ transform: [{ rotate: '18deg' }] }}>
                  <Icon name="hand-back-left" size={36} color="#ffffff" />
                </View>
              </Animated.View>
            </View>
            <Animated.View style={{ alignItems: 'center', gap: 2, opacity: textOpacity, transform: [{ translateY: textY }] }}>
              <Text style={[demoFont.title, { color: '#ffffff', fontSize: 20, lineHeight: 25 }]}>Tamamlandı!</Text>
              <Text style={[demoFont.small, { color: '#c9d6f5' }]}>Üç görevi de bitirdin.</Text>
            </Animated.View>
            <MiniBtn label="Tekrar dene" icon="replay" tone="soft" onPress={() => setDone(START)} />
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: space.s4,
    gap: space.s3,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  count: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  task: {
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    backgroundColor: 'rgba(19,43,107,0.96)',
    borderRadius: radius.plate,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  hands: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hand: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
  },
});
