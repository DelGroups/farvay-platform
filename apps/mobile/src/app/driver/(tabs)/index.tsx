import * as Haptics from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { CityMap } from '@/components/CityMap';
import { Badge, Card, Icon, Note, Screen, T, s } from '@/components/ui';
import { doneAt, getOnline, left, passedIds, rideLine, setOnline, whenLine, type PartnerBooking, type PartnerRequest } from '@/lib/driver';
import { azn, bakuDay, bakuIso, bakuWhen } from '@/lib/format';
import { C, R, RAISED } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

/**
 * Driver home (design DHome): the online switch, the newest request to answer, today's numbers and the next booked ride.
 * While online the app checks for requests every 5 seconds; a ride-now request opens the full-screen alert.
 */
export default function DriverHome() {
  const [online, setOn] = useState(false);
  const [passed, setPassed] = useState<string[]>([]);
  useFocusEffect(
    useCallback(() => {
      getOnline().then(setOn);
      passedIds().then(setPassed);
    }, []),
  );
  const reqs = useApi<{ requests: PartnerRequest[] }>(online ? '/api/v1/partner/requests' : null, 5000);
  const books = useApi<{ bookings: PartnerBooking[] }>('/api/v1/partner/bookings', 20_000);
  const now = useNow(1000);
  const open = (reqs.data?.requests ?? []).filter((r) => !r.myOffer && !passed.includes(r.id) && new Date(r.offersCloseAt).getTime() > now);
  const first = open[0];

  // A new ride-now request: a buzz and the full-screen alert, once per request.
  const seen = useRef(new Set<string>());
  useEffect(() => {
    for (const r of open) {
      if (seen.current.has(r.id)) continue;
      seen.current.add(r.id);
      if (r.mode === 'now') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        router.push(`/driver/request/${r.id}`);
        break;
      }
    }
  }, [open]);

  const today = bakuIso(new Date(now)).slice(0, 10);
  const all = books.data?.bookings ?? [];
  const doneToday = all.filter((b) => b.status === 'completed' && bakuDay(doneAt(b) ?? '1970-01-01') === today);
  const next = all.filter((b) => b.status === 'paid' && new Date(b.ride.pickupAt).getTime() > now - 3 * 3600e3).sort((a, b) => a.ride.pickupAt.localeCompare(b.ride.pickupAt))[0];

  async function toggle(v: boolean) {
    setOn(v);
    await setOnline(v);
  }
  return (
    <Screen gap={16}>
      <T size={32} w={700} a11y="header">Home</T>
      <View style={[s.row, { borderRadius: R.panel, backgroundColor: online ? C.okSoft : C.sunk, padding: 16, gap: 14 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <T size={20} w={700} color={online ? C.ok : C.ink}>{online ? 'You are online' : 'You are offline'}</T>
          <T size={15} w={500} color={online ? C.ok : C.muted}>{online ? 'Ride requests can reach you' : 'Switch on to get ride requests'}</T>
        </View>
        <Switch value={online} onValueChange={toggle} accessibilityLabel="Online" trackColor={{ true: C.ok, false: C.line }} thumbColor={C.white} />
      </View>

      {online && first ? (
        <Pressable onPress={() => router.push(`/driver/request/${first.id}`)} accessibilityRole="button" accessibilityLabel={`New ride ${first.trip}, ${left(first.offersCloseAt, now)} left to answer`} style={[s.row, { borderRadius: R.card, backgroundColor: C.ink, paddingHorizontal: 16, paddingVertical: 14, gap: 14, boxShadow: RAISED }]}>
          <View style={{ minWidth: 52, height: 44, paddingHorizontal: 6, borderRadius: R.pill, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}>
            <T size={15} w={700}>{left(first.offersCloseAt, now)}</T>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T size={17} w={600} color={C.white}>{first.mode === 'now' ? 'New ride now' : `New ride, ${whenLine(first)}`}</T>
            <T size={13} w={500} color="#B9C5DE" lines={1}>{`${first.trip} · ${open.length > 1 ? `${open.length} waiting` : 'left to answer'}`}</T>
          </View>
          <Icon name="chev" color={C.white} />
        </Pressable>
      ) : null}
      {online && reqs.data && !first ? <Note>No new requests right now. They appear here and buzz the phone.</Note> : null}
      {reqs.error && online ? <Note tone="bad">{reqs.error.status === 0 ? 'No internet. Requests cannot reach you now.' : reqs.error.message}</Note> : null}

      <View style={{ height: 190, borderRadius: R.panel, overflow: 'hidden' }}>
        <CityMap sights={[]} selected={null} onSelect={() => {}} showMe={online} />
      </View>

      <View style={[s.row, { gap: 12, paddingHorizontal: 4 }]}>
        <Stat big={String(doneToday.length)} small="rides today" />
        <Stat big={azn(doneToday.reduce((a, b) => a + b.total, 0))} small="customers paid today" />
        <Stat big={String(all.filter((b) => b.status === 'paid').length)} small="booked ahead" />
      </View>

      <T size={17} w={600} a11y="header">Next booked ride</T>
      {next ? (
        <Card onPress={() => router.push(`/driver/job/${next.id}`)} style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 8 }} label={`Next ride ${bakuWhen(next.ride.pickupAt)}`}>
          <View style={[s.row, { justifyContent: 'space-between' }]}>
            <T size={17} w={600}>{next.ride.mode === 'now' ? 'Now' : bakuWhen(next.ride.pickupAt)}</T>
            <T size={20} w={700}>{azn(next.total)}</T>
          </View>
          <View style={{ gap: 2 }}>
            <T size={15} w={500}>{next.ride.from}</T>
            <T size={13} color={C.muted}>{next.ride.to ? `to ${next.ride.to}` : `${next.ride.hours} hours`}</T>
          </View>
          <View style={[s.row, { gap: 8, justifyContent: 'space-between' }]}>
            <T size={13} color={C.muted}>{rideLine(next.ride)}</T>
            <Badge label={next.driveBy.step ? 'Driver named' : 'Confirmed'} tone="ok" />
          </View>
        </Card>
      ) : (
        <Note>{books.loading ? 'Loading your rides…' : 'No booked rides yet.'}</Note>
      )}
    </Screen>
  );
}

function Stat({ big, small }: { big: string; small: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T size={24} w={700} style={{ letterSpacing: -0.5 }}>{big}</T>
      <T size={13} w={500} color={C.muted}>{small}</T>
    </View>
  );
}
