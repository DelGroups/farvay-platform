import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { RideMap } from '@/components/RideMap';
import { Badge, Card, Hair, Icon, Loading, MainButton, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { azn, bakuWhen } from '@/lib/format';
import { openPayment } from '@/lib/pay';
import { C, R } from '@/lib/theme';
import type { Booking, Offer, Ride, TransferRequest } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

type Answer = { booking: Booking; offer: Offer | null; request: TransferRequest | null; ride: Ride | null };

const STEP_WORDS: Record<Ride['step'], string> = {
  assigned: 'Driver named',
  on_way: 'Driver on the way',
  arrived: 'Driver is here',
  on_board: 'On the way',
  done: 'Arrived',
};
const STATUS: Record<string, { label: string; tone: 'ok' | 'gold' | 'quiet' | 'bad' }> = {
  held: { label: 'Waiting for payment', tone: 'gold' },
  paid: { label: 'Booked', tone: 'ok' },
  completed: { label: 'Done', tone: 'quiet' },
  cancelled: { label: 'Cancelled', tone: 'bad' },
  expired: { label: 'Time ran out', tone: 'bad' },
};

/** One booked ride: pay if still held, then the live ride (driver, plate, pickup code, position), read every few seconds. */
export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<Answer>(`/api/v1/bookings/${id}`, 5000);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sure, setSure] = useState(false);

  const b = data?.booking;
  const ride = data?.ride;
  const st = b ? (STATUS[b.status] ?? { label: b.status, tone: 'quiet' as const }) : null;

  async function pay() {
    if (!b) return;
    setBusy(true);
    setErr(null);
    try {
      const p = await api<{ continueUrl: string }>(`/api/v1/bookings/${b.id}/payment`, { method: 'POST', body: {} });
      await openPayment(p.continueUrl);
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function cancel() {
    if (!b) return;
    if (!sure) return setSure(true);
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/v1/bookings/${b.id}/cancel`, { method: 'POST', body: {} });
      setSure(false);
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const now = useNow();
  const free = data?.offer ? new Date(data.offer.freeCancelUntil).getTime() > now : false;

  return (
    <Screen header={<TopBar title={ride && b?.status === 'paid' ? 'Live ride' : 'Your ride'} right={st ? <Badge label={st.label} tone={st.tone} /> : undefined} />} footer={b?.status === 'held' ? <MainButton label={`Pay ${azn(b.total)}`} onPress={pay} busy={busy} a11yHint="Opens the secure payment page." /> : null} pad={0} gap={0}>
      {loading && !data ? <Loading /> : null}
      {error && !data ? <View style={{ padding: 20 }}><Note tone="bad">{error.message}</Note></View> : null}
      {b ? (
        <>
          {b.status === 'paid' ? <RideMap at={ride?.driverAt ? { lat: ride.driverAt.lat, lng: ride.driverAt.lng } : null} /> : null}
          <View style={{ padding: 20, gap: 16 }}>
            {ride && b.status === 'paid' ? (
              <>
                <View>
                  <T size={15} color={C.muted}>{STEP_WORDS[ride.step]}</T>
                  <T size={32} w={700} a11y="header">
                    {ride.driverAt?.kmAway != null && ride.step === 'on_way' ? `${ride.driverAt.kmAway} km away` : STEP_WORDS[ride.step]}
                  </T>
                </View>
                <View style={[s.row, { gap: 6 }]}>
                  {(['assigned', 'on_way', 'arrived', 'on_board', 'done'] as const).map((x, i, all) => (
                    <View key={x} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: all.indexOf(ride.step) >= i ? C.gold : C.line }} />
                  ))}
                </View>
                <Card style={{ padding: 16 }}>
                  <View style={[s.row, { gap: 12 }]}>
                    <View style={{ width: 48, height: 48, borderRadius: R.pill, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name="user" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T size={17} w={600}>{ride.driver}</T>
                      <T size={13} color={C.muted}>{`${data?.offer?.company.name ?? ''} · ${ride.car.model}`}</T>
                    </View>
                    <View style={{ backgroundColor: C.sunk, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 }} accessibilityLabel={`Plate ${ride.car.plate}`}>
                      <T size={17} w={700} style={{ letterSpacing: 1.5 }}>{ride.car.plate}</T>
                    </View>
                  </View>
                </Card>
                {ride.pin ? (
                  <Note tone="gold">{`Your pickup code is ${ride.pin.split('').join(' ')}. Tell it to the driver when you get in, so you know it is the right car.`}</Note>
                ) : null}
                <SoftButton label="Share this ride" icon="share" onPress={() => Share.share({ message: `My Ride2Room ride ${b.ref}: ${data?.request?.trip ?? ''}. Driver ${ride.driver}, ${ride.car.model}, plate ${ride.car.plate}.` })} />
                <View style={[s.row, { gap: 8 }]}>
                  <Icon name="shield" size={18} color={C.ok} />
                  <T size={13} color={C.muted} style={{ flex: 1 }}>We follow this ride with you. If the driver runs late, you hear from us first.</T>
                </View>
              </>
            ) : null}

            <Card style={{ paddingHorizontal: 16 }}>
              {[
                ['Trip', data?.request?.trip ?? ''],
                ['Pickup', data?.request ? (data.request.mode === 'now' ? 'Now' : bakuWhen(data.request.pickupAt)) : ''],
                ['Company', data?.offer?.company.name ?? ''],
                ['Total', `${azn(b.total)}, all included`],
                ['Booking', b.ref],
              ].map(([k, v], i) => (
                <View key={k}>
                  {i ? <Hair /> : null}
                  <View style={[s.row, { minHeight: 48, justifyContent: 'space-between', gap: 12 }]}>
                    <T size={15} color={C.muted}>{k}</T>
                    <T size={15} w={600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
                  </View>
                </View>
              ))}
            </Card>
            {b.status === 'held' && b.holdUntil ? <T size={13} color={C.muted}>{`The price is held until ${bakuWhen(b.holdUntil)}.`}</T> : null}
            {err ? <Note tone="bad">{err}</Note> : null}
            {(b.status === 'paid' || b.status === 'held') && ride?.step !== 'on_board' && ride?.step !== 'done' ? (
              <>
                {sure ? <Note tone={free ? 'quiet' : 'bad'}>{b.status === 'held' ? 'Nothing was paid, so nothing is charged.' : free ? 'Free cancellation: the full amount comes back to your card.' : 'The free cancellation time has passed: this cancellation is not refunded.'}</Note> : null}
                <SoftButton label={sure ? 'Yes, cancel this ride' : 'Cancel ride'} danger onPress={cancel} />
              </>
            ) : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
