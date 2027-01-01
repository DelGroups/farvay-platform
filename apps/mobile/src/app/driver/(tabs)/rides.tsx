import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Badge, Card, Note, Screen, Segmented, T, s } from '@/components/ui';
import { left, rideLine, whenLine, type PartnerBooking, type PartnerRequest } from '@/lib/driver';
import { azn, bakuDay, bakuTime, dayLabel } from '@/lib/format';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

type Tab = 'booked' | 'requests' | 'done';
const STEP: Record<string, string> = { assigned: 'Driver named', on_way: 'On the way', arrived: 'At the pickup', on_board: 'On the ride' };

/** Rides (design DJobs): booked rides by day, requests still open with the company's price, and done rides. */
export default function DriverRides() {
  const [tab, setTab] = useState<Tab>('booked');
  const books = useApi<{ bookings: PartnerBooking[] }>('/api/v1/partner/bookings', 15_000);
  const reqs = useApi<{ requests: PartnerRequest[] }>(tab === 'requests' ? '/api/v1/partner/requests' : null, 8000);
  const now = useNow(5000);
  const all = books.data?.bookings ?? [];
  const booked = all.filter((b) => b.status === 'paid').sort((a, b) => a.ride.pickupAt.localeCompare(b.ride.pickupAt));
  const done = all.filter((b) => b.status === 'completed' || b.status === 'cancelled').reverse();
  const days = [...new Set(booked.map((b) => bakuDay(b.ride.pickupAt)))];

  return (
    <Screen gap={14}>
      <T size={32} w={700} a11y="header">Rides</T>
      <Segmented<Tab> label="Rides" value={tab} onChange={setTab} items={[['booked', 'Booked'], ['requests', 'Requests'], ['done', 'Done']]} />
      {books.error && !books.data ? <Note tone="bad">{books.error.message}</Note> : null}
      {tab === 'booked' ? (
        <>
          {days.map((d) => (
            <View key={d} style={{ gap: 10 }}>
              <T size={15} w={600} color={C.muted}>{dayLabel(d)}</T>
              {booked.filter((b) => bakuDay(b.ride.pickupAt) === d).map((b) => (
                <Job key={b.id} b={b} />
              ))}
            </View>
          ))}
          {books.data && !booked.length ? <Note>No booked rides. Switch on at Home to get requests.</Note> : null}
        </>
      ) : null}
      {tab === 'requests'
        ? (reqs.data?.requests ?? []).map((r) => (
            <Card key={r.id} onPress={r.myOffer ? undefined : () => router.push(`/driver/request/${r.id}`)} style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 6 }} label={r.trip}>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <T size={17} w={600}>{r.mode === 'now' ? 'Now' : `${dayLabel(bakuDay(r.pickupAt))}, ${whenLine(r)}`}</T>
                {r.myOffer ? <T size={20} w={700}>{azn(r.myOffer.total)}</T> : <Badge label={`${left(r.offersCloseAt, now)} left`} tone="gold" />}
              </View>
              <T size={15} w={500}>{r.trip}</T>
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <T size={13} color={C.muted}>{rideLine(r)}</T>
                <Badge label={r.myOffer ? 'Price sent' : 'Give a price'} tone={r.myOffer ? 'ok' : 'gold'} />
              </View>
            </Card>
          ))
        : null}
      {tab === 'requests' && reqs.data && !reqs.data.requests.length ? <Note>No open requests right now.</Note> : null}
      {tab === 'done' ? done.map((b) => <Job key={b.id} b={b} />) : null}
      {tab === 'done' && books.data && !done.length ? <Note>No finished rides yet.</Note> : null}
    </Screen>
  );
}

function Job({ b }: { b: PartnerBooking }) {
  const word = b.status === 'cancelled' ? { label: 'Cancelled', tone: 'bad' as const } : b.status === 'completed' ? { label: 'Done', tone: 'quiet' as const } : b.luggageToConfirm ? { label: 'Confirm the bags', tone: 'gold' as const } : { label: b.driveBy.step ? (STEP[b.driveBy.step] ?? 'Confirmed') : 'Give to a driver', tone: b.driveBy.step ? ('ok' as const) : ('gold' as const) };
  return (
    <Card onPress={() => router.push(`/driver/job/${b.id}`)} style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 6 }} label={`${b.ride.trip}, ${word.label}`}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <T size={17} w={600}>{b.ride.mode === 'now' ? 'Now' : bakuTime(b.ride.pickupAt)}</T>
        <T size={20} w={700}>{azn(b.total)}</T>
      </View>
      <View style={{ gap: 2 }}>
        <T size={15} w={500}>{b.ride.from}</T>
        <T size={13} color={C.muted}>{b.ride.to ? `to ${b.ride.to}` : `by the hour: ${b.ride.hours} h`}</T>
      </View>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <T size={13} color={C.muted}>{rideLine(b.ride)}</T>
        <Badge label={word.label} tone={word.tone} />
      </View>
    </Card>
  );
}
