import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useReducedMotion } from '../motion';
import { radius, space, useTheme } from '../theme';
import { demoFont } from './kit';

type Status = 'online' | 'typing' | 'away' | 'offline';

const STATUSES: Status[] = ['online', 'typing', 'away', 'offline'];
const LABEL: Record<Status, string> = {
  online: 'Çevrimiçi',
  typing: 'Yazıyor',
  away: 'Uzakta',
  offline: 'Çevrimdışı',
};
const MEMBERS = [
  { name: 'Ayşe Demir', role: 'Kasa', initial: 'A' },
  { name: 'Mert Kaya', role: 'Depo', initial: 'M' },
  { name: 'Selin Acar', role: 'Satış', initial: 'S' },
  { name: 'Barış Tan', role: 'Muhasebe', initial: 'B' },
];
const INITIAL: Status[] = ['online', 'typing', 'away', 'offline'];

function PresenceDot({ status }: { status: Status }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0));
  const color = status === 'online' ? c.green : status === 'typing' ? c.mustard : status === 'away' ? c.mustardInk : c.ruleStrong;
  const animated = status === 'online' || status === 'typing';

  useEffect(() => {
    if (!animated || reduced) {
      pulse.setValue(0);
      return;
    }
    pulse.setValue(0);
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [animated, pulse, reduced]);

  return (
    <View style={styles.dotWrap}>
      {animated && !reduced && (
        <Animated.View
          style={{
            position: 'absolute',
            width: 16,
            height: 16,
            borderRadius: 8,
            borderWidth: 1.5,
            borderColor: color,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2] }) }],
          }}
        />
      )}
      <View
        style={[
          styles.dot,
          status === 'offline'
            ? { borderWidth: 1.5, borderColor: c.ruleStrong, backgroundColor: 'transparent' }
            : { backgroundColor: color },
        ]}
      />
    </View>
  );
}

export default function PresenceDemo() {
  const { c } = useTheme();
  const [statuses, setStatuses] = useState<Status[]>(INITIAL);

  const cycle = (index: number) => {
    void Haptics.selectionAsync().catch(() => {});
    setStatuses((prev) =>
      prev.map((s, i) => (i === index ? STATUSES[(STATUSES.indexOf(s) + 1) % STATUSES.length] : s)),
    );
  };

  const onlineCount = statuses.filter((s) => s === 'online' || s === 'typing').length;

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={styles.head}>
        <Text style={[demoFont.title, { color: c.ink }]}>Ekip</Text>
        <View style={[styles.count, { backgroundColor: c.greenTint }]}>
          <Text style={[demoFont.tiny, { color: c.green }]}>{`${onlineCount} ÇEVRİMİÇİ`}</Text>
        </View>
      </View>
      <View style={{ gap: 8 }}>
        {MEMBERS.map((m, i) => {
          const status = statuses[i];
          return (
            <Pressable
              key={m.name}
              onPress={() => cycle(i)}
              accessibilityRole="button"
              accessibilityLabel={`${m.name}, ${LABEL[status]}. Durumu değiştir.`}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: c.plate, borderColor: c.rule, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <View style={[styles.avatar, { backgroundColor: c.cobaltTint }]}>
                <Text style={[demoFont.strong, { color: c.cobaltInk }]}>{m.initial}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[demoFont.strong, { color: c.ink }]} numberOfLines={1}>
                  {m.name}
                </Text>
                <Text style={[demoFont.small, { color: c.ink3 }]} numberOfLines={1}>
                  {m.role}
                </Text>
              </View>
              <View style={styles.statusPill}>
                <PresenceDot status={status} />
                <Text style={[demoFont.small, { color: c.ink2 }]}>{LABEL[status]}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={[demoFont.small, { color: c.ink3 }]}>Bir kişiye dokun, durumunu değiştir.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: space.s3,
    gap: 10,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  count: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.plate,
    borderWidth: 1.5,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 92,
    justifyContent: 'flex-end',
  },
  dotWrap: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
