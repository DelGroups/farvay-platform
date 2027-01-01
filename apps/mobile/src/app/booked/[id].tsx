import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useAskPush } from '@/components/Ask';
import { FLOW, Icon, Loading, MainButton, Note, Screen, Steps, T, s } from '@/components/ui';
import { azn, bakuTime, bakuWhen } from '@/lib/format';
import { remindAt } from '@/lib/remind';
import { C, R } from '@/lib/theme';
import type { BookingAnswer } from '@/lib/types';
import { useApi } from '@/lib/useApi';

/** Booked (design "Booked"): what happens next, then "Follow your driver" opens the live ride. */
export default function Booked() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading } = useApi<BookingAnswer>(`/api/v1/bookings/${id}`, 8000);
  const { offer, sheet } = useAskPush();
  const b = data?.booking;
  const r = data?.request;
  const ride = data?.ride;

  // Once: our note about notifications, then a "time to leave" reminder 30 minutes before a later pickup.
  const pickup = r && r.mode !== 'now' ? r.pickupAt : null;
  useEffect(() => {
    if (b?.status !== 'paid') return;
    offer();
    if (pickup && r) remindAt(`ride-${b.id}`, new Date(new Date(pickup).getTime() - 30 * 60_000), 'Your ride in 30 minutes', `Pickup at ${bakuTime(pickup)}. Open Ride2Room to follow your driver.`);
  }, [b?.status, b?.id, b?.ref, pickup, r, offer]);

  const head = ride ? (ride.step === 'assigned' ? `Booked. ${ride.driver} will drive you.` : `Booked. ${ride.driver} is on the way.`) : 'Booked.';
  const body = !r
    ? ''
    : ride
      ? `${ride.car.model}, plate ${ride.car.plate}. You will hear from us when the driver is outside.`
      : r.mode === 'now'
        ? `${data?.offer?.company.name ?? 'The company'} is naming your driver now. You will see the car and plate here.`
        : `Pickup ${bakuWhen(r.pickupAt)} at ${r.from}. ${data?.offer?.company.name ?? 'The company'} names your driver before then.`;
  return (
    <Screen footer={b ? <MainButton label={ride ? 'Follow your driver' : 'See your ride'} onPress={() => router.replace(`/booking/${id}`)} /> : null}>
      {sheet}
      <Steps items={FLOW} at={3} />
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {b ? (
        <>
          <View style={{ gap: 12, paddingTop: 12 }}>
            <View style={{ width: 64, height: 64, borderRadius: R.pill, backgroundColor: C.okSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={32} color={C.ok} width={2.4} />
            </View>
            <T size={32} w={700} a11y="header" style={{ letterSpacing: -1 }}>{head}</T>
            <T size={17} color={C.muted}>{body}</T>
          </View>
          <View style={{ backgroundColor: C.sunk, borderRadius: R.card, paddingHorizontal: 16, paddingVertical: 8 }}>
            {(
              [
                ['Booking', b.ref],
                ['Car', ride ? `${ride.car.model} · ${ride.car.plate}` : (data?.offer?.car.model ?? '')],
                ['Paid', `${azn(b.total)} by card`],
              ] as const
            ).map(([k, v]) => (
              <View key={k} style={[s.row, { justifyContent: 'space-between', gap: 12, paddingVertical: 6 }]}>
                <T size={15} color={C.muted}>{k}</T>
                <T size={15} w={600}>{v}</T>
              </View>
            ))}
          </View>
          <View style={{ gap: 14 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Icon name="shield" size={20} color={C.ok} />
              <T size={15} style={{ flex: 1 }}>We follow this ride with you from start to end</T>
            </View>
            <View style={[s.row, { gap: 8 }]}>
              <Icon name="share" size={20} />
              <T size={15} style={{ flex: 1 }}>You can share the live ride with someone you trust</T>
            </View>
          </View>
        </>
      ) : null}
    </Screen>
  );
}
