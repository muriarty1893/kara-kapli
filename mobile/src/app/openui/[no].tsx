import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { OPENUI_CATALOG } from '../../lib/openuiCatalog';
import { Btn, Plate, TopBar } from '../../ui/components';
import { DemoStage } from '../../ui/openui/DemoStage';
import { Screen } from '../../ui/shell';
import { space, trUpper, useTheme } from '../../ui/theme';

export default function OpenUIDetailScreen() {
  const { c, type } = useTheme();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ no: string }>();
  const no = Number(params.no);
  const item = OPENUI_CATALOG.find((i) => i.no === no);

  if (!item) {
    return (
      <Screen header={<TopBar title="Deneme" back />}>
        <Plate style={{ padding: space.s4, gap: space.s3 }}>
          <Text style={[type.bodyStrong, { color: c.ink }]}>Bu deneme bulunamadı.</Text>
          <Text style={[type.bodySmall, { color: c.ink3 }]}>Katalogdan bir deneme seçin.</Text>
          <Btn label="Kataloğa dön" variant="outline" onPress={() => router.replace('/openui')} />
        </Plate>
      </Screen>
    );
  }

  return (
    <Screen header={<TopBar title={`Deneme ${item.no}`} back />}>
      <Plate style={{ padding: space.s4, gap: space.s3 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <View style={[styles.appPill, { backgroundColor: c.cobaltTint }]}>
            <Text style={[type.tag, { color: c.cobaltInk }]}>{trUpper(item.app)}</Text>
          </View>
          <Text style={[type.tag, { color: c.ink3 }]}>{`#${String(item.no).padStart(2, '0')}`}</Text>
          <Text style={[type.tag, { color: c.ink3 }]}>{`· ${item.uiType}`}</Text>
        </View>
        <Text style={[type.titleMedium, { color: c.ink }]}>{item.title}</Text>
        <Text style={[type.bodySmall, { color: c.ink2 }]}>{item.description}</Text>
      </Plate>
      <DemoStage no={item.no} active={focused} height={420} />
      <Plate tone="quiet" style={{ padding: space.s4, gap: space.s4 }}>
        <View style={{ gap: 6 }}>
          <Text style={[type.tag, { color: c.ink3, letterSpacing: 1 }]}>KULLANIM FİKRİ</Text>
          <Text style={[type.bodySmall, { color: c.ink2 }]}>{item.usageIdea}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s4 }}>
          <View style={{ gap: 2, minWidth: 80 }}>
            <Text style={[type.tag, { color: c.ink3, letterSpacing: 1 }]}>SÜRE</Text>
            <Text style={[type.bodyStrong, { color: c.ink, fontSize: 16 }]}>{`${item.durationSec} sn`}</Text>
          </View>
          <View style={{ gap: 2, minWidth: 80 }}>
            <Text style={[type.tag, { color: c.ink3, letterSpacing: 1 }]}>ÖNCELİK</Text>
            <Text style={[type.bodyStrong, { color: c.ink, fontSize: 16 }]}>{item.priority}</Text>
          </View>
          <View style={{ gap: 2, minWidth: 100 }}>
            <Text style={[type.tag, { color: c.ink3, letterSpacing: 1 }]}>OPENUI ID</Text>
            <Text style={[type.bodyStrong, { color: c.ink, fontSize: 16 }]}>{item.openuiId}</Text>
          </View>
        </View>
      </Plate>
      <Text style={[type.bodySmall, { color: c.ink3, textAlign: 'center' }]}>
        Bu bir tasarım denemesidir; gerçek kayıt oluşturmaz.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  appPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
});
