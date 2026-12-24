import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components';
import { space, useTheme } from '../theme';
import { demoFont, MiniBtn, useToggleAnim } from './kit';

export default function EventCardMorphDemo() {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [joined, setJoined] = useState(false);
  const morph = useToggleAnim(open, 360, false);

  const openCard = () => {
    void Haptics.selectionAsync().catch(() => {});
    setOpen(true);
  };

  const toggleJoin = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setJoined((v) => !v);
  };

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <Animated.View
        style={[
          styles.card,
          {
            backgroundColor: c.plate,
            borderColor: c.rule,
            borderRadius: morph.interpolate({ inputRange: [0, 1], outputRange: [22, 16] }),
            marginTop: morph.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }),
            marginBottom: morph.interpolate({ inputRange: [0, 1], outputRange: [46, 0] }),
            marginHorizontal: morph.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }),
            transform: [{ scale: morph.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
          },
        ]}
      >
        <Pressable
          onPress={openCard}
          disabled={open}
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityLabel="Mahalle Kahvaltısı etkinlik kartı"
          accessibilityHint={open ? undefined : 'Ayrıntıları görmek için büyüt'}
          accessibilityState={{ expanded: open }}
        >
          <Animated.View
            style={[styles.hero, { backgroundColor: c.cobaltDeep, height: morph.interpolate({ inputRange: [0, 1], outputRange: [112, 106] }) }]}
          >
            <View style={styles.heroRing} pointerEvents="none" />
            <View style={styles.dateBlock}>
              <Text style={[demoFont.plate, { color: '#ffffff', fontSize: 44, lineHeight: 46 }]}>29</Text>
              <Text style={[demoFont.tiny, { color: c.onCobalt2 }]}>CUMARTESİ</Text>
            </View>
            <View style={styles.heroIcon}>
              <Icon name="calendar-month-outline" size={28} color="#ffffff" />
            </View>
          </Animated.View>
          <View style={styles.body}>
            <Text style={[demoFont.title, { color: c.ink, fontSize: 18, lineHeight: 23 }]}>Mahalle Kahvaltısı</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="clock-outline" size={14} color={c.ink3} />
              <Text style={[demoFont.small, { color: c.ink2 }]}>09:30 · Kahve Durağı</Text>
            </View>
            <Animated.View
              style={{
                maxHeight: morph.interpolate({ inputRange: [0, 1], outputRange: [0, 82], extrapolate: 'clamp' }),
                opacity: morph.interpolate({ inputRange: [0.25, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
                overflow: 'hidden',
              }}
            >
              <View style={{ paddingTop: 6, gap: 8 }}>
                <Text style={[demoFont.small, { color: c.ink2, lineHeight: 17 }]}>
                  Komşularla açık havada kahvaltı. Çocuklar için oyun alanı var.
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="map-marker-outline" size={14} color={c.cobaltInk} />
                  <Text style={[demoFont.small, { color: c.cobaltInk }]}>Kadıköy · 12 kişi katılıyor</Text>
                </View>
              </View>
            </Animated.View>
          </View>
        </Pressable>
        {open ? (
          <View style={[styles.footerRow, { borderTopColor: c.rule }]}>
            <MiniBtn label="Geri" icon="arrow-collapse" tone="soft" onPress={() => setOpen(false)} />
            <MiniBtn
              label={joined ? 'Katıldın' : 'Katıl'}
              icon={joined ? 'check-circle' : 'check'}
              tone="primary"
              onPress={toggleJoin}
            />
          </View>
        ) : (
          <Pressable
            onPress={openCard}
            style={[styles.footerRow, { borderTopColor: c.rule }]}
            accessibilityRole="button"
            accessibilityLabel="Kartı büyüt"
          >
            <Text style={[demoFont.small, { color: c.ink3 }]}>Kartı büyütmek için dokun</Text>
            <Icon name="arrow-expand" size={16} color={c.cobaltInk} />
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: space.s3,
  },
  card: {
    flex: 1,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  hero: {
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  heroRing: {
    position: 'absolute',
    right: -28,
    top: -36,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  dateBlock: {
    gap: 0,
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 5,
  },
  footerRow: {
    height: 44,
    paddingHorizontal: 12,
    borderTopWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
