import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Badge, Card, Icon, Loading, MainButton, Note, Screen, Star, T, TopBar, s } from '@/components/ui';
import { azn, bakuWhen, dayLabel } from '@/lib/format';
import { C, R } from '@/lib/theme';
import { includedWords, openTourOffers, reviewCount, tourBookingPath, type TourBooking } from '@/lib/tours';
import { useApi } from '@/lib/useApi';

/**
 * Offers from tour companies for one private tour, lowest first. Each opens in full (what is included, the car, the
 * company's reviews) and is chosen there; with more than one they can be compared side by side.
 */
export default function TourOffers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading } = useApi<{ booking: TourBooking }>(tourBookingPath(String(id)), 8000);
  const b = data?.booking ?? null;
  const open = openTourOffers(b);
  return (
    <Screen header={<TopBar title="Tour offers" />} gap={14} footer={open.length > 1 ? <MainButton label={`Compare all ${open.length} offers`} onPress={() => router.push({ pathname: '/tour-compare/[id]', params: { id: String(id) } })} /> : null}>
      {loading && !b ? <Loading label="Loading offers" /> : null}
      {error && !b ? <Note tone="bad">{error.message}</Note> : null}
      {b ? (
        <>
          <View style={{ backgroundColor: C.sunk, borderRadius: R.card, padding: 14, gap: 4 }}>
            <T size={15} w={600}>{b.tour.name}</T>
            <T size={13} color={C.muted}>{`${dayLabel(b.day)} · ${b.start} · ${b.adults + b.children} people · ${b.car === 'van' ? 'Van' : 'SUV'} · ${b.lang}`}</T>
          </View>
          {b.status !== 'asking' ? (
            <Note tone={b.status === 'paid' ? 'ok' : 'quiet'}>{b.status === 'paid' ? `Booked${b.total ? ` for ${azn(b.total)}` : ''}. Reference ${b.ref}.` : b.status === 'awaiting_payment' ? 'You chose an offer and the payment is waiting. If the time to pay runs out, the other offers open again.' : `This tour is ${b.status.replace('_', ' ')}.`}</Note>
          ) : null}
          {b.status === 'asking' && b.offersUntil ? (
            <View style={[s.row, { gap: 10 }]} accessibilityLiveRegion="polite">
              <Icon name="clock" size={20} color={C.goldText} />
              <T size={15} color={C.goldText} style={{ flex: 1 }}>{`Companies can answer until ${bakuWhen(b.offersUntil)}. New offers appear here by themselves.`}</T>
            </View>
          ) : null}
          {open.length ? <T size={15} color={C.muted}>Tap an offer to see what is included and the company&apos;s reviews, then choose it there.</T> : null}
          {open.map((o, i) => (
            <Card key={o.id} onPress={() => router.push({ pathname: '/tour-offer/[id]', params: { id: o.id, booking: String(id) } })} label={`${o.company.name}, ${azn(o.price)}. Open`} style={[s.row, { padding: 16, gap: 12, alignItems: 'flex-end' }]}>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
                  {i === 0 && open.length > 1 ? <Badge label="Lowest price" tone="ok" /> : null}
                  {o.company.sample ? <Badge label="Sample" tone="quiet" /> : null}
                </View>
                <T size={17} w={600}>{o.company.name}</T>
                <View style={[s.row, { gap: 4 }]}>
                  {o.company.rating ? <Star /> : null}
                  <T size={13} color={C.muted}>{o.company.rating ? `${o.company.rating.toFixed(1)} · ${reviewCount(o)} reviews` : 'New on Ride2Room'}</T>
                </View>
                <T size={13} color={C.muted} lines={2}>{`${includedWords(o)}${o.includes?.carYear ? ` · car ${o.includes.carYear}` : ''}`}</T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T size={20} w={700}>{azn(o.price)}</T>
                <T size={13} color={C.muted}>whole group</T>
              </View>
              <Icon name="chev" size={18} color={C.muted} />
            </Card>
          ))}
          {b.status === 'asking' && !open.length ? <Note>No offers yet. Companies usually answer within a few hours; you can leave and come back from Trips.</Note> : null}
        </>
      ) : null}
    </Screen>
  );
}
