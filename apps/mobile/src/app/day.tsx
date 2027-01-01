import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Badge, Chip, Loading, MainButton, Note, Screen, SoftButton, T, TopBar } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { azn, dayLabel } from '@/lib/format';
import { kmBetween, SIGHTS } from '@/lib/places';
import { savedTickets, type SavedTicket } from '@/lib/store';
import { C } from '@/lib/theme';
import type { TripItem, Trips } from '@/lib/types';
import { useApi } from '@/lib/useApi';

type Item = { key: string; time: string | null; title: string; note: string; status: string; total: number; at: { lat: number; lng: number } | null; open?: () => void };
const WORD: Record<string, { label: string; tone: 'ok' | 'gold' | 'quiet' | 'bad' }> = {
  paid: { label: 'Booked', tone: 'ok' },
  confirmed: { label: 'Booked', tone: 'ok' },
  held: { label: 'Not paid yet', tone: 'gold' },
  awaiting_payment: { label: 'Not paid yet', tone: 'gold' },
  requested: { label: 'Waiting for the hotel', tone: 'gold' },
};

function fromTrip(t: TripItem, tickets: SavedTicket[]): Item {
  const time = t.when.match(/\b\d{2}:\d{2}\b/)?.[0] ?? null;
  const saved = tickets.find((x) => x.orderId === t.id);
  const sight = saved ? SIGHTS.find((x) => x.ticket === saved.placeId) : undefined;
  return {
    key: `${t.kind}-${t.id}`,
    time: saved?.time ?? time,
    title: t.title,
    note: t.when.replace(/^\d{4}-\d{2}-\d{2},?\s*/, '').replace(/\b\d{2}:\d{2},?\s*/, ''),
    status: t.status,
    total: t.total ?? 0,
    at: sight ? { lat: sight.lat, lng: sight.lng } : null,
    open: t.kind === 'transfer' ? () => router.push(`/booking/${t.id}`) : t.kind === 'ticket' ? () => router.push(`/ticket/${t.id}`) : undefined,
  };
}

/**
 * A day in Baku (design "Day"): what is booked that day, in time order, with the walk between places and the day's cost.
 * Built from the traveller's own bookings; Chista can suggest what fills a free afternoon (never books without a tap).
 */
export default function DayPlan() {
  const { me } = useAuth();
  const trips = useApi<Trips>(me ? '/api/v1/me/trips' : null);
  const [tickets, setTickets] = useState<SavedTicket[]>([]);
  useFocusEffect(
    useCallback(() => {
      savedTickets(me?.id).then(setTickets);
    }, [me?.id]),
  );
  const upcoming = trips.data?.upcoming ?? [];
  const days = [...new Set(upcoming.map((t) => t.date))].sort();
  const [chosen, setChosen] = useState<string | null>(null);
  const day = chosen && days.includes(chosen) ? chosen : (days[0] ?? null);
  const items = upcoming
    .filter((t) => t.date === day)
    .map((t) => fromTrip(t, tickets))
    .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  let walk = 0;
  for (let i = 1; i < items.length; i++) {
    const a = items[i - 1]!.at;
    const b = items[i]!.at;
    if (a && b) walk += kmBetween(a, b);
  }
  const cost = items.reduce((sum, x) => sum + x.total, 0);
  const lastHour = Number(items.at(-1)?.time?.slice(0, 2) ?? 0);
  const freeAfternoon = items.length > 0 && lastHour < 14;

  if (!me)
    return (
      <Screen header={<TopBar title="Day plan" />} footer={<MainButton label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/day' } })} />}>
        <Note>Sign in to see your booked days in Baku, hour by hour.</Note>
      </Screen>
    );
  return (
    <Screen header={<TopBar title={day ? `Baku, day ${days.indexOf(day) + 1}` : 'Day plan'} />} gap={16}>
      {trips.loading && !trips.data ? <Loading /> : null}
      {trips.error && !trips.data ? <Note tone="bad">{trips.error.message}</Note> : null}
      {days.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
          {days.map((d) => (
            <Chip key={d} label={dayLabel(d)} on={d === day} onPress={() => setChosen(d)} />
          ))}
        </ScrollView>
      ) : null}
      {trips.data && !days.length ? <Note action={{ label: 'Find tickets', onPress: () => router.push('/tickets') }}>Nothing booked yet. Book a ticket, a tour or a ride and your days fill in here.</Note> : null}
      {items.length ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <T size={15} color={C.muted}>{`${items.length} ${items.length === 1 ? 'thing' : 'things'}${walk ? ` · ${walk.toFixed(1)} km on foot` : ''}`}</T>
            <T size={20} w={700}>{azn(cost)}</T>
          </View>
          <View>
            {items.map((x, i) => {
              const w = WORD[x.status] ?? { label: x.status.replace(/_/g, ' '), tone: 'quiet' as const };
              const last = i === items.length - 1;
              return (
                <View key={x.key} style={{ flexDirection: 'row', gap: 14 }}>
                  <T size={15} w={600} style={{ width: 46, paddingTop: 1 }}>{x.time ?? ''}</T>
                  <View style={{ alignItems: 'center' }}>
                    <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: C.gold, marginTop: 6 }} />
                    {!last ? <View style={{ flex: 1, width: 3, borderRadius: 3, backgroundColor: C.gold, marginTop: 4 }} /> : null}
                  </View>
                  <View style={{ flex: 1, gap: 4, paddingBottom: last ? 0 : 22 }}>
                    <T size={17} w={600} lines={2}>{x.title}</T>
                    {x.note ? <T size={13} color={C.muted}>{x.note}</T> : null}
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      <Badge label={w.label} tone={w.tone} />
                      {x.open ? <SoftButton label="Open" onPress={x.open} style={{ height: 36 }} /> : null}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
          {freeAfternoon ? <SoftButton label="Ask Chista to fill the free afternoon" icon="spark" onPress={() => router.push('/chista')} /> : null}
          <SoftButton label="See the day on the map" icon="map" onPress={() => router.push('/map')} />
        </>
      ) : null}
    </Screen>
  );
}
