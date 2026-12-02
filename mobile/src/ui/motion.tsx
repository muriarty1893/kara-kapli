import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

/** True when the phone asks for less motion; animations then jump straight to the end. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

/**
 * Gives its child a short bounce each time `trigger` changes, e.g. the cart total when a
 * product is added, so a tap visibly "lands". Nothing moves on the first render.
 */
export function Pop(props: { trigger: unknown; children: ReactNode; style?: StyleProp<ViewStyle>; scale?: number }) {
  const reduced = useReducedMotion();
  const [s] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) return;
    s.setValue(1);
    Animated.sequence([
      Animated.timing(s, { toValue: props.scale ?? 1.12, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(s, { toValue: 1, friction: 4, tension: 160, useNativeDriver: true }),
    ]).start();
  }, [props.trigger, reduced, s, props.scale]);
  return <Animated.View style={[props.style, { transform: [{ scale: s }] }]}>{props.children}</Animated.View>;
}
