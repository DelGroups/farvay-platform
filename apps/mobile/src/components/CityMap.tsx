import MapView, { Marker } from 'react-native-maps';
import { BAKU, type Sight } from '@/lib/places';
import { C } from '@/lib/theme';

/** Real map of Baku with the sights. In our own build Android and iPhone use Google Maps with its credit on the map. */
export function CityMap({ sights, selected, onSelect, showMe = false }: { sights: Sight[]; selected: string | null; onSelect: (id: string) => void; showMe?: boolean }) {
  return (
    <MapView style={{ flex: 1 }} initialRegion={{ latitude: BAKU.lat, longitude: BAKU.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }} showsUserLocation={showMe} showsMyLocationButton={showMe} accessibilityLabel="Map of Baku">
      {sights.map((x) => (
        <Marker key={x.id} coordinate={{ latitude: x.lat, longitude: x.lng }} title={x.name} pinColor={x.id === selected ? C.gold : C.ink} onPress={() => onSelect(x.id)} />
      ))}
    </MapView>
  );
}
