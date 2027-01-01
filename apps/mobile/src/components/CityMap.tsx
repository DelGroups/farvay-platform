import MapView, { Marker } from 'react-native-maps';
import type { Sight } from '@/lib/places';
import { useCity } from '@/lib/useCity';
import { C } from '@/lib/theme';

/** Real map of the traveller's city (ADR 0053) with the sights. In our own build Android and iPhone use Google Maps with its credit on the map. */
export function CityMap({ sights, selected, onSelect, showMe = false }: { sights: Sight[]; selected: string | null; onSelect: (id: string) => void; showMe?: boolean }) {
  const { city } = useCity();
  return (
    <MapView key={city.id} style={{ flex: 1 }} initialRegion={{ latitude: city.centre.lat, longitude: city.centre.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }} showsUserLocation={showMe} showsMyLocationButton={showMe} accessibilityLabel={`Map of ${city.name}`}>
      {sights.map((x) => (
        <Marker key={x.id} coordinate={{ latitude: x.lat, longitude: x.lng }} title={x.name} pinColor={x.id === selected ? C.gold : C.ink} onPress={() => onSelect(x.id)} />
      ))}
    </MapView>
  );
}
