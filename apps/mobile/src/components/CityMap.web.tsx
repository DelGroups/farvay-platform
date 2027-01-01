import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';
import { IMG } from '@/lib/images';
import type { Sight } from '@/lib/places';
import { C } from '@/lib/theme';
import { T } from './ui';

/** Web preview only (no native map there): the credited stand-in picture and the sights as buttons. */
export function CityMap({ sights, selected, onSelect }: { sights: Sight[]; selected: string | null; onSelect: (id: string) => void; showMe?: boolean }) {
  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <Image source={IMG.map} style={{ position: 'absolute', inset: 0 }} contentFit="cover" accessibilityLabel="Stand-in map of Baku" />
      <View style={{ position: 'absolute', left: 16, right: 16, top: 130, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {sights.map((x) => (
          <Pressable key={x.id} onPress={() => onSelect(x.id)} accessibilityRole="button" style={{ height: 30, paddingHorizontal: 10, borderRadius: 999, justifyContent: 'center', backgroundColor: x.id === selected ? C.gold : C.white }}>
            <T size={13} w={600}>{x.name}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 6, paddingHorizontal: 6 }}>
        <T size={11}>Stand-in map · © OpenStreetMap</T>
      </View>
    </View>
  );
}
