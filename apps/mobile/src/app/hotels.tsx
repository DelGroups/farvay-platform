import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { StayPicker } from '@/components/StayPicker';
import { Badge, Card, Chip, Loading, MainButton, Note, Screen, Segmented, Star, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { azn } from '@/lib/format';
import { cleanWants, FACILITIES, priceRequestPath, starsFrom, type PriceRequest, type Stay, type Wants } from '@/lib/hotels';
import { photoFor } from '@/lib/images';
import { lastHotelAsk, saveHotelAsk } from '@/lib/store';
import { C } from '@/lib/theme';
import type { Hotel } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

type Answer = { stay: Stay & { nights: number }; hotels: Hotel[]; areas: { id: string; name: string }[] };
type Min = 3 | 4 | 5 | null;

/**
 * Hotels, two ways (Del, 2027-01-01): choose a hotel and room from the list, like Booking; or say dates, guests and
 * optional wishes once and let the hotels that fit send a price. The request is sent from this tab, and its prices
 * open in a list that shows each offer, compares them and reads the hotel's reviews.
 */
export default function Hotels() {
  const [way, setWay] = useState<'choose' | 'offer'>('choose');
  const [picked, setPicked] = useState<Stay | null>(null);
  const first = useApi<Answer>('/api/v1/hotels');
  const stay = picked ?? first.data?.stay ?? null;
  const q = stay ? `?checkIn=${stay.checkIn}&checkOut=${stay.checkOut}&adults=${stay.adults}` : null;
  const { data, error, loading } = useApi<Answer>(picked && q ? `/api/v1/hotels${q}` : null);
  const list = (picked ? data : first.data) ?? null;
  const err = (picked ? error : first.error) ?? null;

  // Wishes: every one optional.
  const [min, setMin] = useState<Min>(null);
  const [size, setSize] = useState<number | null>(null);
  const [beds, setBeds] = useState<Wants['beds'] | null>(null);
  const [extra, setExtra] = useState<{ breakfast?: boolean; freeCancellation?: boolean; seaView?: boolean }>({});
  const [fac, setFac] = useState<string[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [sendErr, setSendErr] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);
  const signedIn = useSignedIn();

  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    lastHotelAsk().then(setLast);
  }, []);
  const lastReq = useApi<PriceRequest>(last && way === 'offer' ? priceRequestPath(last) : null);

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  async function send() {
    if (!stay) return;
    setBusy(true);
    setSendErr(null);
    const body = { stay: { checkIn: stay.checkIn, checkOut: stay.checkOut, adults: stay.adults }, wants: cleanWants({ stars: starsFrom(min), minRoomM2: size ?? undefined, beds: beds ?? undefined, ...extra, facilities: fac, areas }) };
    const text = JSON.stringify(body);
    // The same request tapped twice is one request; a changed request is a new one.
    if (key.current?.body !== text) key.current = { body: text, key: uuid() };
    try {
      const r = await api<PriceRequest>('/api/v1/hotels/price-requests', { method: 'POST', body, idempotencyKey: key.current.key });
      key.current = null;
      await saveHotelAsk(r.id);
      setLast(r.id);
      router.push({ pathname: '/hotel-offers/[id]', params: { id: r.id } });
    } catch (e) {
      setSendErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const footer = way === 'offer' && stay ? <MainButton label="Send to hotels" busy={busy} onPress={() => signedIn(send)} a11yHint="Hotels that fit see your dates and wishes, not your name. Nothing is booked or paid." /> : null;
  const prices = lastReq.data ? lastReq.data.answers.filter((a) => a.status === 'open').length : 0;

  return (
    <Screen header={<TopBar title="Hotels in Baku" />} gap={14} footer={footer}>
      <Segmented label="How to book" value={way} onChange={setWay} items={[['choose', 'Choose a hotel'], ['offer', 'Let hotels offer']]} />
      {stay ? <StayPicker stay={stay} onChange={setPicked} /> : null}
      {(loading || first.loading) && !list ? <Loading /> : null}
      {err ? <Note tone="bad">{err.message}</Note> : null}

      {way === 'offer' && stay ? (
        <>
          {lastReq.data ? (
            <Note tone="gold" action={{ label: 'Open', onPress: () => router.push({ pathname: '/hotel-offers/[id]', params: { id: lastReq.data!.id } }) }}>
              {`Your last request: ${prices} ${prices === 1 ? 'price' : 'prices'}${lastReq.data.stillWaiting ? `, ${lastReq.data.stillWaiting} hotels still answering` : ''}.`}
            </Note>
          ) : null}
          <View style={{ gap: 4 }}>
            <T size={20} w={700} a11y="header">What would you like?</T>
            <T size={15} color={C.muted}>All optional. The more you say, the better the hotels can match it. Hotels that fit send their price.</T>
          </View>
          <Group title="Stars">
            {([[null, 'Any'], [3, '3 or more'], [4, '4 or more'], [5, '5 stars']] as [Min, string][]).map(([v, l]) => (
              <Chip key={l} label={l} on={min === v} onPress={() => setMin(v)} />
            ))}
          </Group>
          <Group title="Room size">
            {([null, 20, 30, 40] as (number | null)[]).map((v) => (
              <Chip key={String(v)} label={v ? `${v} m² or more` : 'Any'} on={size === v} onPress={() => setSize(v)} />
            ))}
          </Group>
          <Group title="Beds">
            {([[null, 'Any'], ['big', 'One large bed'], ['twin', 'Two single beds']] as [Wants['beds'] | null, string][]).map(([v, l]) => (
              <Chip key={l} label={l} on={beds === v} onPress={() => setBeds(v)} />
            ))}
          </Group>
          <Group title="Included">
            {([['breakfast', 'Breakfast'], ['freeCancellation', 'Free cancellation'], ['seaView', 'Sea view']] as const).map(([k, l]) => (
              <Chip key={k} label={l} on={Boolean(extra[k])} onPress={() => setExtra({ ...extra, [k]: !extra[k] })} />
            ))}
          </Group>
          <Group title="Facilities">
            {Object.entries(FACILITIES).map(([k, l]) => (
              <Chip key={k} label={l} on={fac.includes(k)} onPress={() => setFac(toggle(fac, k))} />
            ))}
          </Group>
          {list?.areas?.length ? (
            <Group title="Part of the city">
              {list.areas.map((a) => (
                <Chip key={a.id} label={a.name} on={areas.includes(a.id)} onPress={() => setAreas(toggle(areas, a.id))} />
              ))}
            </Group>
          ) : null}
          {sendErr ? <Note tone="bad">{sendErr}</Note> : null}
          <T size={13} color={C.muted}>Hotels see your dates, guests and wishes, never your name. Nothing is booked until you choose a price and confirm.</T>
        </>
      ) : null}

      {way === 'choose'
        ? list?.hotels.map((h, i) => (
            <Card key={h.id} onPress={() => router.push({ pathname: '/hotel/[id]', params: { id: h.id, checkIn: list.stay.checkIn, checkOut: list.stay.checkOut, adults: String(list.stay.adults) } })} label={`${h.name}, ${azn(h.from.perNight)} a night`}>
              <Image source={photoFor(h.id, i + 1)} style={{ height: 132 }} contentFit="cover" />
              <View style={[s.row, { padding: 16, gap: 12, alignItems: 'flex-end' }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <T size={17} w={600}>{h.name}</T>
                  <View style={[s.row, { gap: 4 }]}>
                    <Star />
                    <T size={13} color={C.muted}>{`${h.score.toFixed(1)} · ${h.stars} stars · ${h.area.name}`}</T>
                  </View>
                  {h.payAtHotel ? <T size={13} color={C.ok}>Pay at the hotel</T> : null}
                  {h.sample ? <Badge label="Sample" tone="quiet" /> : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size={20} w={700}>{azn(h.from.perNight)}</T>
                  <T size={13} color={C.muted}>a night</T>
                </View>
              </View>
            </Card>
          ))
        : null}
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }} accessibilityLabel={title}>
      <T size={15} w={600}>{title}</T>
      <View style={[s.row, { flexWrap: 'wrap', gap: 8 }]}>{children}</View>
    </View>
  );
}
