import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Badge, Card, Icon, Loading, MainButton, Note, Screen, Star, T, TopBar, s } from '@/components/ui';
import { azn, bakuTime, dayLabel } from '@/lib/format';
import { nightsBetween, openAnswers, priceRequestPath, type PriceRequest } from '@/lib/hotels';
import { photoFor } from '@/lib/images';
import { C, R } from '@/lib/theme';
import { roomAndRate, useHotelDetails } from '@/lib/useHotelDetails';
import { useApi } from '@/lib/useApi';

/**
 * The prices hotels sent for one request, lowest first. Each opens in full (room, what is included, the hotel's
 * reviews) and is chosen there; with more than one, they can be compared side by side. Read again every 5 s while
 * hotels are still answering.
 */
export default function HotelOffers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading } = useApi<PriceRequest>(priceRequestPath(String(id)), 5000);
  const open = openAnswers(data);
  const details = useHotelDetails(open.map((a) => a.hotel.id), data?.stay);
  const none = (data?.answers ?? []).filter((a) => a.status === 'no_lower_price');
  const gone = (data?.answers ?? []).filter((a) => a.status === 'expired' || a.status === 'taken');
  const nights = data ? nightsBetween(data.stay.checkIn, data.stay.checkOut) : 0;

  return (
    <Screen
      header={<TopBar title="Prices from hotels" />}
      gap={14}
      footer={open.length > 1 ? <MainButton label={`Compare all ${open.length} prices`} onPress={() => router.push({ pathname: '/hotel-compare/[id]', params: { id: String(id) } })} /> : null}
    >
      {loading && !data ? <Loading label="Loading prices" /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {data ? (
        <>
          <View style={{ backgroundColor: C.sunk, borderRadius: R.card, padding: 14, gap: 4 }}>
            <T size={15} w={600}>{`${dayLabel(data.stay.checkIn)} to ${dayLabel(data.stay.checkOut)} · ${nights} ${nights === 1 ? 'night' : 'nights'} · ${data.stay.adults} adults`}</T>
            <T size={13} color={C.muted}>{data.wishes.length ? data.wishes.join(' · ') : 'No special wishes'}</T>
          </View>
          {data.stillWaiting ? (
            <View style={[s.row, { gap: 10 }]} accessibilityLiveRegion="polite">
              <Icon name="clock" size={20} color={C.goldText} />
              <T size={15} color={C.goldText} style={{ flex: 1 }}>{`${data.stillWaiting} ${data.stillWaiting === 1 ? 'hotel is' : 'hotels are'} still answering. New prices appear here by themselves.`}</T>
            </View>
          ) : null}
          {open.length ? <T size={15} color={C.muted}>Tap a price to see the room, what is included and the hotel&apos;s reviews, then choose it there.</T> : null}
          {open.map((a, i) => {
            const d = details[a.hotel.id];
            const { room, rate } = roomAndRate(d, a.room, a.rate);
            return (
              <Card key={a.id} onPress={() => router.push({ pathname: '/hotel-offer/[id]', params: { id: a.id, request: String(id) } })} label={`${a.hotel.name}, ${azn(a.total!)}. Open`}>
                <Image source={photoFor(a.hotel.id, i + 1)} style={{ height: 116 }} contentFit="cover" />
                <View style={[s.row, { padding: 16, gap: 12, alignItems: 'flex-end' }]}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
                      {i === 0 && open.length > 1 ? <Badge label="Lowest price" tone="ok" /> : null}
                      {d?.sample ? <Badge label="Sample" tone="quiet" /> : null}
                    </View>
                    <T size={17} w={600}>{a.hotel.name ?? 'Hotel'}</T>
                    {d ? (
                      <View style={[s.row, { gap: 4 }]}>
                        <Star />
                        <T size={13} color={C.muted} lines={1} style={{ flexShrink: 1 }}>{`${d.score.toFixed(1)} · ${d.stars} stars · ${d.area.name}`}</T>
                      </View>
                    ) : null}
                    <T size={13} color={C.muted} lines={2}>{[room?.name, rate ? (rate.breakfast ? 'breakfast' : 'room only') : null, rate?.freeCancellationUntil ? 'free cancel' : rate ? 'no refund' : null].filter(Boolean).join(' · ')}</T>
                    {a.expiresAt ? <T size={13} color={C.muted}>{`Price held until ${bakuTime(a.expiresAt)}`}</T> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    {a.was > a.total! ? <T size={13} color={C.muted} style={{ textDecorationLine: 'line-through' }}>{azn(a.was)}</T> : null}
                    <T size={20} w={700}>{azn(a.total!)}</T>
                    <T size={13} color={C.muted}>{`${nights} ${nights === 1 ? 'night' : 'nights'}`}</T>
                  </View>
                  <Icon name="chev" size={18} color={C.muted} />
                </View>
              </Card>
            );
          })}
          {!open.length && !data.stillWaiting ? <Note>No hotel has a price for this request right now. Try other dates or fewer wishes.</Note> : null}
          {none.length ? <T size={13} color={C.muted}>{`No price this time from: ${none.map((a) => a.hotel.name).join(', ')}.`}</T> : null}
          {gone.length ? <T size={13} color={C.muted}>{`No longer open: ${gone.map((a) => a.hotel.name).join(', ')}.`}</T> : null}
        </>
      ) : null}
    </Screen>
  );
}
