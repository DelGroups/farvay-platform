import MapView, { Marker } from 'react-native-maps';
import { View } from 'react-native';
import { C } from '@/lib/theme';
import { T } from './ui';

/** The driver on a real map (Apple Maps on iPhone, Google Maps on Android in Expo Go; Google on both in our own build). */
export function RideMap({ at, height = 260, hint = 'The driver shows here once on the way' }: { at: { lat: number; lng: number } | null; height?: number; hint?: string | null }) {
  const centre = at ?? { lat: 40.3777, lng: 49.892 };
  return (
    <View style={{ height }}>
      <MapView
        style={{ flex: 1 }}
        region={{ latitude: centre.lat, longitude: centre.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
        accessibilityLabel={at ? 'Map with your driver' : 'Map of Baku'}
        showsUserLocation
      >
        {at ? <Marker coordinate={{ latitude: at.lat, longitude: at.lng }} title="Your driver" pinColor={C.ink} /> : null}
      </MapView>
      {at || !hint ? null : (
        <View style={{ position: 'absolute', left: 12, top: 12, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
          <T size={13} w={600}>{hint}</T>
        </View>
      )}
    </View>
  );
}
