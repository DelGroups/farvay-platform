import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Switch, View } from 'react-native';
import { useAskLocation } from '@/components/Ask';
import { Logo } from '@/components/Logo';
import { Badge, Card, Note, Screen, SoftButton, T, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { DriverRide } from '@/lib/driver';
import { bagWords, bakuDay, bakuTime } from '@/lib/format';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useAtWork } from '@/lib/sharePosition';

const STEP: Record<DriverRide['step'], [string, 'ok' | 'gold' | 'quiet']> = {
  assigned: ['Given to you', 'quiet'],
  on_way: ['On the way', 'gold'],
  arrived: ['At the pickup', 'gold'],
  on_board: ['On the ride', 'gold'],
  done: ['Done', 'ok'],
};

/** A linked driver's own rides (today, coming, and done in the last day). Only the rides the office gave to this driver. */
export default function MyRides() {
  const { me, signOut } = useAuth();
  const { data, error, reload } = useApi<{ rides: DriverRide[] }>('/api/v1/partner/driver/rides', 15_000);
  const rides = data?.rides ?? [];
  const live = rides.filter((r) => r.step !== 'done');
  const done = rides.filter((r) => r.step === 'done');
  const [atWork, setAtWork] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const { ask, sheet } = useAskLocation();
  const stop = useCallback((w: string) => {
    setAtWork(false);
    setWhy(w);
  }, []);
  useAtWork(atWork, rides.some((r) => r.step === 'on_way' || r.step === 'arrived' || r.step === 'on_board'), ask, stop);
  const row = (r: DriverRide) => (
    <Card key={r.bookingId} onPress={() => router.push(`/driver/mine/${r.bookingId}`)} label={`${bakuDay(r.pickupAt)} ${bakuTime(r.pickupAt)}, ${r.from}${r.to ? ` to ${r.to}` : ''}`} style={{ padding: 16, gap: 6 }}>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <T size={17} w={700}>{`${bakuDay(r.pickupAt)}, ${bakuTime(r.pickupAt)}`}</T>
        <Badge label={STEP[r.step][0]} tone={STEP[r.step][1]} />
      </View>
      <T size={15} w={600}>{r.from}</T>
      {r.to ? <T size={13} color={C.muted}>{`to ${r.to}`}</T> : r.hours ? <T size={13} color={C.muted}>{`${r.hours} hours with the car`}</T> : null}
      <T size={13} color={C.muted}>{`${r.traveller} · ${r.people} ${r.people === 1 ? 'person' : 'people'} · ${bagWords(r.luggage)} · ${r.car.plate}`}</T>
    </Card>
  );
  return (
    <Screen footer={<SoftButton label="Sign out" onPress={async () => {
    // Off the company map first, while the sign-in still works.
    if (atWork) await api('/api/v1/partner/driver/position', { method: 'DELETE' }).catch(() => {});
    setAtWork(false);
    await signOut();
  }} />}>
      <Logo height={22} />
      <View>
        <T size={32} w={700} a11y="header">Your rides</T>
        <T size={13} color={C.muted}>{`Signed in as ${me?.email ?? ''}. Rides your company gives you show here.`}</T>
      </View>
      {sheet}
      <View style={[s.row, { borderRadius: R.panel, backgroundColor: atWork ? C.okSoft : C.sunk, padding: 16, gap: 14 }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <T size={20} w={700} color={atWork ? C.ok : C.ink}>{atWork ? 'At work' : 'Not at work'}</T>
          <T size={15} w={500} color={atWork ? C.ok : C.muted}>{atWork ? 'Your company sees where you are until you stop or leave the app closed for a while.' : 'Switch on so your company sees you on its map and can give you rides.'}</T>
        </View>
        <Switch value={atWork} onValueChange={(v) => { setWhy(null); setAtWork(v); }} accessibilityLabel="At work" trackColor={{ true: C.ok, false: C.line }} thumbColor={C.white} />
      </View>
      {atWork ? <T size={13} color={C.muted}>Only your company sees it, only while this is on. It switches off by itself after 4 hours without a ride, or when the app stays closed.</T> : null}
      {why ? <Note>{why}</Note> : null}
      {error && !data ? <Note tone="bad" action={{ label: 'Try again', onPress: () => reload() }}>{error.status === 0 ? 'No internet. Connect and try again.' : error.message}</Note> : null}
      {data && !live.length ? <Note>No rides given to you right now. When the office gives you one, it shows here.</Note> : null}
      {live.map(row)}
      {done.length ? <T size={17} w={700}>Done today</T> : null}
      {done.map(row)}
    </Screen>
  );
}
