import { Pressable, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BAR, C, RAISED } from '@/lib/theme';
import { Icon, T, s } from './ui';
import type { IconName } from './icons';

/** Bottom bar agreed with the social thread: Explore · Map · Chista (raised centre) · Lobby (the social part; route stays community) · Trips. */
export type Tabs = Record<string, { label: string; icon: IconName }>;
const TABS: Tabs = {
  index: { label: 'Explore', icon: 'home' },
  map: { label: 'Map', icon: 'map' },
  chista: { label: 'Chista', icon: 'spark' },
  community: { label: 'Lobby', icon: 'users' },
  trips: { label: 'Trips', icon: 'bag' },
};

/** The traveller's bar by default; the driver app passes its own four tabs. */
export function TabBar({ state, emitter, navigateToTab, tabs = TABS }: BottomTabBarProps & { tabs?: Tabs }) {
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" accessibilityLabel="Main" style={[s.row, { justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12), backgroundColor: C.white, boxShadow: BAR }]}>
      {state.routes.map((route, i) => {
        const tab = tabs[route.name];
        if (!tab) return null;
        const on = state.index === i;
        const go = () => {
          const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!on && !e.defaultPrevented) navigateToTab(route.key);
        };
        if (route.name === 'chista')
          return (
            <Pressable key={route.key} onPress={go} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel="Chista, your assistant" style={{ width: 70, alignItems: 'center', gap: 2, marginTop: -26 }}>
              <View style={{ width: 56, height: 56, borderRadius: 999, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: C.white, boxShadow: RAISED }}>
                <Icon name="spark" size={26} color={C.white} />
              </View>
              <T size={13} w={on ? 700 : 500} color={on ? C.ink : C.muted}>
                Chista
              </T>
            </Pressable>
          );
        return (
          <Pressable key={route.key} onPress={go} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={tab.label} style={{ flex: tabs === TABS ? undefined : 1, width: tabs === TABS ? 70 : undefined, height: 52, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
            <Icon name={tab.icon} size={24} color={on ? C.ink : C.muted} width={on ? 2.3 : 1.7} />
            <T size={13} w={on ? 700 : 500} color={on ? C.ink : C.muted} lines={1}>
              {tab.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}
