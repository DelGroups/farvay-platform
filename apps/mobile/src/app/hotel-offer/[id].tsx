import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { ReviewList } from '@/components/Reviews';
import { Badge, Card, Field, Hair, Loading, MainButton, Note, Screen, SoftButton, Star, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { azn, bakuTime, dayLabel } from '@/lib/format';
import { facilityName, hotelPath, nightsBetween, openAnswers, priceRequestPath, type HotelDetail, type PriceRequest } from '@/lib/hotels';
import { photoFor } from '@/lib/images';
import type { PublicReviews } from '@/lib/offers';
import { openPayment } from '@/lib/pay';
import { C } from '@/lib/theme';
import { roomAndRate } from '@/lib/useHotelDetails';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

/**
 * One hotel's price for a request, opened before choosing: the room, beds and size, breakfast, the cancel rule, how
 * long the price is held, and the hotel's reviews. Choosing books that room at that price on the secure payment page.
 */
export default function HotelOffer() {
  const { id, request } = useLocalSearchParams<{ id: string; request: string }>();
  const req = useApi<PriceRequest>(request ? priceRequestPath(String(request)) : null, 15000);
  const open = openAnswers(req.data);
  const a = open.find((x) => x.id === id);
  const stay = req.data?.stay;
  const hotel = useApi<HotelDetail>(a && stay ? hotelPath(a.hotel.id, { checkIn: stay.checkIn, checkOut: stay.checkOut, adults: stay.adults }) : null);
  const reviews = useApi<PublicReviews>(a ? `/api/v1/companies/${encodeURIComponent(a.hotel.id)}/reviews?limit=20` : null);
  const d = hotel.data;
  const { room, rate } = roomAndRate(d ?? undefined, a?.room ?? '', a?.rate ?? 'low');
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // One key per choice: a retry after a lost answer returns the first booking, not "offer taken".
  const key = useRef<{ body: string; key: string } | null>(null);
  const guest = name.trim() || me?.name || '';
  const nights = stay ? nightsBetween(stay.checkIn, stay.checkOut) : 0;
  const rank = a ? open.indexOf(a) : -1;
  const written = (reviews.data?.list ?? []).filter((x) => x.text).length;
  const payAtHotel = Boolean(rate?.payAtHotel);

  async function choose() {
    if (!a || !stay || a.total === null) return;
    setBusy(true);
    setErr(null);
    try {
      // The whole stay the hotel priced: children and rooms too, not only adults.
      const body = {
        hotelId: a.hotel.id,
        room: a.room,
        rate: a.rate,
        stay: { checkIn: stay.checkIn, checkOut: stay.checkOut, adults: stay.adults, childAges: stay.childAges ?? [], rooms: stay.rooms ?? 1 },
        payAtHotel,
        priceOfferId: a.id,
        guestName: guest,
        ...(me?.email ? { guestEmail: me.email } : {}),
        expectedTotal: a.total,
      };
      const text = JSON.stringify(body);
      if (key.current?.body !== text) key.current = { body: text, key: uuid() };
      const r = await api<{ booking: { id: string }; continueUrl: string }>('/api/v1/hotels/bookings', { method: 'POST', body, idempotencyKey: key.current.key });
      await openPayment(r.continueUrl);
      router.replace('/trips');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows: [string, string][] = a && stay
    ? [
        ['Hotel', a.hotel.name ?? ''],
        ['Room', room?.name ?? ''],
        ['Beds', room?.beds ?? ''],
        ['Size', room ? `${room.sizeM2} m²` : ''],
        ['Up to', room ? `${room.people} people` : ''],
        ['Breakfast', rate ? (rate.breakfast ? 'Included' : 'Not included') : ''],
        ['Free cancel', rate ? (rate.freeCancellationUntil ? `Until ${dayLabel(rate.freeCancellationUntil)}` : 'No refund') : ''],
        ['Pay', rate ? (payAtHotel ? 'At the hotel, the card is only checked' : 'Now, on the secure payment page') : ''],
        ['Dates', `${dayLabel(stay.checkIn)} to ${dayLabel(stay.checkOut)}`],
        ['Price held', a.expiresAt ? `Until ${bakuTime(a.expiresAt)}` : ''],
      ]
    : [];

  return (
    <Screen
      header={<TopBar title="Hotel price" />}
      pad={0}
      gap={0}
      footer={a && a.total !== null ? <MainButton label={payAtHotel ? `Choose, ${azn(a.total)} at the hotel` : `Choose and pay ${azn(a.total)}`} busy={busy} onPress={() => (guest.length < 2 ? setErr('Write the name for the booking first, as on the passport.') : signedIn(choose))} a11yHint={payAtHotel ? 'Books the room. Nothing is charged now.' : 'Opens the secure payment page.'} /> : null}
    >
      {req.loading && !req.data ? <Loading label="Loading the price" /> : null}
      {req.error && !req.data ? <View style={{ padding: 20 }}><Note tone="bad">{req.error.message}</Note></View> : null}
      {req.data && !a ? <View style={{ padding: 20, gap: 12 }}>{err ? <Note tone="bad">{err}</Note> : null}<Note>This price is no longer open here. If you chose it, your booking is in Trips.</Note></View> : null}
      {a && a.total !== null ? (
        <>
          <Image source={photoFor(a.hotel.id, Math.max(1, rank + 1))} style={{ height: 210 }} contentFit="cover" accessibilityLabel={a.hotel.name ?? 'Hotel'} />
          <View style={{ padding: 20, gap: 16 }}>
            <View style={{ gap: 4 }}>
              <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
                {rank === 0 && open.length > 1 ? <Badge label="Lowest price" tone="ok" /> : null}
                {d?.sample ? <Badge label="Sample hotel" tone="quiet" /> : null}
              </View>
              <T size={28} w={700} a11y="header" style={{ letterSpacing: -0.8 }}>{a.hotel.name ?? 'Hotel'}</T>
              {d ? (
                <View style={[s.row, { gap: 4 }]}>
                  <Star />
                  <T size={15} color={C.muted} style={{ flexShrink: 1 }}>{`${d.score.toFixed(1)} from ${d.reviews} stays · ${d.stars} stars · ${d.area.name}`}</T>
                </View>
              ) : null}
            </View>
            <View>
              {a.was > a.total ? <T size={15} color={C.muted} style={{ textDecorationLine: 'line-through' }}>{`${azn(a.was)} on the list`}</T> : null}
              <T size={36} w={700} style={{ letterSpacing: -1 }}>{azn(a.total)}</T>
              <T size={13} color={C.muted}>{`For ${nights} ${nights === 1 ? 'night' : 'nights'}, ${stay!.adults} adults`}</T>
            </View>
            {!me?.name ? <Field label="Name for the booking" icon="user" value={name} onChangeText={(t) => { setName(t); setErr(null); }} placeholder="As on your passport" autoComplete="name" /> : null}
            {err ? <Note tone="bad">{err}</Note> : null}
            {hotel.loading && !d ? <Loading label="Loading the room" /> : null}
            <Card style={{ paddingHorizontal: 16 }}>
              {rows.filter(([, v]) => v).map(([k, v], i) => (
                <View key={k}>
                  {i ? <Hair /> : null}
                  <View style={[s.row, { minHeight: 48, justifyContent: 'space-between', gap: 12, paddingVertical: 8 }]}>
                    <T size={15} color={C.muted}>{k}</T>
                    <T size={15} w={600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
                  </View>
                </View>
              ))}
            </Card>
            {d?.facilities.length ? <T size={13} color={C.muted}>{d.facilities.map(facilityName).join(' · ')}</T> : null}

            <T size={20} w={700}>{`Reviews of ${a.hotel.name ?? 'this hotel'}`}</T>
            {reviews.error?.status === 404 || (!reviews.data && reviews.error) ? (
              d ? <T size={15} color={C.muted}>{`Guest score ${d.score.toFixed(1)} from ${d.reviews} earlier stays (the hotel's own score). Reviews on Ride2Room appear here after guests stay.`}</T> : null
            ) : (
              <ReviewList data={reviews.data} max={3} />
            )}
            {written > 3 ? <SoftButton label={`See all ${written} reviews`} onPress={() => router.push({ pathname: '/reviews/[id]', params: { id: a.hotel.id } })} /> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
