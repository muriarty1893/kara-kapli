import { Text } from 'react-native';
import { Plate } from './components';
import { space, useTheme } from './theme';

export function Brand(props: { small?: boolean }) {
  const { c, type } = useTheme();
  return (
    <Plate tone="cobalt" mounted gap={14} style={{ paddingVertical: props.small ? space.s5 : space.s6, paddingHorizontal: space.s6, alignItems: 'center' }}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[type.display, { fontFamily: 'BarlowCondensed_700Bold', color: c.onCobalt, letterSpacing: 2, fontSize: props.small ? 34 : 44, lineHeight: props.small ? 40 : 50 }]}
      >
        HESAP DEFTERİ
      </Text>
      <Text style={[type.legend, { color: c.onCobalt2, letterSpacing: 2.5, marginTop: space.s1 }]}>DÜKKÂN İÇİN</Text>
    </Plate>
  );
}
