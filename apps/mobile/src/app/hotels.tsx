import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Badge, Card, Icon, Loading, Note, Screen, Segmented, Star, T, TopBar, s } from '@/components/ui';
import { azn, dayLabel } from '@/lib/format';
import { photoFor } from '@/lib/images';
import { openSite } from '@/lib/site';
import { C, R } from '@/lib/theme';
import type { Hotel } from '@/lib/types';
import { useApi } from '@/lib/useApi';

type Answer = { stay: { checkIn: string; checkOut: string; adults: number; nights: number }; hotels: Hotel[] };

/** Hotels, two ways (Del, 2027-01-01): choose a hotel and room, or let hotels send a price. A hotel opens its rooms and both prices; the request way still opens the site's form. */
export default function Hotels() {
  const [way, setWay] = useState<'choose' | 'offer'>('choose');
  const { data, error, loading } = useApi<Answer>('/api/v1/hotels');
  return (
    <Screen header={<TopBar title="Hotels in Baku" />} gap={14}>
      <Segmented label="How to book" value={way} onChange={setWay} items={[['choose', 'Choose a hotel'], ['offer', 'Let hotels offer']]} />
      {data ? (
        <View style={[s.row, { gap: 10 }]}>
          <Card style={[s.row, { flex: 1, padding: 14, gap: 10 }]}>
            <Icon name="clock" size={20} />
            <View>
              <T size={13} color={C.muted}>{`Dates · ${data.stay.nights} nights`}</T>
              <T size={15} w={600}>{`${dayLabel(data.stay.checkIn)} to ${dayLabel(data.stay.checkOut).slice(4)}`}</T>
            </View>
          </Card>
          <Card style={[s.row, { flex: 0.7, padding: 14, gap: 10 }]}>
            <Icon name="user" size={20} />
            <View>
              <T size={13} color={C.muted}>Guests</T>
              <T size={15} w={600}>{`${data.stay.adults} adults`}</T>
            </View>
          </Card>
        </View>
      ) : null}
      {way === 'offer' ? (
        <Card onPress={() => openSite('/baku/hotels#ask')} style={{ padding: 16, gap: 4, backgroundColor: C.goldSoft, boxShadow: 'none', borderRadius: R.card }} label="Let hotels send you a price">
          <T size={17} w={600}>Let hotels send you a price</T>
          <T size={15} color={C.goldText}>Say your dates and wishes once. Hotels answer within 30 minutes.</T>
        </Card>
      ) : null}
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {way === 'choose'
        ? data?.hotels.map((h, i) => (
            <Card key={h.id} onPress={() => router.push({ pathname: '/hotel/[id]', params: { id: h.id, checkIn: data.stay.checkIn, checkOut: data.stay.checkOut, adults: String(data.stay.adults) } })} label={`${h.name}, ${azn(h.from.perNight)} a night`}>
              <Image source={photoFor(h.id, i + 1)} style={{ height: 132 }} contentFit="cover" />
              <View style={[s.row, { padding: 16, gap: 12, alignItems: 'flex-end' }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <T size={17} w={600}>{h.name}</T>
                  <View style={[s.row, { gap: 4 }]}>
                    <Star />
                    <T size={13} color={C.muted}>{`${h.score.toFixed(1)} · ${h.stars} stars · ${h.area.name}`}</T>
                  </View>
                  {h.payAtHotel ? <T size={13} color={C.ok}>Pay at the hotel</T> : null}
                  {h.sample ? <Badge label="Sample" tone="quiet" /> : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size={20} w={700}>{azn(h.from.perNight)}</T>
                  <T size={13} color={C.muted}>a night</T>
                </View>
              </View>
            </Card>
          ))
        : null}
    </Screen>
  );
}
