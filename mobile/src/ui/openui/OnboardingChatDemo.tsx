import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { Icon } from '../components';
import { useReducedMotion } from '../motion';
import { radius, useTheme } from '../theme';
import { demoFont, MiniBtn, TypingDots } from './kit';

type Msg = { id: number; from: 'bot' | 'user'; text: string };

const STEPS = [
  { q: 'Merhaba! Ben Klima. İşletmenizi tanıyalım: ne satıyorsunuz?', options: ['Ürün', 'Hizmet', 'İkisi de'] },
  { q: 'Anladım. Kayıtları nasıl tutmak istersiniz?', options: ['Hızlı', 'Detaylı'] },
  { q: 'Harika! Kurulum tamam. Sizi içeri alıyorum.', options: [] as string[] },
];

function Bubble({ from, text }: { from: 'bot' | 'user'; text: string }) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [enter] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    if (reduced) return;
    const anim = Animated.timing(enter, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [enter, reduced]);
  return (
    <Animated.View
      style={{
        alignSelf: from === 'user' ? 'flex-end' : 'flex-start',
        maxWidth: '86%',
        opacity: enter,
        transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
      }}
    >
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: from === 'user' ? c.cobalt : c.plate,
            borderColor: from === 'user' ? c.cobalt : c.rule,
            borderBottomRightRadius: from === 'user' ? 4 : radius.sm,
            borderBottomLeftRadius: from === 'user' ? radius.sm : 4,
          },
        ]}
      >
        <Text style={[demoFont.body, { color: from === 'user' ? '#ffffff' : c.ink }]}>{text}</Text>
      </View>
    </Animated.View>
  );
}

export default function OnboardingChatDemo() {
  const { c } = useTheme();
  const [messages, setMessages] = useState<Msg[]>([{ id: 0, from: 'bot', text: STEPS[0].q }]);
  const [step, setStep] = useState(0);
  const [typing, setTyping] = useState(false);
  const nextId = useRef(1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const answer = (option: string) => {
    if (typing || step >= STEPS.length - 1) return;
    void Haptics.selectionAsync().catch(() => {});
    const next = STEPS[step + 1];
    setMessages((prev) => [...prev, { id: nextId.current++, from: 'user', text: option }]);
    setTyping(true);
    timer.current = setTimeout(() => {
      setMessages((prev) => [...prev, { id: nextId.current++, from: 'bot', text: next.q }]);
      setStep((s) => s + 1);
      setTyping(false);
      void Haptics.selectionAsync().catch(() => {});
    }, 700);
  };

  const restart = () => {
    if (timer.current) clearTimeout(timer.current);
    nextId.current = 1;
    setMessages([{ id: 0, from: 'bot', text: STEPS[0].q }]);
    setStep(0);
    setTyping(false);
  };

  const done = step === STEPS.length - 1 && !typing;
  const options = typing ? [] : STEPS[step]?.options ?? [];

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={[styles.head, { backgroundColor: c.plate, borderColor: c.rule }]}>
        <View style={[styles.avatar, { backgroundColor: c.cobalt }]}>
          <Text style={[demoFont.title, { color: '#ffffff' }]}>K</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[demoFont.strong, { color: c.ink }]}>Klima</Text>
          <Text style={[demoFont.small, { color: c.ink3 }]}>Kurulum sohbeti</Text>
        </View>
        <View style={[styles.stepPill, { backgroundColor: c.cobaltTint }]}>
          <Text style={[demoFont.tiny, { color: c.cobaltInk }]}>{`ADIM ${Math.min(step + 1, STEPS.length)}/${STEPS.length}`}</Text>
        </View>
      </View>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {messages.map((m) => (
          <Bubble key={m.id} from={m.from} text={m.text} />
        ))}
        {typing && (
          <View style={[styles.bubble, styles.typing, { backgroundColor: c.plate, borderColor: c.rule, borderBottomLeftRadius: 4 }]}>
            <TypingDots color={c.ink3} />
          </View>
        )}
      </ScrollView>
      {done ? (
        <View style={styles.footer}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="check-circle" size={18} color={c.green} />
            <Text style={[demoFont.label, { color: c.green }]}>Kurulum tamam</Text>
          </View>
          <MiniBtn label="Baştan" icon="replay" tone="ghost" onPress={restart} />
        </View>
      ) : (
        <View style={styles.options}>
          {options.map((option) => (
            <Pressable
              key={option}
              onPress={() => answer(option)}
              disabled={typing}
              accessibilityRole="button"
              accessibilityLabel={option}
              accessibilityState={{ disabled: typing }}
              style={({ pressed }) => [
                styles.option,
                {
                  borderColor: c.cobalt,
                  backgroundColor: c.plate,
                  opacity: typing ? 0.45 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <Text style={[demoFont.label, { color: c.cobaltInk }]}>{option}</Text>
            </Pressable>
          ))}
          {typing && <Text style={[demoFont.small, { color: c.ink3 }]}>Klima yazıyor...</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    padding: 12,
    gap: 8,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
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
  stepPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  bubble: {
    borderRadius: radius.sm,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  typing: {
    alignSelf: 'flex-start',
    height: 36,
    paddingVertical: 0,
    justifyContent: 'center',
    borderBottomLeftRadius: 4,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
  },
  option: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
