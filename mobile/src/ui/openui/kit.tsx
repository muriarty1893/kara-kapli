import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Icon, type IconName } from '../components';
import { useReducedMotion } from '../motion';
import { font, useTheme } from '../theme';

export type DemoProps = { active?: boolean };

export const demoFont = {
  title: { fontFamily: font.semibold, fontSize: 16, lineHeight: 21 } as TextStyle,
  body: { fontFamily: font.regular, fontSize: 14, lineHeight: 19 } as TextStyle,
  strong: { fontFamily: font.semibold, fontSize: 14, lineHeight: 19 } as TextStyle,
  label: { fontFamily: font.semibold, fontSize: 13, lineHeight: 17 } as TextStyle,
  small: { fontFamily: font.regular, fontSize: 12, lineHeight: 16 } as TextStyle,
  tiny: { fontFamily: font.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.5 } as TextStyle,
  plate: { fontFamily: font.plateBold, fontSize: 34, lineHeight: 38, letterSpacing: 1.2 } as TextStyle,
  amount: { fontFamily: font.semibold, fontSize: 22, lineHeight: 26, fontVariant: ['tabular-nums'] } as TextStyle,
};

export function useToggleAnim(open: boolean, duration = 280, useNativeDriver = true) {
  const reduced = useReducedMotion();
  const [v] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => {
    const anim = Animated.timing(v, {
      toValue: open ? 1 : 0,
      duration: reduced ? 0 : duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver,
    });
    anim.start();
    return () => anim.stop();
  }, [open, duration, useNativeDriver, reduced, v]);
  return v;
}

export function TypingDots({ color, size = 6 }: { color: string; size?: number }) {
  const reduced = useReducedMotion();
  const [dots] = useState(() => [new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]);
  useEffect(() => {
    if (reduced) return;
    const loops = dots.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 130),
          Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.delay((2 - i) * 130),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots, reduced]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {dots.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            opacity: reduced ? 0.6 : v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
            transform: [{ translateY: reduced ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) }],
          }}
        />
      ))}
    </View>
  );
}

type MiniTone = 'primary' | 'soft' | 'ghost';

export function MiniBtn(props: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  tone?: MiniTone;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { c } = useTheme();
  const tone = props.tone ?? 'soft';
  const bg = tone === 'primary' ? c.cobalt : tone === 'soft' ? c.plate : 'transparent';
  const fg = tone === 'primary' ? '#ffffff' : c.cobaltInk;
  const border = tone === 'soft' ? c.rule : 'transparent';
  return (
    <Pressable
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityState={{ disabled: !!props.disabled }}
      android_ripple={{ color: tone === 'primary' ? 'rgba(255,255,255,0.22)' : c.cobaltTint }}
      style={({ pressed }) => [
        kitStyles.miniBtn,
        { backgroundColor: bg, borderColor: border, opacity: props.disabled ? 0.45 : pressed ? 0.82 : 1 },
        props.style,
      ]}
    >
      {props.icon && <Icon name={props.icon} size={15} color={fg} />}
      <Text style={[demoFont.label, { color: fg }]} numberOfLines={1}>
        {props.label}
      </Text>
      {props.children}
    </Pressable>
  );
}

const kitStyles = StyleSheet.create({
  miniBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
