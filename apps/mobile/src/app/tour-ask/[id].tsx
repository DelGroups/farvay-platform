import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Chip, Field, Hair, Loading, MainButton, Note, Screen, Stepper, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { azn, bakuIso, dayLabel } from '@/lib/format';
import { C } from '@/lib/theme';
import type { TourBooking } from '@/lib/tours';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';
import { useSignedIn } from '@/lib/useSignedIn';

type Car = { about: number; people: number };
type TourFull = { id: string; name: string; start: string; months: number[] | null; private: { suv: Car; van: Car } };
type OnDay = { open: boolean; why: string | null; freeCancelUntil: string };
const BAGS = [['cabin', 'Cabin bags', 12], ['medium', 'Medium suitcases', 12], ['large', 'Large suitcases', 12], ['xl', 'Extra large', 12], ['stroller', 'Strollers', 4], ['sport', 'Sports gear', 4]] as const;
type BagKey = (typeof BAGS)[number][0];
const SHIFTS = [-60, -30, 0, 30, 60] as const;

/** "09:00" shifted by minutes. */
function shifted(start: string, m: number) {
  const [h, mi] = start.split(':').map(Number);
  const t = (h! * 60 + mi! + m + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/**
 * A private tour for the traveller's own group: day, people, car, start time, language, bags (number and size, Del's
 * rule) and where the car comes. It goes to tour companies, whose offers open on the next screen to compare.
 */
export default function TourAsk() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const base = useApi<{ tour: TourFull }>(`/api/v1/tours/${encodeURIComponent(String(id))}`);
  const list = useApi<{ languages: string[] }>('/api/v1/tours');
  const t = base.data?.tour;
  const now = useNow(3_600_000);
  const days = useMemo(() => {
    const out: string[] = [];
    for (let i = 1; out.length < 45 && i < 240; i++) {
      const d = bakuIso(new Date(now + i * 86400_000)).slice(0, 10);
      if (!t?.months || t.months.includes(Number(d.slice(5, 7)))) out.push(d);
    }
    return out;
  }, [t, now]);
  const [chosen, setDay] = useState<string | null>(null);
  const day = chosen ?? days[1] ?? days[0] ?? null;
  const on = useApi<OnDay>(day ? `/api/v1/tours/${encodeURIComponent(String(id))}?day=${day}` : null);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [pickCar, setCar] = useState<'suv' | 'van'>('suv');
  const [shift, setShift] = useState<(typeof SHIFTS)[number]>(0);
  const [lang, setLang] = useState('English');
  const [bags, setBags] = useState<Record<BagKey, number>>({ cabin: 0, medium: 0, large: 0, xl: 0, stroller: 0, sport: 0 });
  const [none, setNone] = useState(false);
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);

  const people = adults + children;
  const max = t?.private.van.people ?? 6;
  const car = t && people > t.private.suv.people ? 'van' : pickCar;
  const bagCount = Object.values(bags).reduce((a, b) => a + b, 0);
  const guest = name.trim() || me?.name || '';

  function missing(): string | null {
    if (!on.data?.open) return on.data?.why ?? 'Choose a day the tour goes.';
    if (!bagCount && !none) return 'Say how many bags you have and how big, or that you have none.';
    if (place.trim().length < 3) return 'Type the hotel or street where the car should come.';
    if (guest.length < 2) return 'Write the name for the booking.';
    return null;
  }

  async function send() {
    if (!t || !day || !me) return;
    const why = missing();
    if (why) return setErr(why);
    setBusy(true);
    setErr(null);
    const body = { tour: t.id, mode: 'private', day, adults, children, car, shift, lang, bags: { ...bags, none: bagCount === 0 && none }, place: place.trim(), note: note.trim() || undefined, name: guest, email: me.email };
    const text = JSON.stringify(body);
    if (key.current?.body !== text) key.current = { body: text, key: uuid() };
    try {
      const r = await api<{ booking: TourBooking }>('/api/v1/tours/bookings', { method: 'POST', body, idempotencyKey: key.current.key });
      key.current = null;
      router.replace({ pathname: '/tour-offers/[id]', params: { id: r.booking.id } });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Private tour" />} footer={t ? <MainButton label="Send to tour companies" busy={busy} onPress={() => signedIn(send)} a11yHint="Companies send their price. Nothing is booked or paid until you choose one." /> : null}>
      {base.loading && !t ? <Loading /> : null}
      {base.error && !t ? <Note tone="bad">{base.error.message}</Note> : null}
      {t ? (
        <>
          <View style={{ gap: 4 }}>
            <T size={24} w={700} a11y="header">{t.name}</T>
            <T size={15} color={C.muted}>A car and guide for your own group. Tour companies send their price, you compare them and choose.</T>
          </View>

          <T size={17} w={600} a11y="header">Day</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
            {days.map((d) => (
              <Chip key={d} label={dayLabel(d)} on={d === day} onPress={() => setDay(d)} />
            ))}
          </ScrollView>
          {on.data && !on.data.open ? <Note tone="bad">{on.data.why ?? 'Not open that day.'}</Note> : null}

          <T size={17} w={600} a11y="header">People</T>
          <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            <Stepper label="Adults" value={adults} onChange={setAdults} min={1} max={Math.max(1, max - children)} />
            <Hair />
            <Stepper label="Children" note="Up to 11 years" value={children} onChange={setChildren} max={Math.max(0, max - adults)} />
          </Card>

          <T size={17} w={600} a11y="header">Car</T>
          <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
            <Chip label={`SUV, up to ${t.private.suv.people} · about ${azn(t.private.suv.about)}`} on={car === 'suv'} onPress={() => (people > t.private.suv.people ? setErr(`An SUV takes up to ${t.private.suv.people} people with the guide.`) : setCar('suv'))} />
            <Chip label={`Van, up to ${t.private.van.people} · about ${azn(t.private.van.about)}`} on={car === 'van'} onPress={() => setCar('van')} />
          </View>
          <T size={13} color={C.muted}>The guide takes a seat. Companies set the real price.</T>

          <T size={17} w={600} a11y="header">Start</T>
          <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
            {SHIFTS.map((m) => (
              <Chip key={m} label={shifted(t.start, m)} on={shift === m} onPress={() => setShift(m)} />
            ))}
          </View>

          <T size={17} w={600} a11y="header">Guide speaks</T>
          <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
            {(list.data?.languages ?? ['English']).map((l) => (
              <Chip key={l} label={l} on={lang === l} onPress={() => setLang(l)} />
            ))}
          </View>

          <T size={17} w={600} a11y="header">Bags</T>
          <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            {BAGS.map(([k, w, m], i) => (
              <View key={k}>
                {i ? <Hair /> : null}
                <Stepper label={w} value={bags[k]} onChange={(n) => { setBags({ ...bags, [k]: n }); if (n) setNone(false); }} max={m} />
              </View>
            ))}
          </Card>
          {bagCount === 0 ? <Chip label="No suitcases, only small things" icon={none ? 'check' : undefined} on={none} onPress={() => setNone(!none)} /> : null}

          <Field label="Where the car comes" icon="pin" value={place} onChangeText={setPlace} placeholder="Hotel or street in Baku" />
          <Field label="Note for the companies (optional)" icon="msg" value={note} onChangeText={setNote} placeholder="A stop you want, a child seat…" maxLength={300} />
          {!me?.name ? <Field label="Name for the booking" icon="user" value={name} onChangeText={setName} placeholder="Full name" autoComplete="name" /> : null}
          <T size={13} color={C.muted}>Companies see the trip, people and bags, not your name or contact. Nothing is booked until you choose an offer and pay.</T>
          {err ? <Note tone="bad">{err}</Note> : null}
        </>
      ) : null}
    </Screen>
  );
}
