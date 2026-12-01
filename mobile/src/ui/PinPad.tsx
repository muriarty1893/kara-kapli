import * as Haptics from 'expo-haptics';
import { useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { space, useTheme } from './theme';

export function PinDots(props: { length: number; wrongKey: number }) {
  const shake = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!props.wrongKey) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (reduced) return;
      Animated.sequence(
        [-10, 10, -8, 8, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 60, useNativeDriver: true })),
      ).start();
    });
  }, [props.wrongKey]);
  return (
    <Animated.View style={[styles.dots, { transform: [{ translateX: shake }] }]} accessible accessibilityLabel={`${props.length} rakam girildi`}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.dot, i < props.length && { backgroundColor: '#fff' }]} />
      ))}
    </Animated.View>
  );
}

export function PinPad(props: { onDigit: (d: string) => void; onDelete: () => void; extra?: ReactNode; canDelete: boolean }) {
  const { type } = useTheme();
  const key = (d: string) => (
    <Pressable
      key={d}
      onPress={() => {
        void Haptics.selectionAsync();
        props.onDigit(d);
      }}
      accessibilityRole="button"
      accessibilityLabel={d}
      android_ripple={{ color: 'rgba(255,255,255,0.3)', borderless: true, radius: 42 }}
      style={styles.key}
    >
      <Text style={[type.headline, { color: '#fff' }]}>{d}</Text>
    </Pressable>
  );
  return (
    <View style={styles.pad}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map(key)}
      <View style={styles.slot}>{props.extra}</View>
      {key('0')}
      <View style={styles.slot}>
        <Pressable
          onPress={props.onDelete}
          disabled={!props.canDelete}
          accessibilityRole="button"
          accessibilityLabel="Son rakamı sil"
          android_ripple={{ color: 'rgba(255,255,255,0.3)', borderless: true, radius: 42 }}
          style={[styles.plainKey, { opacity: props.canDelete ? 1 : 0.4 }]}
        >
          <Text style={[type.label, { color: '#fff' }]}>Sil</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function PlainKey(props: { label: string; onPress: () => void }) {
  const { type } = useTheme();
  return (
    <Pressable onPress={props.onPress} accessibilityRole="button" android_ripple={{ color: 'rgba(255,255,255,0.3)', borderless: true, radius: 42 }} style={styles.plainKey}>
      <Text style={[type.label, { color: '#fff', textAlign: 'center', fontSize: 16 }]}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', gap: space.s4, justifyContent: 'center', marginTop: space.s5, marginBottom: space.s2 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: '#fff' },
  pad: { flexDirection: 'row', flexWrap: 'wrap', width: 3 * 84 + 2 * 24, justifyContent: 'space-between', rowGap: space.s4, marginTop: space.s4 },
  key: { width: 84, height: 84, borderRadius: 42, borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  slot: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
  plainKey: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
});
