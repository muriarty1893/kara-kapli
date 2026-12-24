import { router, useIsFocused } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type ListRenderItemInfo, type ListViewToken } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OPENUI_CATALOG, type OpenUICatalogItem } from '../../lib/openuiCatalog';
import { Icon, Plate, TopBar } from '../../ui/components';
import { DemoStage } from '../../ui/openui/DemoStage';
import { OPENUI_DEMOS, OPENUI_READY_COUNT } from '../../ui/openui';
import { Screen } from '../../ui/shell';
import { font, radius, space, trUpper, useTheme } from '../../ui/theme';

const PRIORITY_COLOR = { Yüksek: 'red', Orta: 'mustard', Düşük: 'ink3' } as const;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 25, minimumViewTime: 120 };

function CatalogCard({ item, active }: { item: OpenUICatalogItem; active: boolean }) {
  const { c, type } = useTheme();
  const ready = OPENUI_DEMOS[item.no] !== undefined;
  const go = () => router.push(`/openui/${item.no}`);
  if (!ready) {
    return (
      <Pressable
        onPress={go}
        style={({ pressed }) => [
          styles.pending,
          { backgroundColor: c.plate, borderColor: c.rule, opacity: pressed ? 0.8 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${item.title} ayrıntıları`}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
          <Text style={[type.tag, { color: c.ink3 }]}>{`#${String(item.no).padStart(2, '0')} · ${trUpper(item.app)}`}</Text>
          <View style={[styles.soonPill, { backgroundColor: c.ground2 }]}>
            <Text style={[type.tag, { color: c.ink3, fontSize: 11 }]}>SIRADA</Text>
          </View>
        </View>
        <Text style={[type.bodySmall, { color: c.ink2 }]} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={[type.bodySmall, { color: c.ink3 }]} numberOfLines={2}>
          {item.description}
        </Text>
      </Pressable>
    );
  }
  return (
    <Plate style={{ padding: space.s3, gap: space.s3, marginBottom: space.s4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s2, paddingHorizontal: 2 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[type.tag, { color: c.cobaltInk }]} numberOfLines={1}>
              {`#${String(item.no).padStart(2, '0')} · ${trUpper(item.app)}`}
            </Text>
            <View style={[styles.priorityDot, { backgroundColor: c[PRIORITY_COLOR[item.priority]] }]} />
          </View>
          <Text style={[type.bodyStrong, { color: c.ink }]} numberOfLines={1}>
            {item.title}
          </Text>
        </View>
        <Pressable
          onPress={go}
          style={({ pressed }) => [
            styles.openBtn,
            { backgroundColor: c.cobaltTint, opacity: pressed ? 0.75 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${item.title} denemesini büyüt`}
        >
          <Icon name="arrow-expand" size={18} color={c.cobaltInk} />
        </Pressable>
      </View>
      <DemoStage no={item.no} active={active} height={340} />
      <Pressable
        onPress={go}
        style={({ pressed }) => [
          { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2, opacity: pressed ? 0.75 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${item.title} ayrıntıları`}
      >
        <Text style={[type.bodySmall, { color: c.cobaltInk, flex: 1 }]} numberOfLines={1}>
          {item.description}
        </Text>
        <Icon name="chevron-right" size={20} color={c.cobaltInk} />
      </Pressable>
    </Plate>
  );
}

export default function OpenUICatalogScreen() {
  const { c, type } = useTheme();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [filter, setFilter] = useState<'live' | 'all'>('live');
  const [visible, setVisible] = useState<Set<number>>(() => new Set());

  const items = useMemo(
    () => (filter === 'live' ? OPENUI_CATALOG.filter((i) => OPENUI_DEMOS[i.no] !== undefined) : OPENUI_CATALOG),
    [filter],
  );

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      const next = new Set<number>();
      for (const v of viewableItems) {
        if (v.isViewable && v.item) next.add((v.item as OpenUICatalogItem).no);
      }
      setVisible(next);
    },
    [setVisible],
  );

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<OpenUICatalogItem>) => (
      <CatalogCard item={item} active={focused && visible.has(item.no)} />
    ),
    [focused, visible],
  );

  const ready = OPENUI_READY_COUNT;
  const total = OPENUI_CATALOG.length;

  return (
    <Screen header={<TopBar title="Canlı Katalog" back />} scroll={false}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.no)}
        renderItem={renderItem}
        extraData={{ filter, focused, visible }}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={VIEWABILITY_CONFIG}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: space.s4, paddingBottom: insets.bottom + space.s6 }}
        ListHeaderComponent={
          <View style={{ gap: space.s3, marginBottom: space.s4 }}>
            <View style={{ gap: 4 }}>
              <Text style={[type.tag, { color: c.cobaltInk, letterSpacing: 1 }]}>OPENUI · TASARIM LABORATUVARI</Text>
              <Text style={[type.headlineSmall, { color: c.ink }]}>Canlı denemeler</Text>
              <Text style={[type.bodySmall, { color: c.ink2 }]}>
                {`OpenUI Katalog Takip dosyasındaki ${total} etkileşimden ${ready} tanesi burada canlı çalışıyor. Bir karta dokununca tam ekran açılır.`}
              </Text>
            </View>
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[type.bodyStrong, { color: c.ink, fontSize: 16 }]}>{`${ready} / ${total} canlı`}</Text>
                <Text style={[type.tag, { color: c.ink3 }]}>{"10'AR 10'AR"}</Text>
              </View>
              <View style={[styles.track, { backgroundColor: c.rule }]}>
                <View style={{ flex: ready, backgroundColor: c.cobalt }} />
                <View style={{ flex: total - ready }} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: space.s2 }}>
              {(
                [
                  { key: 'live', label: `Canlı (${ready})` },
                  { key: 'all', label: `Tümü (${total})` },
                ] as const
              ).map((option) => {
                const on = filter === option.key;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setFilter(option.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    style={({ pressed }) => [
                      styles.filterPill,
                      {
                        backgroundColor: on ? c.cobalt : c.plate,
                        borderColor: on ? c.cobalt : c.rule,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Text style={[type.bodySmall, { fontFamily: font.semibold, color: on ? c.onCobalt : c.ink2 }]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  openBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pending: {
    borderRadius: radius.plate,
    borderWidth: 1.5,
    padding: space.s3,
    gap: 4,
    marginBottom: space.s4,
  },
  priorityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  soonPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  filterPill: {
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
