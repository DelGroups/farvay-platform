import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { HallPlan } from '@/components/HallPlan';
import { Card, Chip, Field, Hair, Loading, MainButton, Note, Screen, SoftButton, Stepper, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { bestSeats, eventPicPath, orderTotal, ticketCount, type EventSession, type Seat } from '@/lib/events';
import { azn, bakuWhen, dayLabel } from '@/lib/format';
import { openPayment } from '@/lib/pay';
import { siteUrl } from '@/lib/site';
import { C } from '@/lib/theme';
import type { TicketOrder } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';
import { useSignedIn } from '@/lib/useSignedIn';

/**
 * One event: facts, dates, then seats on the plan of the hall (or tickets per area), kept 10 minutes while you pay on the
 * payment provider's page (POST /api/v1/events/orders). Nothing is paid without the tap on the pay button.
 */
export default function EventScreen() {
  const { id, session } = useLocalSearchParams<{ id: string; session?: string }>();
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const now = useNow();
  const [n, setN] = useState(Number(session) || 1);
  const path = `/api/v1/events/${encodeURIComponent(String(id))}?session=${n}`;
  const { data, error, loading, reload } = useApi<EventSession>(path, 30000);
  const e = data?.event;
  const [seats, setSeats] = useState<string[]>([]);
  const [areas, setAreas] = useState<Record<string, number>>({});
  const [qn, setQn] = useState(2);
  const [band, setBand] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);
  const max = e?.maxTickets ?? 6;
  const count = ticketCount(seats, areas);
  const total = data ? orderTotal(data, seats, areas) : 0;
  const who = name ?? me?.name ?? '';
  const pic = e ? eventPicPath(e.id, true) : null;
  const bands = e?.prices.filter((p) => p.band) ?? [];
  // Start on the first price that still has the asked number of seats side by side.
  const fits = (b: string) => Boolean(data?.seats && bestSeats(data.seats, b, qn));
  const chosenBand = band ?? bands.find((b) => fits(b.band!))?.band ?? bands[0]?.band ?? null;
  const chosen = data?.seats?.filter((x) => seats.includes(x.id)) ?? [];

  function pickDate(k: number) {
    setN(k);
    setSeats([]);
    setAreas({});
    setSaid(null);
    setErr(null);
  }

  function toggle(seat: Seat) {
    setSaid(null);
    setErr(null);
    if (seats.includes(seat.id)) return setSeats(seats.filter((x) => x !== seat.id));
    if (count >= max) return setErr(`You can book at most ${max} tickets in one order.`);
    setSeats([...seats, seat.id]);
  }

  function letUsChoose() {
    if (!data?.seats || !chosenBand) return;
    const run = bestSeats(data.seats, chosenBand, qn);
    if (!run) return setErr(`There are no ${qn} free seats side by side at this price. Try fewer seats or another price.`);
    setErr(null);
    setSeats(run.map((x) => x.id));
    setSaid(`We chose: ${run[0]!.part}, row ${run[0]!.row}, seats ${run.map((x) => x.seat).join(', ')}. You can change them on the plan.`);
  }

  async function buy() {
    if (!e || !me?.email) return;
    if (who.trim().length < 2) return setErr('Type the name for the tickets.');
    setBusy(true);
    setErr(null);
    const body = {
      event: e.id,
      session: n,
      ...(data?.seats ? { seats } : { areas: Object.fromEntries(Object.entries(areas).filter(([, v]) => v > 0)) }),
      name: who.trim(),
      email: me.email,
      expectedTotal: total,
    };
    const text = JSON.stringify(body);
    if (key.current?.body !== text) key.current = { body: text, key: uuid() };
    try {
      const r = await api<{ order: TicketOrder; continueUrl: string }>('/api/v1/events/orders', { method: 'POST', body, idempotencyKey: key.current.key });
      key.current = null;
      await openPayment(r.continueUrl);
      router.replace(`/ticket/${r.order.id}`);
    } catch (x) {
      // A seat taken by someone else in the meantime: reload the plan, drop the lost seats and say which.
      const fresh = await api<EventSession>(path).catch(() => null);
      const lost = fresh?.seats?.filter((f) => seats.includes(f.id) && !f.free) ?? [];
      if (lost.length) {
        setSeats(seats.filter((id) => !lost.some((l) => l.id === id)));
        setSaid(null);
        setErr(`Someone just took ${lost.map((l) => `${l.part}, row ${l.row}, seat ${l.seat}`).join('; ')}. Choose again; nothing was charged.`);
      } else setErr((x as Error).message);
      reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<TopBar title={e?.kind.name ?? 'Event'} />}
      gap={14}
      footer={e ? <MainButton label={count ? `Pay ${azn(total)}` : e.seating === 'numbered' ? 'Choose your seats' : 'Choose tickets'} disabled={!count || !data?.session.bookable} busy={busy} onPress={() => signedIn(buy)} a11yHint="Keeps the tickets for 10 minutes and opens the secure payment page." /> : null}
    >
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {e && data ? (
        <>
          {pic ? <Image source={{ uri: siteUrl(pic) }} style={{ height: 200, borderRadius: 20, backgroundColor: C.sunk }} contentFit="cover" accessibilityLabel={e.name} /> : null}
          <T size={24} w={700} a11y="header">{e.name}</T>
          <T size={15} color={C.muted}>{e.about}</T>
          <Card style={{ paddingHorizontal: 16 }}>
            {([
              ['Where', `${e.venue.name}, ${e.venue.where}`],
              ['Runs', e.runs],
              ['Language', e.language],
              ['Age', e.age],
              ['Doors open', e.doorsOpen],
            ] as [string, string][]).map(([k, v], i) => (
              <View key={k}>
                {i ? <Hair /> : null}
                <View style={[s.row, { paddingVertical: 10, gap: 12, alignItems: 'flex-start' }]}>
                  <T size={15} color={C.muted} style={{ width: 96 }}>{k}</T>
                  <T size={15} style={{ flex: 1 }}>{v}</T>
                </View>
              </View>
            ))}
          </Card>
          {e.more ? <T size={13} color={C.muted}>{e.more}</T> : null}

          <T size={17} w={600} a11y="header">Date</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
            {e.sessions.filter((x) => x.bookable || x.n === n).map((x) => (
              <Chip key={x.n} label={`${dayLabel(x.day)}, ${x.time}`} on={x.n === n} onPress={() => pickDate(x.n)} />
            ))}
          </ScrollView>
          {!data.session.bookable ? <Note tone="bad">This date has started or passed. Choose another date.</Note> : null}

          {data.seats ? (
            <>
              <T size={17} w={600} a11y="header">Your seats</T>
              <Card style={{ padding: 16, gap: 12 }}>
                <T size={15} w={600}>Let us choose</T>
                <T size={13} color={C.muted}>The best free seats side by side, nearest the stage.</T>
                <Stepper label="Seats" value={qn} min={1} max={max} onChange={setQn} />
                <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
                  {bands.map((b) => (
                    <Chip key={b.band} label={`${b.price} AZN${fits(b.band!) ? '' : ` · no ${qn} together`}`} on={chosenBand === b.band} onPress={() => setBand(b.band!)} />
                  ))}
                </View>
                <SoftButton label="Find seats" icon="spark" onPress={letUsChoose} />
              </Card>
              <T size={13} color={C.muted}>{`Or tap seats on the plan. ${data.freeCount} free.`}</T>
              <HallPlan seats={data.seats} prices={e.prices} chosen={seats} onToggle={toggle} />
              {said ? <Note tone="ok">{said}</Note> : null}
              {chosen.length ? (
                <Card style={{ paddingHorizontal: 16 }}>
                  {chosen.map((x, i) => (
                    <View key={x.id}>
                      {i ? <Hair /> : null}
                      <View style={[s.row, { minHeight: 48, gap: 12 }]}>
                        <T size={15} style={{ flex: 1 }}>{`${x.part}, row ${x.row}, seat ${x.seat}`}</T>
                        <T size={15} w={600}>{azn(x.price)}</T>
                        <Chip label="Remove" onPress={() => toggle(x)} />
                      </View>
                    </View>
                  ))}
                </Card>
              ) : null}
            </>
          ) : (
            <>
              <T size={17} w={600} a11y="header">Tickets</T>
              <Card style={{ paddingHorizontal: 16 }}>
                {(data.areas ?? []).map((z, i) => (
                  <View key={z.id}>
                    {i ? <Hair /> : null}
                    <Stepper label={`${z.name}, ${azn(z.price)}`} note={z.left ? `${z.what} · ${z.left} left` : 'Sold out'} value={areas[z.id] ?? 0} min={0} max={Math.min(z.left, max - count + (areas[z.id] ?? 0))} onChange={(v) => setAreas({ ...areas, [z.id]: v })} />
                  </View>
                ))}
              </Card>
            </>
          )}

          {count ? (
            <>
              <Field label="Name on the tickets" icon="user" value={who} onChangeText={setName} placeholder="Your full name" autoComplete="name" />
              <Note>{`Your tickets are kept for 10 minutes while you pay. ${e.cancelRule} If the event is called off, you get all of your money back.`}</Note>
              {data.session.cancelUntil ? <T size={13} color={C.muted}>{Date.parse(data.session.cancelUntil) > now ? `For this date: until ${bakuWhen(data.session.cancelUntil)}.` : 'For this date the time to cancel has passed.'}</T> : null}
              <T size={13} color={C.muted}>The price is the full price. You pay on the payment provider’s secure page; the card never goes through the app.</T>
            </>
          ) : null}
          {err ? <Note tone="bad">{err}</Note> : null}
          <T size={13} color={C.muted}>{e.seller.entry}</T>
        </>
      ) : null}
    </Screen>
  );
}
