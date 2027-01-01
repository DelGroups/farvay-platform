import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAskLocation } from '@/components/Ask';
import { CityMap } from '@/components/CityMap';
import { Chip, Icon, SoftButton, T, s } from '@/components/ui';
import { photoFor } from '@/lib/images';
import { SIGHTS } from '@/lib/places';
import { C, F, R, PANEL } from '@/lib/theme';

/** Walking directions hand over to the phone's maps app (Apple Maps / Google Maps); in-app walking comes with the Navigation SDK. */
function walkTo(lat: number, lng: number, name: string) {
  const q = encodeURIComponent(name);
  const url = Platform.OS === 'ios' ? `http://maps.apple.com/?daddr=${lat},${lng}&dirflg=w&q=${q}` : `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
  Linking.openURL(url);
}

export default function MapTab() {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string | null>('maiden-tower');
  const list = SIGHTS.filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase()));
  const x = SIGHTS.find((p) => p.id === sel);
  // Our own note first, then the phone's prompt; the blue dot shows only once location is allowed.
  const { ask, sheet } = useAskLocation();
  const [showMe, setShowMe] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') ask().then(setShowMe);
  }, [ask]);
  return (
    <View style={{ flex: 1 }}>
      {sheet}
      <CityMap sights={list} selected={sel} onSelect={setSel} showMe={showMe} />
      <SafeAreaView edges={['top']} style={{ position: 'absolute', left: 0, right: 0, top: 0 }} pointerEvents="box-none">
        <View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 10 }} pointerEvents="box-none">
          <View style={[s.soft, s.row, { height: 52, borderRadius: R.field, paddingHorizontal: 16, gap: 10 }]}>
            <Icon name="search" size={22} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search places in Baku" placeholderTextColor={C.muted} accessibilityLabel="Search places in Baku" style={{ flex: 1, fontFamily: F.regular, fontSize: 17, color: C.ink }} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label="Sights" on />
            <Chip label="My bookings" onPress={() => router.push('/trips')} />
          </ScrollView>
        </View>
      </SafeAreaView>
      {x ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.white, borderTopLeftRadius: R.panel, borderTopRightRadius: R.panel, boxShadow: PANEL, padding: 20, gap: 14 }}>
          <View style={[s.row, { gap: 14 }]}>
            <Image source={photoFor(x.id)} style={{ width: 88, height: 88, borderRadius: 16 }} contentFit="cover" />
            <View style={{ flex: 1, gap: 2 }}>
              <T size={20} w={600}>{x.name}</T>
              <T size={13} color={C.muted} lines={3}>{x.note}</T>
            </View>
          </View>
          <View style={[s.row, { gap: 10 }]}>
            <SoftButton primary label="Start walking" icon="walk" style={{ flex: 1 }} onPress={() => walkTo(x.lat, x.lng, x.name)} />
            {x.ticket ? <SoftButton label="Tickets" icon="ticket" style={{ flex: 1 }} onPress={() => router.push(`/tickets/${x.ticket}`)} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}
