import { router } from 'expo-router';
import { View } from 'react-native';
import { Logo } from '@/components/Logo';
import { Badge, Card, Note, Screen, SoftButton, T, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { DriverRide } from '@/lib/driver';
import { bagWords, bakuDay, bakuTime } from '@/lib/format';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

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
    <Screen footer={<SoftButton label="Sign out" onPress={signOut} />}>
      <Logo height={22} />
      <View>
        <T size={32} w={700} a11y="header">Your rides</T>
        <T size={13} color={C.muted}>{`Signed in as ${me?.email ?? ''}. Rides your company gives you show here.`}</T>
      </View>
      {error && !data ? <Note tone="bad" action={{ label: 'Try again', onPress: () => reload() }}>{error.status === 0 ? 'No internet. Connect and try again.' : error.message}</Note> : null}
      {data && !live.length ? <Note>No rides given to you right now. When the office gives you one, it shows here.</Note> : null}
      {live.map(row)}
      {done.length ? <T size={17} w={700}>Done today</T> : null}
      {done.map(row)}
    </Screen>
  );
}
