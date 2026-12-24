import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components';
import { radius, useTheme } from '../theme';
import { demoFont, MiniBtn, TypingDots, type DemoProps } from './kit';

const FULL = 'Siparişiniz yola çıktı, tahmini varış 14:30.';

export default function TypingChatDemo({ active = true }: DemoProps) {
  const { c } = useTheme();
  const [count, setCount] = useState(0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (!active) return;
    let i = 0;
    let restart: ReturnType<typeof setTimeout> | null = null;
    const id = setInterval(() => {
      i += 1;
      setCount(i);
      if (i >= FULL.length) {
        clearInterval(id);
        restart = setTimeout(() => {
          setCount(0);
          setRun((r) => r + 1);
        }, 2400);
      }
    }, 55);
    return () => {
      clearInterval(id);
      if (restart) clearTimeout(restart);
    };
  }, [active, run]);

  const done = count >= FULL.length;
  const shown = FULL.slice(0, Math.min(count, FULL.length));

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={[styles.head, { backgroundColor: c.plate, borderColor: c.rule }]}>
        <View style={[styles.avatar, { backgroundColor: c.mustard }]}>
          <Text style={[demoFont.title, { color: c.cobaltDeep }]}>H</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[demoFont.strong, { color: c.ink }]}>Honk</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {!done && <TypingDots color={c.mustardInk} size={5} />}
            <Text style={[demoFont.small, { color: c.ink3 }]}>{done ? 'Çevrimiçi' : 'yazıyor...'}</Text>
          </View>
        </View>
        <View style={[styles.livePill, { backgroundColor: c.mustardTint }]}>
          <Text style={[demoFont.tiny, { color: c.mustardInk }]}>CANLI</Text>
        </View>
      </View>
      <View style={styles.chat}>
        <View style={[styles.outBubble, { backgroundColor: c.cobalt }]}>
          <Text style={[demoFont.body, { color: '#ffffff' }]}>Yola çıktı mı?</Text>
        </View>
        <View style={[styles.inBubble, { backgroundColor: c.plate, borderColor: c.rule }]}>
          {count === 0 ? (
            <View style={{ height: 22, justifyContent: 'center' }}>
              <TypingDots color={c.ink3} />
            </View>
          ) : (
            <Text style={[demoFont.body, { color: c.ink }]}>
              {shown}
              {!done && <Text style={{ color: c.cobalt }}>▍</Text>}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.footer}>
        {done ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="check-circle" size={18} color={c.green} />
            <Text style={[demoFont.label, { color: c.green }]}>İletildi</Text>
          </View>
        ) : (
          <Text style={[demoFont.small, { color: c.ink3 }]}>Mesaj canlı büyüyor...</Text>
        )}
        <MiniBtn
          label="Baştan"
          icon="replay"
          tone="ghost"
          onPress={() => {
            setCount(0);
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
  livePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  chat: {
    flex: 1,
    justifyContent: 'flex-end',
    gap: 8,
  },
  outBubble: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderBottomRightRadius: 4,
  },
  inBubble: {
    alignSelf: 'flex-start',
    maxWidth: '88%',
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    borderBottomLeftRadius: 4,
    borderWidth: 1.5,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
});
