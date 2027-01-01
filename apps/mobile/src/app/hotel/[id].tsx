import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Card, Field, Hair, Loading, MainButton, Note, Screen, SoftButton, Star, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { azn, dayLabel } from '@/lib/format';
import { facilityName } from '@/lib/hotels';
import type { PublicReviews } from '@/lib/offers';
import { ReviewList } from '@/components/Reviews';
import { photoFor } from '@/lib/images';
import { openPayment } from '@/lib/pay';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

type Rate = { room: string; rate: 'low' | 'flex'; breakfast: boolean; freeCancellationUntil: string | null; payAtHotel: boolean; perNight: number; total: number; currency: string };
type Room = { id: string; name: string; people: number; sizeM2: number; beds: string; fits: boolean; rates: Rate[] };
type Detail = {
  id: string; name: string; area: { name: string }; stars: number; score: number; reviews: number; sample: boolean; facilities: string[]; rooms: Room[];
  rules: { checkIn: string; checkOut: string; damageDeposit: string | null };
  stay: { checkIn: string; checkOut: string; adults: number; nights: number };
};

/**
 * One hotel (design "Hotel"): every room with its two prices (no refund, or breakfast with free cancellation), as the site
 * and API give them (Del's hotel rule). Booking goes to the payment provider's page; a pay-at-hotel room only checks the card.
 */
export default function HotelScreen() {
  const { id, checkIn, checkOut, adults } = useLocalSearchParams<{ id: string; checkIn?: string; checkOut?: string; adults?: string }>();
  const q = new URLSearchParams(Object.entries({ checkIn, checkOut, adults }).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  const { data: h, error, loading } = useApi<Detail>(`/api/v1/hotels/${id}${q ? `?${q}` : ''}`);
  const reviews = useApi<PublicReviews>(id ? `/api/v1/companies/${encodeURIComponent(String(id))}/reviews?limit=20` : null);
  const written = (reviews.data?.list ?? []).filter((x) => x.text).length;
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const [pick, setPick] = useState<Rate | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const guest = name.trim() || me?.name || '';

  async function book() {
    if (!h || !pick) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ booking: { id: string }; continueUrl: string }>('/api/v1/hotels/bookings', {
        method: 'POST',
        body: { hotelId: h.id, room: pick.room, rate: pick.rate, stay: { checkIn: h.stay.checkIn, checkOut: h.stay.checkOut, adults: h.stay.adults }, payAtHotel: pick.payAtHotel, guestName: guest, guestEmail: me?.email, expectedTotal: pick.total },
      });
      await openPayment(r.continueUrl);
      router.replace('/trips');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const label = pick ? (pick.payAtHotel ? `Book for ${azn(pick.total)}, pay at hotel` : `Book and pay ${azn(pick.total)}`) : 'Choose a room';
  return (
    <Screen header={<TopBar title="Hotel" />} pad={0} gap={0} footer={h ? <MainButton label={label} disabled={!pick || guest.length < 2} busy={busy} onPress={() => signedIn(book)} a11yHint="Opens the secure payment page. Nothing is charged for a pay-at-hotel room." /> : null}>
      {loading && !h ? <Loading /> : null}
      {error && !h ? <View style={{ padding: 20 }}><Note tone="bad">{error.message}</Note></View> : null}
      {h ? (
        <>
          <Image source={photoFor(h.id, 1)} style={{ height: 220 }} contentFit="cover" accessibilityLabel={h.name} />
          <View style={{ padding: 20, gap: 16 }}>
            <View style={{ gap: 4 }}>
              <T size={28} w={700} a11y="header" style={{ letterSpacing: -0.8 }}>{h.name}</T>
              <View style={[s.row, { gap: 4 }]}>
                <Star />
                <T size={15} color={C.muted}>{`${h.score.toFixed(1)} from ${h.reviews} stays · ${h.stars} stars · ${h.area.name}`}</T>
              </View>
              {h.sample ? <Badge label="Sample hotel" tone="quiet" /> : null}
            </View>
            <View style={{ backgroundColor: C.sunk, borderRadius: R.card, padding: 14, gap: 4 }}>
              <T size={15} w={600}>{`${dayLabel(h.stay.checkIn)} to ${dayLabel(h.stay.checkOut)} · ${h.stay.nights} ${h.stay.nights === 1 ? 'night' : 'nights'} · ${h.stay.adults} adults`}</T>
              <T size={13} color={C.muted}>{h.facilities.map(facilityName).join(' · ')}</T>
            </View>
            {h.rooms.filter((r) => r.fits).map((r) => (
              <Card key={r.id} style={{ padding: 16, gap: 12 }}>
                <View>
                  <T size={17} w={600}>{r.name}</T>
                  <T size={13} color={C.muted}>{`${r.beds} · ${r.sizeM2} m² · up to ${r.people}`}</T>
                </View>
                {[...r.rates].sort((a, b) => Number(a.rate !== 'flex') - Number(b.rate !== 'flex')).map((x) => {
                  const on = pick?.room === x.room && pick.rate === x.rate;
                  return (
                    <View key={x.rate}>
                      <Hair />
                      <Pressable onPress={() => setPick(x)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${x.rate === 'flex' ? 'Breakfast, free to cancel' : 'No refund'}, ${azn(x.perNight)} a night`} style={[s.row, { gap: 12, paddingTop: 12 }]}>
                        <View style={{ width: 22, height: 22, borderRadius: R.pill, borderWidth: on ? 7 : 2, borderColor: on ? C.ink : C.line }} />
                        <View style={{ flex: 1 }}>
                          <T size={15} w={600}>{x.rate === 'flex' ? `${x.breakfast ? 'Breakfast, free' : 'Free'} to cancel` : 'No refund'}</T>
                          <T size={13} color={x.rate === 'flex' ? C.ok : C.muted}>{x.rate === 'flex' ? (x.freeCancellationUntil ? `Until ${dayLabel(x.freeCancellationUntil)}${x.payAtHotel ? ' · pay at the hotel' : ''}` : 'Free cancellation') : `${x.breakfast ? 'Breakfast' : 'Room only'}, cheapest`}</T>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <T size={17} w={700}>{azn(x.perNight)}</T>
                          <T size={13} color={C.muted}>a night</T>
                        </View>
                      </Pressable>
                    </View>
                  );
                })}
              </Card>
            ))}
            {pick ? <Note tone={pick.payAtHotel ? 'ok' : 'quiet'}>{pick.payAtHotel ? `Nothing to pay now. You pay ${azn(pick.total)} at the hotel; the card is only checked.` : `You pay ${azn(pick.total)} now on the bank's secure page. This price has no refund.`}</Note> : null}
            <T size={20} w={700}>{`Reviews of ${h.name}`}</T>
            {reviews.error ? (
              <T size={15} color={C.muted}>{`Guest score ${h.score.toFixed(1)} from ${h.reviews} earlier stays (the hotel's own score). Reviews on Ride2Room appear here after guests stay.`}</T>
            ) : (
              <ReviewList data={reviews.data} max={3} />
            )}
            {written > 3 ? <SoftButton label={`See all ${written} reviews`} onPress={() => router.push({ pathname: '/reviews/[id]', params: { id: h.id } })} /> : null}
            {!me?.name ? <Field label="Name for the booking" icon="user" value={name} onChangeText={setName} placeholder="As on your passport" autoComplete="name" /> : null}
            <T size={13} color={C.muted}>{`Check-in ${h.rules.checkIn}, check-out ${h.rules.checkOut}.${h.rules.damageDeposit ? ` Deposit ${h.rules.damageDeposit}.` : ''}`}</T>
            {err ? <Note tone="bad">{err}</Note> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
