import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { Icon, type IconName } from '../components';
import { radius, space, useTheme } from '../theme';
import { demoFont, MiniBtn, useToggleAnim, type DemoProps } from './kit';

type BlockType = 'heading' | 'text' | 'todo' | 'image';
type PageBlock = { id: number; type: BlockType; content: string };

const BLOCK_TYPES: { type: BlockType; label: string; desc: string; icon: IconName; content: string }[] = [
  { type: 'heading', label: 'Başlık', desc: 'Büyük bölüm başlığı', icon: 'format-title', content: 'Yeni başlık' },
  { type: 'text', label: 'Metin', desc: 'Serbest paragraf', icon: 'text-box-outline', content: 'Yeni metin bloğu' },
  { type: 'todo', label: 'Kontrol listesi', desc: 'Maddeli görevler', icon: 'checkbox-marked-outline', content: 'Yeni görev' },
  { type: 'image', label: 'Görsel', desc: 'Küçük bir görsel alanı', icon: 'image-outline', content: 'Görsel alanı' },
];

const INITIAL: PageBlock[] = [
  { id: 1, type: 'heading', content: 'Haftalık plan' },
  { id: 2, type: 'text', content: 'Bu sayfaya blok ekleyerek başla.' },
];

export default function AddBlocksSheetDemo({ active = true }: DemoProps) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [blocks, setBlocks] = useState<PageBlock[]>(INITIAL);
  const nextId = useRef(3);
  const scroll = useRef<ScrollViewInstance>(null);
  const sheetAnim = useToggleAnim(open, 300, true);

  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setOpen(true), 650);
    return () => clearTimeout(t);
  }, [active]);

  const close = () => {
    void Haptics.selectionAsync().catch(() => {});
    setOpen(false);
  };

  const addBlock = (type: (typeof BLOCK_TYPES)[number]) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setBlocks((prev) => [...prev, { id: nextId.current++, type: type.type, content: type.content }]);
    setOpen(false);
  };

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={[styles.card, { backgroundColor: c.plate, borderColor: c.rule }]}>
        <View style={styles.head}>
          <View style={{ gap: 1 }}>
            <Text style={[demoFont.tiny, { color: c.ink3 }]}>UNIVERSE · SAYFA</Text>
            <Text style={[demoFont.strong, { color: c.ink, fontSize: 15 }]} numberOfLines={1}>
              Haftalık plan
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={[styles.countPill, { backgroundColor: c.cobaltTint }]}>
              <Text style={[demoFont.tiny, { color: c.cobaltInk }]}>{`${blocks.length} BLOK`}</Text>
            </View>
            <MiniBtn label="Blok ekle" icon="plus" tone="primary" onPress={() => setOpen(true)} />
          </View>
        </View>
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {blocks.map((b) => (
            <View key={b.id} style={[styles.block, { backgroundColor: c.ground, borderColor: c.rule }]}>
              {b.type === 'heading' && (
                <Text style={[demoFont.title, { color: c.ink, fontSize: 16, lineHeight: 20 }]}>{b.content}</Text>
              )}
              {b.type === 'text' && <Text style={[demoFont.small, { color: c.ink2, lineHeight: 17 }]}>{b.content}</Text>}
              {b.type === 'todo' && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name="checkbox-blank-outline" size={16} color={c.ink3} />
                  <Text style={[demoFont.small, { color: c.ink2 }]}>{b.content}</Text>
                </View>
              )}
              {b.type === 'image' && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 34 }}>
                  <View style={[styles.imageThumb, { backgroundColor: c.cobaltTint }]}>
                    <Icon name="image-outline" size={17} color={c.cobaltInk} />
                  </View>
                  <Text style={[demoFont.small, { color: c.ink2 }]}>{b.content}</Text>
                </View>
              )}
            </View>
          ))}
        </ScrollView>

        <Pressable
          onPress={close}
          pointerEvents={open ? 'auto' : 'none'}
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Sayfaya dön"
        >
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim, opacity: sheetAnim }]} />
        </Pressable>

        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          style={[
            styles.sheet,
            {
              backgroundColor: c.plate,
              borderColor: c.rule,
              transform: [{ translateY: sheetAnim.interpolate({ inputRange: [0, 1], outputRange: [290, 0] }) }],
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: c.ruleStrong }]} />
          <View style={styles.sheetHead}>
            <Text style={[demoFont.title, { color: c.ink, fontSize: 18, lineHeight: 23 }]}>Blok ekle</Text>
            <Pressable
              onPress={close}
              style={[styles.close, { backgroundColor: c.ground, borderColor: c.rule }]}
              accessibilityRole="button"
              accessibilityLabel="Sayfayı kapat"
            >
              <Icon name="close" size={16} color={c.ink2} />
            </Pressable>
          </View>
          <View style={{ gap: 6 }}>
            {BLOCK_TYPES.map((type) => (
              <Pressable
                key={type.type}
                onPress={() => addBlock(type)}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: c.ground, borderColor: c.rule, opacity: pressed ? 0.78 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${type.label}: ${type.desc}`}
              >
                <View style={[styles.optionIcon, { backgroundColor: c.cobaltTint }]}>
                  <Icon name={type.icon} size={19} color={c.cobaltInk} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[demoFont.label, { color: c.ink }]} numberOfLines={1}>
                    {type.label}
                  </Text>
                  <Text style={[demoFont.small, { color: c.ink3 }]} numberOfLines={1}>
                    {type.desc}
                  </Text>
                </View>
                <Icon name="plus" size={18} color={c.cobaltInk} />
              </Pressable>
            ))}
          </View>
        </Animated.View>
      </View>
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
    borderRadius: radius.plate,
    borderWidth: 1.5,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 8,
  },
  block: {
    borderRadius: radius.sm,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  imageThumb: {
    width: 42,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheet: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 12,
    gap: 8,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  close: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    height: 42,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  optionIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
