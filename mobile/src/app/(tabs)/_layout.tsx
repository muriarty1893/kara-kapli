import { Tabs } from 'expo-router/js-tabs';
import { Dimensions, Easing } from 'react-native';
import { NavBar } from '../../ui/shell';
import { useTheme } from '../../ui/theme';

/**
 * The four destinations live in one tab navigator, so the navigation bar stays put while only
 * the page above it slides: to the left when the new tab is to the right, and the other way round.
 * Tabs stay mounted once opened, so going back to one is instant; a hidden tab is frozen and
 * does not re-render while another is in use.
 */
export default function TabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs
      backBehavior="firstRoute"
      tabBar={(props) => <NavBar {...props} />}
      screenOptions={{
        headerShown: false,
        freezeOnBlur: true,
        sceneStyle: { backgroundColor: c.ground },
        transitionSpec: { animation: 'timing', config: { duration: 220, easing: Easing.out(Easing.cubic) } },
        sceneStyleInterpolator: ({ current }) => {
          const w = Dimensions.get('window').width;
          return {
            sceneStyle: {
              transform: [{ translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-w, 0, w] }) }],
            },
          };
        },
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="kisiler" />
      <Tabs.Screen name="urunler" />
      <Tabs.Screen name="raporlar" />
    </Tabs>
  );
}
