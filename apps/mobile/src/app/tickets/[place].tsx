import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Chip, Field, Hair, Loading, MainButton, Note, Screen, Stepper, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { azn, bakuIso, dayLabel } from '@/lib/format';
import { photoFor } from '@/lib/images';
import { openPayment } from '@/lib/pay';
import { C } from '@/lib/theme';
import type { TicketOrder, TicketPlace } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

/** A time slot: a plain time, or (timed departures) a time with seats left. */
type Slot = { time: string; seatsLeft?: number; bookable?: boolean };
const slotOf = (x: string | Slot): Slot => (typeof x === 'string' ? { time: x } : x);
type Day = { place: TicketPlace; day: string; bookable: boolean; why: string | null; slots: (string | Slot)[] | null; freeCancelUntil: string | null };

function nextDays(n: number) {
  return Array.from({ length: n }, (_, i) => bakuIso(new Date(Date.now() + i * 86400_000)).slice(0, 10));
}

export default function TicketPlaceScreen() {
  const { place } = useLocalSearchParams<{ place: string }>();
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const days = nextDays(14);
  const [day, setDay] = useState(days[1]!);
  const [slot, setSlot] = useState<string | null>(null);
  const [q, setQ] = useState<Record<string, number>>({ adult: 1 });
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, error, loading } = useApi<Day>(`/api/v1/tickets/${place}?day=${day}`);
  const p = data?.place;
  const total = p ? p.types.reduce((sum, t) => sum + (q[t.id] ?? 0) * t.price, 0) : 0;
  const count = Object.values(q).reduce((a, b) => a + b, 0);
  const needSlot = Boolean(data?.slots?.length) && !slot;

  async function buy() {
    if (!p || !me) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ order: TicketOrder; continueUrl: string }>('/api/v1/tickets/orders', {
        method: 'POST',
        body: { items: [{ place: p.id, day, ...(slot ? { slot } : {}), quantities: q }], name: name.trim(), email: me.email, expectedTotal: total },
      });
      await openPayment(r.continueUrl);
      router.replace(`/ticket/${r.order.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<TopBar title={p?.name ?? 'Tickets'} />}
      gap={14}
      footer={p ? <MainButton label={count ? `Buy for ${azn(total)}` : 'Choose tickets'} onPress={() => signedIn(buy)} busy={busy} disabled={!count || !data?.bookable || needSlot || (Boolean(me) && name.trim().length < 2)} a11yHint="Opens the secure payment page." /> : null}
    >
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {p ? (
        <>
          <Image source={photoFor(p.id)} style={{ height: 180, borderRadius: 20 }} contentFit="cover" accessibilityLabel={p.name} />
          <T size={15} color={C.muted}>{`${p.where} · ${p.duration}`}</T>
          <T size={15} w={600}>Day</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
            {days.map((d, i) => (
              <Chip key={d} label={i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayLabel(d)} on={d === day} onPress={() => { setDay(d); setSlot(null); }} />
            ))}
          </ScrollView>
          {data && !data.bookable ? <Note tone="bad">{data.why ?? 'Not open that day. Choose another day.'}</Note> : null}
          {data?.slots?.length ? (
            <>
              <T size={15} w={600}>Entry time</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {data.slots.map(slotOf).map((x) => {
                  const off = x.bookable === false || x.seatsLeft === 0;
                  const label = `${x.time}${off ? ', full' : x.seatsLeft !== undefined && x.seatsLeft <= 10 ? `, ${x.seatsLeft} left` : ''}`;
                  return <Chip key={x.time} label={label} on={slot === x.time} onPress={off ? undefined : () => setSlot(x.time)} />;
                })}
              </View>
            </>
          ) : null}
          <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            {p.types.map((t, i) => (
              <View key={t.id}>
                {i ? <Hair /> : null}
                <Stepper label={`${t.name} · ${t.price ? azn(t.price) : 'free'}`} note={t.who} value={q[t.id] ?? 0} onChange={(n) => setQ({ ...q, [t.id]: n })} max={30} />
              </View>
            ))}
          </Card>
          {me ? <Field label="Name on the tickets" icon="user" value={name} onChangeText={setName} placeholder="Full name" autoComplete="name" textContentType="name" /> : null}
          <T size={13} color={C.muted}>{p.cancelRule}</T>
          {err ? <Note tone="bad">{err}</Note> : null}
        </>
      ) : null}
    </Screen>
  );
}
