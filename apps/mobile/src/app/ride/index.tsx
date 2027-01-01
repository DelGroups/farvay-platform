import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useAskLocation } from '@/components/Ask';
import { Card, Chip, Field, Hair, Icon, MainButton, Note, Screen, Segmented, Stepper, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { bagsOf, bakuDay, bakuIso, bakuTime, luggagePointsOf, nextPickup, type Luggage } from '@/lib/format';
import { C, R } from '@/lib/theme';
import type { CarClass, Prices, TransferRequest } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

type Mode = 'now' | 'later' | 'hourly';
const HOURS = [2, 4, 8, 10];
/** Sizes as the site states them (apps/web/lib/transfers.ts). Bags are asked by number AND size (Del, 2026-12-28). */
const BAGS: { k: keyof Luggage; name: string; size: string }[] = [
  { k: 'cabin', name: 'Cabin bags', size: 'up to 55 × 40 × 23 cm' },
  { k: 'medium', name: 'Medium suitcases', size: 'up to 68 × 45 × 28 cm' },
  { k: 'large', name: 'Large suitcases', size: 'up to 78 × 52 × 31 cm' },
  { k: 'xl', name: 'Extra large', size: 'up to 85 × 58 × 34 cm' },
];
const PLACES = ['Heydar Aliyev Airport (GYD)', 'Old City', 'Fountains Square', 'Baku railway station', 'Flame Towers', 'Sea Breeze Resort'];

/** A draft day + time from Chista, if valid and at least an hour away. */
function draftTime(date?: string, time?: string): Date | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const t = new Date(`${date}T${time && /^\d{2}:\d{2}$/.test(time) ? time : '10:00'}:00+04:00`);
  return Number.isNaN(t.getTime()) || t < nextPickup() ? null : t;
}

export default function BookRide() {
  // Chista may open this screen with a draft; the traveller checks it and taps themselves.
  const draft = useLocalSearchParams<{ from?: string; to?: string; date?: string; time?: string; people?: string }>();
  const prices = useApi<Prices>('/api/v1/transfers/prices');
  const signedIn = useSignedIn();
  const [mode, setMode] = useState<Mode>('later');
  const [from, setFrom] = useState(draft.from ?? '');
  const [to, setTo] = useState(draft.to ?? '');
  const [hours, setHours] = useState(4);
  const [when, setWhen] = useState(() => draftTime(draft.date, draft.time) ?? nextPickup());
  const [people, setPeople] = useState(() => Math.min(7, Math.max(1, Number(draft.people) || 1)));
  const [bags, setBags] = useState<Luggage>({ cabin: 0, medium: 0, large: 0, xl: 0 });
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const pts = luggagePointsOf(bags, prices.data?.luggagePoints ?? {});
  /** A class over its published people or luggage limit is blocked with a reason. The app never picks or switches the car. */
  const why = (c: CarClass): string | null => (people > c.people ? `Up to ${c.people} people` : pts > c.luggagePoints ? 'Luggage does not fit this class' : null);
  const chosen = prices.data?.prices.find((c) => `${c.car}-${c.level}` === pick) ?? null;
  const blocked = chosen ? why(chosen) : 'Choose a car';

  const { ask: askLocation, sheet: locationSheet } = useAskLocation();
  async function useMyLocation() {
    setLocBusy(true);
    setErr(null);
    try {
      if (!(await askLocation())) {
        setErr('Location is off for Ride2Room. Type the pickup place instead.');
        return;
      }
      const at = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [a] = await Location.reverseGeocodeAsync(at.coords).catch(() => []);
      const name = a ? [a.street && (a.streetNumber ? `${a.street} ${a.streetNumber}` : a.street), a.district ?? a.city].filter(Boolean).join(', ') : '';
      setFrom(name || `${at.coords.latitude.toFixed(5)}, ${at.coords.longitude.toFixed(5)}`);
    } catch {
      setErr('Could not find where you are. Type the pickup place instead.');
    } finally {
      setLocBusy(false);
    }
  }

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => i), []);
  function setDay(i: number) {
    const base = nextPickup();
    const d = new Date(base.getTime() + i * 86400_000);
    d.setUTCHours(when.getUTCHours(), when.getUTCMinutes());
    setWhen(d < base ? base : d);
  }
  function shift(min: number) {
    const d = new Date(when.getTime() + min * 60_000);
    if (d >= nextPickup(new Date(), 30)) setWhen(d);
  }

  const ready = from.trim().length >= 2 && (mode === 'hourly' || to.trim().length >= 2) && !blocked;

  async function send() {
    if (!chosen) return;
    setErr(null);
    setBusy(true);
    try {
      const body = {
        kind: mode === 'hourly' ? 'hourly' : 'transfer',
        from: from.trim(),
        ...(mode === 'hourly' ? { hours } : { to: to.trim() }),
        ...(mode === 'now' ? { mode: 'now' } : { mode: 'offers', pickupAt: bakuIso(when) }),
        car: chosen.car,
        level: chosen.level,
        people,
        luggage: { ...bags, special: [] },
      };
      const r = await api<{ request: TransferRequest }>('/api/v1/transfers/requests', { method: 'POST', body });
      router.replace(`/ride/${r.request.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<TopBar title="Book a ride" />}
      gap={14}
      footer={<MainButton label={mode === 'now' ? 'Find a driver now' : 'Get offers'} onPress={() => signedIn(send)} busy={busy} disabled={!ready} a11yHint="Sends your request to drivers. Nothing is booked or paid yet." />}
    >
      <Segmented<Mode> label="When" value={mode} onChange={setMode} items={[['now', 'Ride now'], ['later', 'Later'], ['hourly', 'By the hour']]} />

      <Field label={mode === 'hourly' ? 'Pickup' : 'From'} icon="loc" value={from} onChangeText={setFrom} placeholder="Street, hotel or place" autoCorrect={false} />
      <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
        <Chip label={locBusy ? 'Finding you…' : 'Use my location'} icon="loc" onPress={useMyLocation} />
        {PLACES.slice(0, 2).map((p) => (
          <Chip key={p} label={p.replace(' (GYD)', '')} onPress={() => setFrom(p)} />
        ))}
      </View>

      {mode === 'hourly' ? (
        <Card style={{ padding: 16, gap: 10 }}>
          <T size={13} color={C.muted}>Keep the car for</T>
          <View style={[s.row, { gap: 8 }]}>
            {HOURS.map((h) => (
              <Chip key={h} label={`${h} hours`} on={hours === h} onPress={() => setHours(h)} />
            ))}
          </View>
          <T size={13} color={C.muted}>{`${hours * 20} km included, in and around Baku.`}</T>
        </Card>
      ) : (
        <>
          <Field label="To" icon="pin" gold value={to} onChangeText={setTo} placeholder="Where to?" autoCorrect={false} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {PLACES.map((p) => (
              <Chip key={p} label={p.replace(' (GYD)', '')} on={to === p} onPress={() => setTo(p)} />
            ))}
          </ScrollView>
        </>
      )}

      {mode !== 'now' ? (
        <Card style={{ padding: 16, gap: 12 }}>
          <View style={[s.row, { gap: 12 }]}>
            <Icon name="clock" size={22} />
            <View style={{ flex: 1 }}>
              <T size={13} color={C.muted}>Pickup time, Baku</T>
              <T size={17} w={600}>{`${bakuDay(when)}, ${bakuTime(when)}`}</T>
            </View>
            <Pressable onPress={() => shift(-15)} accessibilityRole="button" accessibilityLabel="15 minutes earlier" style={[s.soft, { width: 44, height: 44, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' }]}>
              <Icon name="minus" size={20} />
            </Pressable>
            <Pressable onPress={() => shift(15)} accessibilityRole="button" accessibilityLabel="15 minutes later" style={[s.soft, { width: 44, height: 44, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' }]}>
              <Icon name="plus" size={20} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {days.map((i) => {
              const d = new Date(nextPickup().getTime() + i * 86400_000);
              const on = bakuDay(d) === bakuDay(when);
              return <Chip key={i} label={i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : bakuDay(d)} on={on} onPress={() => setDay(i)} />;
            })}
          </ScrollView>
        </Card>
      ) : (
        <Note tone="ok">A nearby company takes the ride at a fixed price and comes in a few minutes. You pay before the driver sets off.</Note>
      )}

      <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
        <Stepper label="Passengers" note="Children count too" value={people} onChange={setPeople} min={1} max={7} />
        {BAGS.map((b) => (
          <View key={b.k}>
            <Hair />
            <Stepper label={b.name} note={b.size} value={bags[b.k]} onChange={(n) => setBags({ ...bags, [b.k]: n })} max={20} />
          </View>
        ))}
      </Card>
      <T size={13} color={C.muted}>{`${bagsOf(bags)} bags in all. The driver sees every bag and its size before giving a price.`}</T>

      <T size={20} w={600} a11y="header" style={{ marginTop: 6 }}>Car</T>
      {prices.data ? (
        <Card style={{ paddingHorizontal: 16 }}>
          {prices.data.prices.map((c, i) => {
            const k = `${c.car}-${c.level}`;
            const no = why(c);
            const on = pick === k;
            return (
              <View key={k}>
                {i ? <Hair /> : null}
                <Pressable
                  onPress={() => setPick(k)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on, disabled: Boolean(no) }}
                  accessibilityLabel={`${c.name}, up to ${c.people} people${no ? `. ${no}` : ''}`}
                  style={[s.row, { minHeight: 60, gap: 12, opacity: no ? 0.5 : 1 }]}
                >
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? C.ink : C.line, alignItems: 'center', justifyContent: 'center' }}>
                    {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.ink }} /> : null}
                  </View>
                  <View style={{ flex: 1, paddingVertical: 8 }}>
                    <T size={17} w={500}>{c.name}</T>
                    <T size={13} color={no ? C.bad : C.muted}>{no ?? `Up to ${c.people} people · ${c.carYear}`}</T>
                  </View>
                </Pressable>
              </View>
            );
          })}
        </Card>
      ) : (
        <T size={13} color={C.muted}>{prices.error?.message ?? 'Loading cars…'}</T>
      )}
      {err ? <Note tone="bad">{err}</Note> : null}
      {locationSheet}
    </Screen>
  );
}
