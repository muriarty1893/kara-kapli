import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../components';
import { radius, space, useTheme, type Colors } from '../theme';
import { demoFont, useToggleAnim, type DemoProps } from './kit';

type Action = { key: string; label: string; icon: IconName; done: string; tone: keyof Pick<Colors, 'cobalt' | 'greenFill' | 'cobaltDeep'> };

const ACTIONS: Action[] = [
  { key: 'task', label: 'Yeni görev', icon: 'checkbox-marked-outline', done: 'Yeni görev eklendi', tone: 'cobalt' },
  { key: 'remind', label: 'Hatırlatıcı', icon: 'bell-plus-outline', done: 'Hatırlatıcı kuruldu', tone: 'greenFill' },
  { key: 'note', label: 'Not ekle', icon: 'note-text-outline', done: 'Not kaydedildi', tone: 'cobaltDeep' },
];

export default function QuickActionsDemo({ active = true }: DemoProps) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fabAnim = useToggleAnim(open, 240, true);
  const menuAnim = useToggleAnim(open, 300, true);

  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setOpen(true), 700);
    return () => clearTimeout(t);
  }, [active]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const toggle = () => {
    void Haptics.selectionAsync().catch(() => {});
    setOpen((v) => !v);
  };

  const runAction = (action: Action) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setOpen(false);
    setToast(action.done);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1900);
  };

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={[styles.board, { backgroundColor: c.plate, borderColor: c.rule }]}>
        <View style={styles.boardHead}>
          <View style={{ gap: 2 }}>
            <Text style={[demoFont.tiny, { color: c.ink3 }]}>AMIE</Text>
            <Text style={[demoFont.title, { color: c.ink, fontSize: 19, lineHeight: 24 }]}>Bugünün notları</Text>
          </View>
          <View style={[styles.statePill, { backgroundColor: c.cobaltTint }]}>
            <Text style={[demoFont.tiny, { color: c.cobaltInk }]}>{open ? 'MENÜ AÇIK' : 'HAZIR'}</Text>
          </View>
        </View>
        <View style={{ gap: 8 }}>
          {['Süt al', 'Toplantı notu'].map((text) => (
            <View key={text} style={[styles.noteRow, { borderColor: c.rule, backgroundColor: c.ground }]}>
              <Icon name="checkbox-blank-circle-outline" size={17} color={c.ink3} />
              <Text style={[demoFont.body, { color: c.ink2, flex: 1 }]} numberOfLines={1}>
                {text}
              </Text>
            </View>
          ))}
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[demoFont.small, { color: c.ink3, textAlign: 'center' }]}>Artıya dokun, hızlı işlemler açılsın.</Text>
        </View>

        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          style={[
            styles.menu,
            {
              opacity: menuAnim,
              transform: [
                { translateY: menuAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
                { scale: menuAnim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
              ],
            },
          ]}
        >
          {ACTIONS.map((action) => (
            <Pressable
              key={action.key}
              onPress={() => runAction(action)}
              style={({ pressed }) => [styles.actionRow, { opacity: pressed ? 0.78 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <View style={[styles.actionLabel, { backgroundColor: c.plate, borderColor: c.rule }]}>
                <Text style={[demoFont.label, { color: c.ink }]}>{action.label}</Text>
              </View>
              <View style={[styles.actionCircle, { backgroundColor: c[action.tone] }]}>
                <Icon name={action.icon} size={20} color="#ffffff" />
              </View>
            </Pressable>
          ))}
        </Animated.View>

        <Pressable
          onPress={toggle}
          style={({ pressed }) => [styles.fab, { backgroundColor: c.cobalt, opacity: pressed ? 0.86 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={open ? 'Hızlı işlemleri kapat' : 'Hızlı işlemleri aç'}
          accessibilityState={{ expanded: open }}
        >
          <Animated.View
            style={{
              transform: [{ rotate: fabAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }],
            }}
          >
            <Icon name="plus" size={27} color="#ffffff" />
          </Animated.View>
        </Pressable>

        {toast && (
          <View style={[styles.toast, { backgroundColor: c.cobaltDeep }]}>
            <Icon name="check-circle" size={16} color="#86d9a2" />
            <Text style={[demoFont.small, { color: '#ffffff' }]} numberOfLines={1}>
              {toast}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: space.s3,
  },
  board: {
    flex: 1,
    borderRadius: radius.plate,
    borderWidth: 1.5,
    padding: 14,
    gap: 10,
    overflow: 'hidden',
  },
  boardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  noteRow: {
    height: 38,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  menu: {
    position: 'absolute',
    right: 14,
    bottom: 78,
    alignItems: 'flex-end',
    gap: 8,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  actionLabel: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fab: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toast: {
    position: 'absolute',
    left: 12,
    right: 78,
    bottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
  },
});
