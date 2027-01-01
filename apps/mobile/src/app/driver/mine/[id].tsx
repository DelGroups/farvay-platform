import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useAskLocation } from '@/components/Ask';
import { RideMap } from '@/components/RideMap';
import { Card, Hair, Icon, MainButton, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { openNav, seatWords, type DriverRide } from '@/lib/driver';
import { bagWords, bakuWhen, inMinutes } from '@/lib/format';
import { useSharePosition } from '@/lib/sharePosition';
import { C, F, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

const TITLE: Record<DriverRide['step'], string> = { assigned: 'Your next ride', on_way: 'Go to pickup', arrived: 'At the pickup', on_board: 'On the ride', done: 'Ride finished' };

/**
 * One ride of a linked driver (designs DPickup, DRide, DDone): on the way (position shared with the traveller until pickup),
 * arrived, the traveller's 4-digit code, done. It uses the links the server gives for this ride only.
 */
export default function MyRide() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const list = useApi<{ rides: DriverRide[] }>('/api/v1/partner/driver/rides', 10_000);
  const r = list.data?.rides.find((x) => x.bookingId === id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const now = useNow();
  const { ask, sheet } = useAskLocation();
  useSharePosition(r?.step === 'on_way' || r?.step === 'arrived', r?.links.position ?? null, ask);

  async function move(step: string, extra?: { pin: string }) {
    if (!r) return;
    setBusy(true);
    setErr(null);
    try {
      await api(r.links.step, { method: 'POST', body: { step, ...extra } });
      setPin('');
      await list.reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  let footer = null;
  if (r?.step === 'assigned') footer = <MainButton label="I am on the way" busy={busy} onPress={() => move('on_way')} />;
  else if (r?.step === 'on_way') footer = <MainButton label="I have arrived" busy={busy} onPress={() => move('arrived')} />;
  else if (r?.step === 'arrived') footer = <MainButton label="Start the ride" disabled={!/^\d{4}$/.test(pin)} busy={busy} onPress={() => move('on_board', { pin })} a11yHint="Needs the traveller's 4-digit code." />;
  else if (r?.step === 'on_board') footer = <MainButton label="Finish the ride" busy={busy} onPress={() => move('done')} />;
  else if (r?.step === 'done') footer = <MainButton label="Back to your rides" onPress={() => router.replace('/driver/mine')} />;

  const place = r ? (r.step === 'on_board' ? (r.to ?? r.from) : r.from) : '';
  return (
    <Screen header={<TopBar title={r ? TITLE[r.step] : 'Ride'} />} footer={footer} pad={0} gap={0}>
      {sheet}
      {list.error && !list.data ? <View style={{ padding: 20 }}><Note tone="bad">{list.error.message}</Note></View> : null}
      {list.data && !r ? <View style={{ padding: 20 }}><Note>This ride is no longer given to you.</Note></View> : null}
      {r ? (
        <>
          {r.step !== 'done' ? <RideMap at={null} hint={null} /> : null}
          <View style={{ padding: 20, gap: 16 }}>
            {r.step === 'done' ? (
              <View style={{ gap: 8 }}>
                <View style={{ width: 64, height: 64, borderRadius: R.pill, backgroundColor: '#E3F4EC', alignItems: 'center', justifyContent: 'center' }}><Icon name="check" color={C.ok} /></View>
                <T size={32} w={700} a11y="header">Ride finished</T>
              </View>
            ) : (
              <View>
                <T size={15} color={C.muted}>{r.step === 'on_board' ? 'To' : 'Pickup'}</T>
                <T size={r.step === 'on_board' ? 24 : 36} w={700} style={{ letterSpacing: -1 }}>{r.step === 'on_board' ? place : inMinutes(r.pickupAt, now)}</T>
                <T size={15} color={C.muted}>{r.step === 'on_board' ? '' : `${bakuWhen(r.pickupAt)} · ${r.from}`}</T>
              </View>
            )}
            {r.step !== 'done' ? (
              <View style={[s.row, { gap: 10 }]}>
                <SoftButton label="Google Maps" icon="nav" onPress={() => openNav('google', place)} style={{ flex: 1 }} />
                <SoftButton label="Waze" icon="nav" onPress={() => openNav('waze', place)} style={{ flex: 1 }} />
              </View>
            ) : null}
            <SoftButton label={`Message ${r.traveller}`} icon="msg" onPress={() => router.push({ pathname: '/driver/chat/[id]', params: { id: r.bookingId, name: r.traveller } })} />
            {r.step === 'arrived' ? (
              <Card style={{ padding: 16, gap: 10 }}>
                <T size={17} w={600}>{"The traveller's code"}</T>
                <T size={13} color={C.muted}>Ask for the 4-digit code when they get in. It proves this is the right car.</T>
                <TextInput value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" maxLength={4} accessibilityLabel="Traveller's 4-digit code" style={{ fontFamily: F.bold, fontSize: 36, letterSpacing: 12, textAlign: 'center', color: C.ink, backgroundColor: C.sunk, borderRadius: R.field, height: 64 }} />
              </Card>
            ) : null}
            {err ? <Note tone="bad">{err}</Note> : null}
            <Card style={{ paddingHorizontal: 16 }}>
              {([
                ['Ride', r.to ? `${r.from} to ${r.to}` : `${r.from}${r.hours ? `, ${r.hours} hours` : ''}`],
                ['Traveller', r.traveller],
                ['Who and what', `${r.people} ${r.people === 1 ? 'person' : 'people'} · ${bagWords(r.luggage)}`],
                ...(seatWords(r.childSeats) ? [['Child seats', seatWords(r.childSeats)]] : []),
                ...(r.flight ? [['Flight', r.flight]] : []),
                ['Car', `${r.car.model} · ${r.car.plate}`],
                ['Booking', r.ref],
              ] as [string, string][]).map(([k, v], i) => (
                <View key={k}>
                  {i ? <Hair /> : null}
                  <View style={[s.row, { minHeight: 48, justifyContent: 'space-between', gap: 12 }]}>
                    <T size={15} color={C.muted}>{k}</T>
                    <T size={15} w={600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
                  </View>
                </View>
              ))}
            </Card>
            {r.note ? <Note>{`Traveller's note: ${r.note}`}</Note> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
