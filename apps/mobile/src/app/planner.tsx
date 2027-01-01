import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Card, Chip, Hair, Icon, MainButton, Note, Screen, Stepper, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { bakuIso, dayLabel } from '@/lib/format';
import { addDays } from '@/lib/hotels';
import { driveWords, placeName, planEnd, PLANNER_PLACES, RIDE_TIMES, roadOf, stopsFromRoute, suggestRooms, tripBody, type PlanForm, type Places, type Stop } from '@/lib/planner';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

type TripSummary = { id: string; ref: string; firstDay: string; rides: unknown[]; stays: unknown[] };
const BAGS = [['cabin', 'Cabin bags'], ['medium', 'Medium suitcases'], ['large', 'Large suitcases'], ['xl', 'Extra large']] as const;

/**
 * The trip planner (approved app design "Planner"): towns in order with nights in each, the ride from the airport, the
 * drives between towns and back, and a hotel per town. "Get offers for all" asks drivers and hotels in one go; the
 * plan then opens with each part's offers, to open, compare and choose like any other offer.
 */
export default function Planner() {
  const { route } = useLocalSearchParams<{ route?: string }>();
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const where = useApi<Places>('/api/v1/trips/places');
  const towns = where.data?.places.filter((p) => p.kind === 'town') ?? PLANNER_PLACES;
  const nameOf = (id: string) => where.data?.places.find((p) => p.id === id)?.name ?? placeName(id);
  const levels = where.data?.hotelLevels ?? [{ id: 'low' as const, name: 'Simple' }, { id: 'mid' as const, name: 'Comfortable' }, { id: 'top' as const, name: 'The best in town' }];
  const mine = useApi<{ trips: TripSummary[] }>(me && !me.guest ? '/api/v1/trips' : null);
  const today = bakuIso(new Date()).slice(0, 10);
  const [f, setF] = useState<PlanForm>({
    start: addDays(today, 14),
    adults: 2,
    children: 0,
    childAges: [],
    rooms: 1,
    stops: (() => {
      const from = typeof route === 'string' ? stopsFromRoute(route) : [];
      return from.length ? from : [{ town: 'baku', nights: 2, hotel: true, level: 'mid' as const }];
    })(),
    arrive: true,
    arriveAt: '13:00',
    leave: true,
    leaveAt: '10:00',
    car: 'sedan',
    level: 'comfort',
    luggage: { cabin: 0, medium: 0, large: 0, xl: 0 },
  });
  const [bagsSaid, setBagsSaid] = useState(false);
  const [roomsTouched, setRoomsTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);
  const set = (p: Partial<PlanForm>) => setF({ ...f, ...p });
  const setStop = (i: number, p: Partial<Stop>) => set({ stops: f.stops.map((x, n) => (n === i ? { ...x, ...p } : x)) });
  const body = tripBody(f);
  const bagCount = Object.values(f.luggage).reduce((a, b) => a + b, 0);
  const lastTown = f.stops[f.stops.length - 1]?.town;
  const days = Array.from({ length: 90 }, (_, i) => addDays(today, i + 1));

  async function send() {
    if (body.rides.length && !bagCount && !bagsSaid) return setErr('Say how many bags you have and how big they are, or that you have none.');
    if (!body.rides.length && !body.stays.length) return setErr('Nothing to ask for yet: add a ride or a hotel night.');
    setBusy(true);
    setErr(null);
    const text = JSON.stringify(body);
    if (key.current?.body !== text) key.current = { body: text, key: uuid() };
    try {
      const r = await api<{ trip: { id: string } }>('/api/v1/trips', { method: 'POST', body, idempotencyKey: key.current.key });
      key.current = null;
      router.push({ pathname: '/plan/[id]', params: { id: r.trip.id } });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Plan a trip" />} gap={16} footer={<MainButton label="Get offers for all" busy={busy} onPress={() => signedIn(send)} a11yHint="Drivers and hotels send prices for every part. Nothing is booked or paid." />}>
      {mine.data?.trips.length ? (
        <View style={{ gap: 8 }}>
          <T size={17} w={600} a11y="header">Your plans</T>
          {mine.data.trips.slice(0, 3).map((t) => (
            <Card key={t.id} onPress={() => router.push({ pathname: '/plan/[id]', params: { id: t.id } })} label={`Plan from ${dayLabel(t.firstDay)}. Open`} style={[s.row, { padding: 14, gap: 12 }]}>
              <Icon name="plan" size={22} />
              <View style={{ flex: 1 }}>
                <T size={15} w={600}>{`From ${dayLabel(t.firstDay)}`}</T>
                <T size={13} color={C.muted}>{`${t.rides.length} rides · ${t.stays.length} hotel stays · ${t.ref}`}</T>
              </View>
              <Icon name="chev" size={18} color={C.muted} />
            </Card>
          ))}
        </View>
      ) : null}

      <View style={{ gap: 4 }}>
        <T size={24} w={700} a11y="header">Towns, nights and drives in one plan</T>
        <T size={15} color={C.muted}>Pick the towns in order and the nights in each. Drivers and hotels then send prices for every part.</T>
      </View>

      <T size={17} w={600} a11y="header">First day</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {days.map((d) => (
          <Chip key={d} label={dayLabel(d)} on={d === f.start} onPress={() => set({ start: d })} />
        ))}
      </ScrollView>

      <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
        <Stepper label="Adults" value={f.adults} min={1} max={7 - f.children} onChange={(n) => set({ adults: n, ...(roomsTouched ? {} : { rooms: suggestRooms(n) }) })} />
        <Hair />
        <Stepper label="Children" value={f.children} min={0} max={Math.min(6, 7 - f.adults)} onChange={(n) => set({ children: n, childAges: Array.from({ length: n }, (_, k) => f.childAges[k] ?? 8) })} />
        {f.childAges.map((age, k) => (
          <View key={k}>
            <Hair />
            <Stepper label={`Child ${k + 1}, age`} note="Hotels price by age" value={age} min={0} max={17} onChange={(n) => set({ childAges: f.childAges.map((a, j) => (j === k ? n : a)) })} />
          </View>
        ))}
        {body.stays.length ? (
          <>
            <Hair />
            <Stepper label="Hotel rooms" note="Each room needs an adult" value={f.rooms} min={1} max={Math.min(4, f.adults)} onChange={(n) => { setRoomsTouched(true); set({ rooms: n }); }} />
          </>
        ) : null}
      </Card>

      <T size={17} w={600} a11y="header">Your route</T>
      <Chip label={f.arrive ? `Land at Baku airport, ride at ${f.arriveAt}` : 'I don’t need a ride from the airport'} icon={f.arrive ? 'check' : undefined} on={f.arrive} onPress={() => set({ arrive: !f.arrive })} />
      {f.arrive ? (
        <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
          {['09:00', '13:00', '18:00', '22:00'].map((t) => (
            <Chip key={t} label={t} on={f.arriveAt === t} onPress={() => set({ arriveAt: t })} />
          ))}
        </View>
      ) : null}
      {f.stops.map((st, i) => {
        const inDay = addDays(f.start, f.stops.slice(0, i).reduce((n, x) => n + x.nights, 0));
        const from = i === 0 ? (f.arrive ? 'gyd' : null) : f.stops[i - 1]!.town;
        const road = from && from !== st.town ? roadOf(where.data, from, st.town) : null;
        const drive = road ? `Car from ${nameOf(from!)}, ${driveWords(road.minutes)} · ${road.km} km` : null;
        return (
          <Card key={`${st.town}-${i}`} style={{ padding: 16, gap: 10 }}>
            <View style={[s.row, { gap: 10 }]}>
              <View style={{ width: 28, height: 28, borderRadius: R.pill, backgroundColor: C.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
                <T size={13} w={700} color={C.goldText}>{String(i + 1)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T size={17} w={600}>{nameOf(st.town)}</T>
                <T size={13} color={C.muted}>{`${dayLabel(inDay)} to ${dayLabel(addDays(inDay, st.nights))}`}</T>
                {drive ? <T size={13} color={C.muted}>{drive}</T> : null}
              </View>
              {f.stops.length > 1 ? (
                <Pressable onPress={() => set({ stops: f.stops.filter((_, n) => n !== i) })} accessibilityRole="button" accessibilityLabel={`Remove ${nameOf(st.town)}`} hitSlop={8}>
                  <T size={13} color={C.muted} style={{ textDecorationLine: 'underline' }}>Remove</T>
                </Pressable>
              ) : null}
            </View>
            {i > 0 ? (
              <View style={[s.row, { gap: 6, flexWrap: 'wrap', alignItems: 'center' }]}>
                <T size={13} color={C.muted}>Car leaves at</T>
                {RIDE_TIMES.map((t) => (
                  <Chip key={t} label={t} on={(st.rideAt ?? '10:00') === t} onPress={() => setStop(i, { rideAt: t })} />
                ))}
              </View>
            ) : null}
            <Stepper label="Nights" value={st.nights} min={1} max={14} onChange={(n) => setStop(i, { nights: n })} />
            <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
              <Chip label={st.hotel ? 'Hotel wanted' : 'No hotel needed'} icon={st.hotel ? 'check' : undefined} on={st.hotel} onPress={() => setStop(i, { hotel: !st.hotel })} />
              {st.hotel
                ? levels.map((l) => <Chip key={l.id} label={l.name} on={st.level === l.id} onPress={() => setStop(i, { level: l.id })} />)
                : null}
            </View>
            {st.hotel && st.town !== 'baku' ? <T size={13} color={C.muted}>Hotels here are not on Ride2Room yet: the stay is kept with your plan.</T> : null}
          </Card>
        );
      })}
      <T size={15} w={600}>Add a town</T>
      <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
        {towns.filter((p) => p.id !== lastTown).map((p) => (
          <Chip key={p.id} label={p.name} icon="plus" onPress={() => set({ stops: [...f.stops, { town: p.id, nights: 1, hotel: true, level: 'mid' }] })} />
        ))}
      </View>
      <Chip label={f.leave ? `Back to the airport on ${dayLabel(planEnd(f))}` : 'I don’t need a ride back to the airport'} icon={f.leave ? 'check' : undefined} on={f.leave} onPress={() => set({ leave: !f.leave })} />
      {f.leave ? (
        <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
          {RIDE_TIMES.map((t) => (
            <Chip key={t} label={t} on={f.leaveAt === t} onPress={() => set({ leaveAt: t })} />
          ))}
        </View>
      ) : null}

      {body.rides.length ? (
        <>
          <T size={17} w={600} a11y="header">{`Car for the ${body.rides.length} ${body.rides.length === 1 ? 'ride' : 'rides'}`}</T>
          <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
            {(['sedan', 'suv', 'van'] as const).map((c) => (
              <Chip key={c} label={c === 'suv' ? 'SUV' : c[0]!.toUpperCase() + c.slice(1)} on={f.car === c} onPress={() => set({ car: c })} />
            ))}
          </View>
          <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
            {(['economy', 'comfort', 'premium'] as const).map((l) => (
              <Chip key={l} label={l[0]!.toUpperCase() + l.slice(1)} on={f.level === l} onPress={() => set({ level: l })} />
            ))}
          </View>
          <T size={17} w={600} a11y="header">Bags</T>
          <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            {BAGS.map(([k, w], i) => (
              <View key={k}>
                {i ? <Hair /> : null}
                <Stepper label={w} value={f.luggage[k]} max={20} onChange={(n) => { set({ luggage: { ...f.luggage, [k]: n } }); if (n) setBagsSaid(false); }} />
              </View>
            ))}
          </Card>
          {bagCount === 0 ? <Chip label="No suitcases, only small things" icon={bagsSaid ? 'check' : undefined} on={bagsSaid} onPress={() => setBagsSaid(!bagsSaid)} /> : null}
          <T size={13} color={C.muted}>Drivers see every bag and its size before they send a price. The car class limits still apply.</T>
        </>
      ) : null}

      <View style={{ backgroundColor: C.sunk, borderRadius: R.card, padding: 14, gap: 2 }}>
        <T size={15} w={600}>{`${dayLabel(f.start)} to ${dayLabel(planEnd(f))}`}</T>
        <T size={13} color={C.muted}>{`${body.rides.length} ${body.rides.length === 1 ? 'ride' : 'rides'} · ${body.stays.length} hotel ${body.stays.length === 1 ? 'stay' : 'stays'} · ${f.adults + f.children} people`}</T>
      </View>
      {err ? <Note tone="bad">{err}</Note> : null}
      <Card onPress={() => router.push('/day')} style={{ padding: 16, gap: 4 }} label="Your days in Baku">
        <T size={17} w={600}>Your days in Baku</T>
        <T size={13} color={C.muted}>What you booked, hour by hour, with the walk between places.</T>
      </Card>
    </Screen>
  );
}
