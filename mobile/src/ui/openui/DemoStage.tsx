import { StyleSheet, Text, View } from 'react-native';
import { OPENUI_CATALOG } from '../../lib/openuiCatalog';
import { radius, useTheme } from '../theme';
import { OPENUI_DEMOS } from './index';
import { demoFont } from './kit';

export function DemoStage({ no, active = true, height = 340 }: { no: number; active?: boolean; height?: number }) {
  const { c } = useTheme();
  const Demo = OPENUI_DEMOS[no];
  const item = OPENUI_CATALOG.find((i) => i.no === no);
  if (!Demo) {
    return (
      <View style={[styles.stage, { height, backgroundColor: c.ground, borderColor: c.rule }]}>
        <Text style={[demoFont.strong, { color: c.ink }]}>{`Deneme ${no}`}</Text>
        <Text style={[demoFont.small, { color: c.ink3, textAlign: 'center', paddingHorizontal: 16 }]}>
          {item ? `${item.title} yakında burada canlı olacak.` : 'Bu deneme bulunamadı.'}
        </Text>
      </View>
    );
  }
  return (
    <View style={[styles.stage, { height, backgroundColor: c.ground, borderColor: c.rule }]}>
      <Demo active={active} />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    borderRadius: radius.plate,
    borderWidth: 1.5,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
