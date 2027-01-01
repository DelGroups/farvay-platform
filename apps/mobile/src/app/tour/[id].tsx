import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Chip, Field, Hair, Icon, Loading, MainButton, Note, Screen, SoftButton, Stepper, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { azn, bakuIso, bakuWhen, dayLabel } from '@/lib/format';
import { photoFor } from '@/lib/images';
import { openPayment } from '@/lib/pay';
import { openSite } from '@/lib/site';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';
import { useSignedIn } from '@/lib/useSignedIn';

type TourFull = {
  id: string; name: string; days: number; km: number; start: string; back: string; months: number[] | null; freeCancel: string; currency: string;
  group: { pricePerAdult: number; pricePerChild: number; weekdays: number[]; maxPeople: number; goesWith: number; meet: string } | null;
  links: { page: string };
};
type OnDay = { tour: TourFull; day: string; open: boolean; why: string | null; group: { goes: boolean; seatsLeft: number; goesWith: number } | null; freeCancelUntil: string };
const BAGS = [['cabin', 'Cabin bags'], ['medium', 'Medium suitcases'], ['large', 'Large suitcases'], ['xl', 'Extra large']] as const;
type BagKey = (typeof BAGS)[number][0];

/**
 * One tour (design "Tour"): the small group at its fixed price per seat, booked and paid at once. A private car for
 * your own group goes to tour companies for offers, which for now opens the site's request form.
 * Bags are asked by number and size (Del's rule); the group goes with at least the API's number of people.
 */
export default function TourScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const base = useApi<{ tour: TourFull }>(`/api/v1/tours/${id}`);
  const t = base.data?.tour;
  const now = useNow(3_600_000);
  const days = useMemo(() => {
    if (!t?.group) return [];
    const out: string[] = [];
    for (let i = 1; out.length < 10 && i < 120; i++) {
      const d = bakuIso(new Date(now + i * 86400_000)).slice(0, 10);
      const dt = new Date(`${d}T12:00:00Z`);
      if (t.group.weekdays.includes(dt.getUTCDay()) && (!t.months || t.months.includes(dt.getUTCMonth() + 1))) out.push(d);
    }
    return out;
  }, [t, now]);
  const [chosen, setDay] = useState<string | null>(null);
  const day = chosen ?? days[0] ?? null;
  const on = useApi<OnDay>(day ? `/api/v1/tours/${id}?day=${day}` : null);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  const [bags, setBags] = useState<Record<BagKey, number>>({ cabin: 0, medium: 0, large: 0, xl: 0 });
  const [none, setNone] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const g = t?.group;
  const total = g ? adults * g.pricePerAdult + children * g.pricePerChild : 0;
  const bagCount = Object.values(bags).reduce((a, b) => a + b, 0);
  const seats = on.data?.group?.seatsLeft ?? 0;
  const guest = name.trim() || me?.name || '';
  const ready = Boolean(g && on.data?.open && on.data.group?.goes && adults + children <= seats && (bagCount > 0 || none) && guest.length >= 2);

  async function book() {
    if (!t || !day || !me) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ continueUrl?: string }>('/api/v1/tours/bookings', {
        method: 'POST',
        body: { tour: t.id, mode: 'group', day, adults, children, bags: { ...bags, none: bagCount === 0 && none }, name: guest, email: me.email, expectedTotal: total },
      });
      if (r.continueUrl) await openPayment(r.continueUrl);
      router.replace('/trips');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Tour" />} pad={0} gap={0} footer={g ? <MainButton label={`Book for ${azn(total)}`} disabled={!ready} busy={busy} onPress={() => signedIn(book)} a11yHint="Opens the secure payment page." /> : null}>
      {base.loading && !t ? <Loading /> : null}
      {base.error && !t ? <View style={{ padding: 20 }}><Note tone="bad">{base.error.message}</Note></View> : null}
      {t ? (
        <>
          <Image source={photoFor(t.id)} style={{ height: 220 }} contentFit="cover" accessibilityLabel={t.name} />
          <View style={{ padding: 20, gap: 16 }}>
            <View style={{ gap: 4 }}>
              <T size={28} w={700} a11y="header" style={{ letterSpacing: -0.8 }}>{t.name}</T>
              <T size={15} color={C.muted}>{`${t.days === 1 ? 'One day' : `${t.days} days`} · ${t.km} km${g ? ` · up to ${g.maxPeople} people` : ''}`}</T>
            </View>
            <Card style={{ padding: 16, gap: 0 }}>
              {(
                [
                  [t.start, g ? g.meet : 'Pickup at your hotel', 'Comfortable car, English-speaking guide'],
                  [t.back, t.days === 1 ? 'Back in Baku' : `Back in Baku on day ${t.days}`, g ? 'At the same meeting point' : 'Drop-off at your hotel'],
                ] as const
              ).map(([time, head, note], i) => (
                <View key={head} style={[s.row, { gap: 14, alignItems: 'flex-start' }]}>
                  <T size={15} w={600} style={{ width: 48 }}>{time}</T>
                  <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.gold, marginTop: 6 }} />
                    {i === 0 ? <View style={{ width: 2, flex: 1, backgroundColor: C.gold, minHeight: 28 }} /> : null}
                  </View>
                  <View style={{ flex: 1, paddingBottom: i === 0 ? 16 : 0 }}>
                    <T size={15} w={600}>{head}</T>
                    <T size={13} color={C.muted}>{note}</T>
                  </View>
                </View>
              ))}
            </Card>

            {g ? (
              <>
                <T size={17} w={600} a11y="header">Small group</T>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
                  {days.map((d) => (
                    <Chip key={d} label={dayLabel(d)} on={d === day} onPress={() => setDay(d)} />
                  ))}
                </ScrollView>
                {on.data && !on.data.open ? <Note tone="bad">{on.data.why ?? 'Not open that day.'}</Note> : null}
                {on.data?.group?.goes ? <T size={13} color={C.muted}>{`${on.data.group.seatsLeft} seats left. The group goes with at least ${on.data.group.goesWith} people; if fewer book, you hear the day before and choose a refund or another day.`}</T> : null}
                <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
                  <Stepper label={`Adults · ${azn(g.pricePerAdult)} each`} value={adults} onChange={setAdults} min={1} max={Math.max(1, seats - children)} />
                  <Hair />
                  <Stepper label={`Children up to 11 · ${azn(g.pricePerChild)} each`} value={children} onChange={setChildren} max={Math.max(0, seats - adults)} />
                </Card>
                <T size={17} w={600} a11y="header">Bags</T>
                <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
                  {BAGS.map(([k, w], i) => (
                    <View key={k}>
                      {i ? <Hair /> : null}
                      <Stepper label={w} value={bags[k]} onChange={(n) => { setBags({ ...bags, [k]: n }); if (n) setNone(false); }} max={12} />
                    </View>
                  ))}
                </Card>
                {bagCount === 0 ? <Chip label="No suitcases, only small things" icon={none ? 'check' : undefined} on={none} onPress={() => setNone(!none)} /> : null}
                {me && !me.name ? <Field label="Name for the booking" icon="user" value={name} onChangeText={setName} placeholder="Full name" autoComplete="name" /> : null}
                {on.data ? <T size={13} color={C.muted}>{`Free to cancel until ${bakuWhen(on.data.freeCancelUntil)}. After that nothing comes back. Entry tickets and water are included where the tour says so.`}</T> : null}
              </>
            ) : (
              <Note>This tour goes only with a private car for your group.</Note>
            )}
            <View style={{ backgroundColor: C.sunk, borderRadius: R.card, padding: 16, gap: 10 }}>
              <View style={[s.row, { gap: 10 }]}>
                <Icon name="car" size={22} />
                <T size={15} w={600} style={{ flex: 1 }}>Private car for your own group</T>
              </View>
              <T size={13} color={C.muted}>Tour companies send their price within 6 hours, and you choose.</T>
              <SoftButton label="Ask for a private tour" onPress={() => openSite(t.links.page)} />
            </View>
            {err ? <Note tone="bad">{err}</Note> : null}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
