import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { Icon } from '../components';
import { radius, space, useTheme, type Colors } from '../theme';
import { demoFont, MiniBtn, useToggleAnim, type DemoProps } from './kit';

type ColorKey = keyof Pick<Colors, 'cobalt' | 'greenFill' | 'mustard' | 'redFill'>;
type Collection = { id: number; name: string; color: ColorKey; count: number };

const COLORS: { key: ColorKey; label: string }[] = [
  { key: 'cobalt', label: 'Kobalt' },
  { key: 'greenFill', label: 'Yeşil' },
  { key: 'mustard', label: 'Hardal' },
  { key: 'redFill', label: 'Kırmızı' },
];

const INITIAL: Collection[] = [
  { id: 1, name: 'Kahvaltı', color: 'cobalt', count: 4 },
  { id: 2, name: 'Tatlılar', color: 'mustard', count: 6 },
  { id: 3, name: 'İçecekler', color: 'greenFill', count: 3 },
];

export default function CreateCollectionSheetDemo({ active = true }: DemoProps) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [collections, setCollections] = useState<Collection[]>(INITIAL);
  const [name, setName] = useState('');
  const [color, setColor] = useState<ColorKey>('cobalt');
  const nextId = useRef(4);
  const scroll = useRef<ScrollViewInstance>(null);
  const sheetAnim = useToggleAnim(open, 300, true);

  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => setOpen(true), 650);
    return () => clearTimeout(t);
  }, [active]);

  const close = () => {
    Keyboard.dismiss();
    setOpen(false);
  };

  const create = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setCollections((prev) => [...prev, { id: nextId.current++, name: trimmed, color, count: 0 }]);
    setName('');
    Keyboard.dismiss();
    setOpen(false);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  return (
    <View style={[styles.root, { backgroundColor: c.ground }]}>
      <View style={[styles.card, { backgroundColor: c.plate, borderColor: c.rule }]}>
        <View style={styles.head}>
          <View style={{ gap: 1 }}>
            <Text style={[demoFont.tiny, { color: c.ink3 }]}>CANOPI</Text>
            <Text style={[demoFont.strong, { color: c.ink, fontSize: 15 }]}>Koleksiyonlar</Text>
          </View>
          <MiniBtn label="Yeni" icon="plus" tone="primary" onPress={() => setOpen(true)} />
        </View>
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
        >
          {collections.map((item) => (
            <View key={item.id} style={[styles.row, { backgroundColor: c.ground, borderColor: c.rule }]}>
              <View style={[styles.rowDot, { backgroundColor: c[item.color] }]} />
              <Text style={[demoFont.label, { color: c.ink, flex: 1 }]} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={[demoFont.small, { color: c.ink3 }]}>{`${item.count} tarif`}</Text>
            </View>
          ))}
        </ScrollView>

        <Pressable
          onPress={close}
          pointerEvents={open ? 'auto' : 'none'}
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Koleksiyon listesine dön"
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
              transform: [{ translateY: sheetAnim.interpolate({ inputRange: [0, 1], outputRange: [300, 0] }) }],
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: c.ruleStrong }]} />
          <View style={styles.sheetHead}>
            <Text style={[demoFont.title, { color: c.ink, fontSize: 18, lineHeight: 23 }]}>Koleksiyon oluştur</Text>
            <Pressable
              onPress={close}
              style={[styles.close, { backgroundColor: c.ground, borderColor: c.rule }]}
              accessibilityRole="button"
              accessibilityLabel="Formu kapat"
            >
              <Icon name="close" size={16} color={c.ink2} />
            </Pressable>
          </View>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Koleksiyon adı"
            placeholderTextColor={c.ink3}
            returnKeyType="done"
            onSubmitEditing={create}
            style={[styles.input, { backgroundColor: c.ground, borderColor: c.rule, color: c.ink }]}
            accessibilityLabel="Koleksiyon adı"
          />
          <View style={{ gap: 6 }}>
            <Text style={[demoFont.small, { color: c.ink3 }]}>Renk</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {COLORS.map((option) => {
                const selected = option.key === color;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => {});
                      setColor(option.key);
                    }}
                    style={[styles.swatchRing, { borderColor: selected ? c.ink : 'transparent' }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Renk: ${option.label}`}
                    accessibilityState={{ selected }}
                  >
                    <View style={[styles.swatch, { backgroundColor: c[option.key], borderColor: c.rule }]} />
                  </Pressable>
                );
              })}
            </View>
          </View>
          <MiniBtn
            label="Koleksiyon oluştur"
            icon="plus"
            tone="primary"
            disabled={!name.trim()}
            onPress={create}
            style={{ height: 44 }}
          />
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
  },
  row: {
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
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
  input: {
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    fontFamily: demoFont.body.fontFamily,
    fontSize: 14,
  },
  swatchRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
  },
});
