import { Image } from 'expo-image';
import { View } from 'react-native';
import { IMG } from '@/lib/images';
import { T } from './ui';

/** Web preview only: react-native-maps has no web build, so the stand-in map picture shows (credit kept). */
export function RideMap({ at, height = 260, hint = 'The driver shows here once on the way' }: { at: { lat: number; lng: number } | null; height?: number; hint?: string | null }) {
  return (
    <View style={{ height, overflow: 'hidden' }}>
      <Image source={IMG.map} style={{ position: 'absolute', inset: 0 }} contentFit="cover" accessibilityLabel="Stand-in map of Baku" />
      {at || hint ? (
        <View style={{ position: 'absolute', left: 12, top: 12, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
          <T size={13} w={600}>{at ? `Driver at ${at.lat.toFixed(4)}, ${at.lng.toFixed(4)}` : hint}</T>
        </View>
      ) : null}
      <View style={{ position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(255,255,255,0.8)', borderRadius: 6, paddingHorizontal: 6 }}>
        <T size={11}>Stand-in map · © OpenStreetMap</T>
      </View>
    </View>
  );
}
