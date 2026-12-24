import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components';
import { useReducedMotion } from '../motion';
import { radius, space, useTheme } from '../theme';
import { demoFont, MiniBtn, type DemoProps } from './kit';

const TARGET = 12486047;
const TITLE = 'Yatırım Fonları';

function formatKurus(k: number) {
  const lira = String(Math.floor(k / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const cents = String(k % 100).padStart(2, '0');
  return `₺${lira},${cents}`;
}

export default function FundTitleDemo({ active = true }: DemoProps) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [amount, setAmount] = useState(0);
  const [run, setRun] = useState(0);
  const [titleAnim] = useState(() => new Animated.Value(1));
  const [countAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!active) return;
    if (reduced) {
      titleAnim.setValue(1);
      countAnim.setValue(TARGET);
      return;
    }
    titleAnim.setValue(0);
    countAnim.setValue(0);
    const listener = countAnim.addListener(({ value }) => setAmount(Math.round(value)));
    const anim = Animated.parallel([
      Animated.timing(titleAnim, { toValue: 1, duration: 850, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(countAnim, { toValue: TARGET, duration: 1150, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]);
    anim.start();
    return () => {
      anim.stop();
      countAnim.removeListener(listener);
    };
  }, [active, countAnim, reduced, run, titleAnim]);

  const letters = Array.from(TITLE);

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={[styles.card, { backgroundColor: c.cobaltDeep, borderColor: c.cobalt }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={[demoFont.tiny, { color: c.onCobalt2 }]}>NAVİ PORTFÖY</Text>
          <View style={[styles.liveDot, { backgroundColor: '#f2b544' }]} />
        </View>
        <View style={styles.titleRow}>
          {letters.map((ch, i) => (
            <Animated.Text
              key={`${ch}-${i}`}
              style={[
                styles.letter,
                {
                  color: '#ffffff',
                  opacity: reduced
                    ? 1
                    : titleAnim.interpolate({ inputRange: [i * 0.04, i * 0.04 + 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
                  transform: [
                    {
                      translateY: reduced
                        ? 0
                        : titleAnim.interpolate({ inputRange: [i * 0.04, i * 0.04 + 0.3], outputRange: [14, 0], extrapolate: 'clamp' }),
                    },
                  ],
                },
              ]}
            >
              {ch === ' ' ? '\u00A0' : ch}
            </Animated.Text>
          ))}
        </View>
        <View style={{ gap: 2 }}>
          <Text style={[demoFont.small, { color: c.onCobalt2 }]}>Toplam değer</Text>
          <Text style={[styles.amount, { color: '#ffffff' }]}>{formatKurus(reduced ? TARGET : amount)}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={styles.changePill}>
            <Icon name="trending-up" size={14} color="#7ed99a" />
            <Text style={[demoFont.small, { color: '#7ed99a' }]}>+%2,4 bugün</Text>
          </View>
          <Text style={[demoFont.small, { color: c.onCobalt2 }]}>12 fon</Text>
        </View>
      </View>
      <View style={styles.footer}>
        <Text style={[demoFont.small, { color: c.ink3 }]}>Harfler sırayla yükseliyor.</Text>
        <MiniBtn
          label="Baştan"
          icon="replay"
          tone="ghost"
          onPress={() => {
            setAmount(0);
            setRun((r) => r + 1);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: space.s3,
    gap: 10,
  },
  card: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: space.s4,
    justifyContent: 'space-between',
    gap: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'nowrap',
  },
  letter: {
    fontFamily: demoFont.title.fontFamily,
    fontSize: 26,
    lineHeight: 32,
  },
  amount: {
    fontFamily: demoFont.amount.fontFamily,
    fontSize: 32,
    lineHeight: 38,
    fontVariant: ['tabular-nums'],
  },
  changePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(126,217,154,0.16)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
