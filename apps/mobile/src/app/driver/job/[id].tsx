import * as Linking from 'expo-linking';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import { useAskLocation } from '@/components/Ask';
import { RideMap } from '@/components/RideMap';
import { Badge, Card, Chip, Hair, Icon, MainButton, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { carFits, openNav, rideLine, type PartnerBooking, type PartnerCar, type PartnerDriver, type PartnerMe } from '@/lib/driver';
import { azn, bagWords, bakuWhen, inMinutes } from '@/lib/format';
import { C, F, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

type Step = PartnerBooking['driveBy']['step'];
const TITLE: Record<string, string> = { none: 'Booked ride', assigned: 'Booked ride', on_way: 'Go to pickup', arrived: 'At the pickup', on_board: 'On the ride', done: 'Ride finished' };

/**
 * One booked ride for the driver, step by step (designs DPickup, DRide, DDone): give it to a driver and car, on the way
 * (the phone shares its position with the traveller until pickup), arrived, the traveller's 4-digit code, done.
 * Every step is an event on the server; a wrong code is counted there.
 */
export default function DriverJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const list = useApi<{ bookings: PartnerBooking[] }>('/api/v1/partner/bookings', 10_000);
  const fleet = useApi<{ cars: PartnerCar[]; drivers: PartnerDriver[] }>('/api/v1/partner/cars');
  const me = useApi<PartnerMe>('/api/v1/partner/me');
  const b = list.data?.bookings.find((x) => x.id === id);
  const r = b?.ride;
  const step: Step = b?.status === 'completed' ? 'done' : (b?.driveBy.step ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [driverId, setDriverId] = useState<string | null>(null);
  const [carId, setCarId] = useState<string | null>(null);
  const now = useNow();
  const { ask, sheet } = useAskLocation();

  // Between "on the way" and pickup, the phone sends where it is every 10 seconds (only the newest reading is kept).
  const sharing = step === 'on_way' || step === 'arrived';
  useEffect(() => {
    if (!sharing || Platform.OS === 'web') return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    let last = 0;
    ask().then(async (ok) => {
      if (!ok || cancelled) return;
      const w = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 20 }, (p) => {
        if (Date.now() - last < 9_000) return;
        last = Date.now();
        api(`/api/v1/partner/bookings/${id}/ride/position`, { method: 'POST', body: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.min(100_000, p.coords.accuracy ?? 50) } }).catch(() => {});
      });
      // The screen may have closed while the watch was starting: stop it at once.
      if (cancelled) w.remove();
      else sub = w;
    });
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [sharing, id, ask]);

  async function call(path: string, body: unknown) {
    setBusy(true);
    setErr(null);
    try {
      await api(path, { method: 'POST', body });
      setPin('');
      await list.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const move = (to: 'on_way' | 'arrived' | 'on_board' | 'done', extra?: { pin: string }) => call(`/api/v1/partner/bookings/${id}/ride/step`, { step: to, ...extra });

  const cars = r ? (fleet.data?.cars ?? []).filter((c) => carFits(c, r)) : [];
  const rawShare = me.data?.rules['share.car'];
  const share = typeof rawShare === 'number' && rawShare >= 0 && rawShare < 100 ? rawShare : null;
  const fee = b && share !== null ? Math.round(b.total * share) / 100 : null;

  let footer = null;
  if (b && b.status === 'paid') {
    if (b.luggageToConfirm) footer = null;
    else if (!step) footer = <MainButton label="Give this ride" disabled={!(driverId ?? fleet.data?.drivers[0]?.id) || !(carId ?? cars[0]?.id)} busy={busy} onPress={() => call(`/api/v1/partner/bookings/${id}/ride`, { driverId: driverId ?? fleet.data?.drivers[0]?.id, carId: carId ?? cars[0]?.id })} />;
    else if (step === 'assigned') footer = <MainButton label="I am on the way" busy={busy} onPress={() => move('on_way')} a11yHint="The traveller sees you are coming and where your car is." />;
    else if (step === 'on_way') footer = <MainButton label="I have arrived" busy={busy} onPress={() => move('arrived')} />;
    else if (step === 'arrived') footer = <MainButton label="Start the ride" disabled={!/^\d{4}$/.test(pin)} busy={busy} onPress={() => move('on_board', { pin })} a11yHint="Needs the traveller's 4-digit code." />;
    else if (step === 'on_board') footer = <MainButton label="Finish the ride" busy={busy} onPress={() => move('done')} />;
  } else if (step === 'done') footer = <MainButton label="Back to new rides" onPress={() => router.replace('/driver')} />;

  return (
    <Screen header={<TopBar title={TITLE[step ?? 'none'] ?? 'Ride'} right={b?.passenger.name ? <Badge label="Paid" tone="ok" /> : undefined} />} pad={0} gap={0} footer={footer}>
      {sheet}
      {!b ? <View style={{ padding: 20 }}><Note tone={list.error ? 'bad' : 'quiet'}>{list.error ? list.error.message : list.loading ? 'Loading…' : 'This ride is not on your list.'}</Note></View> : null}
      {b && r ? (
        <>
          {step === 'on_way' || step === 'arrived' || step === 'on_board' ? <RideMap at={null} height={300} hint={null} /> : null}
          <View style={{ padding: 20, gap: 16 }}>
            {step === 'done' ? (
              <>
                <View style={{ width: 64, height: 64, borderRadius: R.pill, backgroundColor: C.okSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="check" size={32} color={C.ok} width={2.4} />
                </View>
                <T size={32} w={700} a11y="header">Ride finished</T>
                <T size={15} color={C.muted}>{r.trip}</T>
                <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
                  <Row k="Customer paid" v={azn(b.total)} />
                  <Hair />
                  <Row k="Ride2Room fee" v={fee !== null ? azn(fee) : 'As in your partner terms'} />
                  <Hair />
                  <Row k="Your company gets" v={fee !== null ? azn(Math.round((b.total - fee) * 100) / 100) : 'See Earnings'} strong />
                </Card>
                <Note>Ride2Room pays your company after the ride, as in your partner terms.</Note>
              </>
            ) : (
              <>
                <View style={[s.row, { alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }]}>
                  <View>
                    <T size={15} color={C.muted}>{step === 'on_board' ? 'To' : 'Pickup'}</T>
                    <T size={step === 'on_board' ? 24 : r.mode === 'now' || new Date(r.pickupAt).getTime() - now < 3_600_000 ? 44 : 28} w={700} style={{ letterSpacing: -1 }}>{step === 'on_board' ? (r.to ?? `${r.hours} hours`) : r.mode === 'now' ? 'Now' : inMinutes(r.pickupAt, now)}</T>
                  </View>
                  <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
                    <T size={15} color={C.muted}>{bakuWhen(r.pickupAt)}</T>
                    <T size={17} w={600} style={{ textAlign: 'right' }}>{step === 'on_board' ? `${r.km ?? ''} km` : r.from}</T>
                  </View>
                </View>
                <View style={[s.row, { gap: 14, flexWrap: 'wrap' }]}>
                  <Badge label={b.passenger.name ?? 'Traveller'} tone="quiet" icon="user" />
                  <Badge label={`${r.people} ${r.people === 1 ? 'person' : 'people'}`} tone="quiet" icon="users" />
                  <Badge label={bagWords(r.luggage)} tone="quiet" icon="bag" />
                </View>
                {r.flight ? <T size={15}>{`Flight ${r.flight}: follow its landing time.`}</T> : null}
                {step === 'on_way' || step === 'on_board' || step === 'assigned' ? (
                  <View style={[s.row, { gap: 10 }]}>
                    <SoftButton label="Google Maps" icon="nav" onPress={() => openNav('google', step === 'on_board' ? (r.to ?? r.from) : r.from)} style={{ flex: 1 }} />
                    <SoftButton label="Waze" icon="nav" onPress={() => openNav('waze', step === 'on_board' ? (r.to ?? r.from) : r.from)} style={{ flex: 1 }} />
                  </View>
                ) : null}
                {b.passenger.phone ? <SoftButton label="Call the traveller" icon="phone" onPress={() => Linking.openURL(`tel:${b.passenger.phone!.replace(/[^\d+]/g, '')}`)} /> : null}
                {step === 'arrived' ? (
                  <Card style={{ padding: 16, gap: 10 }}>
                    <T size={17} w={600}>{"The traveller's code"}</T>
                    <T size={13} color={C.muted}>Ask for the 4-digit code when they get in. It proves this is the right car.</T>
                    <TextInput value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4} accessibilityLabel="Traveller's 4-digit code" style={{ fontFamily: F.bold, fontSize: 36, letterSpacing: 12, textAlign: 'center', color: C.ink, backgroundColor: C.sunk, borderRadius: R.field, height: 64 }} />
                  </Card>
                ) : null}
                {b.luggageToConfirm ? (
                  <Card style={{ padding: 16, gap: 10 }}>
                    <T size={17} w={600}>Confirm the bags</T>
                    <T size={15}>{`This ride was booked at your automatic price. Bags: ${bagWords(r.luggage)}. Do they fit ${b.car.model}?`}</T>
                    <View style={[s.row, { gap: 10 }]}>
                      <SoftButton label="They fit" primary onPress={() => call(`/api/v1/partner/bookings/${id}/luggage`, { fits: true })} style={{ flex: 1 }} />
                      <SoftButton label="They do not fit" danger onPress={() => call(`/api/v1/partner/bookings/${id}/luggage`, { fits: false })} style={{ flex: 1 }} />
                    </View>
                  </Card>
                ) : null}
                {!step && b.status === 'paid' && !b.luggageToConfirm ? (
                  <>
                    <T size={15} w={600}>Driver</T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {(fleet.data?.drivers ?? []).map((d, i) => (
                        <Chip key={d.id} label={d.name} on={(driverId ?? (i === 0 ? d.id : null)) === d.id} onPress={() => setDriverId(d.id)} />
                      ))}
                    </View>
                    <T size={15} w={600}>Car</T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {cars.map((c, i) => (
                        <Chip key={c.id} label={`${c.model} · ${c.plate}`} on={(carId ?? (i === 0 ? c.id : null)) === c.id} onPress={() => setCarId(c.id)} />
                      ))}
                    </View>
                  </>
                ) : null}
                <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
                  <Row k="Ride" v={r.trip} />
                  <Hair />
                  <Row k="Who and what" v={rideLine(r)} />
                  <Hair />
                  <Row k="Price" v={`${azn(b.total)}, paid online`} />
                  <Hair />
                  <Row k="Booking" v={b.ref} />
                </Card>
                {r.note ? <Note>{`Traveller's note: ${r.note}`}</Note> : null}
              </>
            )}
            {err ? <Note tone="bad">{err}</Note> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', minHeight: 44, gap: 12, paddingVertical: 6 }]}>
      <T size={15} color={strong ? C.ink : C.muted} w={strong ? 600 : 400}>{k}</T>
      <T size={strong ? 17 : 15} w={strong ? 700 : 600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
    </View>
  );
}
