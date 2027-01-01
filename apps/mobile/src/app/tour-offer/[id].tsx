import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { ReviewList } from '@/components/Reviews';
import { Badge, Card, Hair, Loading, MainButton, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { azn, bakuWhen, dayLabel } from '@/lib/format';
import type { PublicReviews } from '@/lib/offers';
import { openPayment } from '@/lib/pay';
import { C } from '@/lib/theme';
import { includedWords, openTourOffers, reviewCount, tourBookingPath, type TourBooking } from '@/lib/tours';
import { useApi } from '@/lib/useApi';

/** One company's offer for a private tour, opened before choosing: price, what is included, car, languages, the company's note and reviews. */
export default function TourOffer() {
  const { id, booking } = useLocalSearchParams<{ id: string; booking: string }>();
  const { data, loading, error } = useApi<{ booking: TourBooking }>(booking ? tourBookingPath(String(booking)) : null, 15000);
  const b = data?.booking ?? null;
  const open = openTourOffers(b);
  const o = open.find((x) => x.id === id);
  const reviews = useApi<PublicReviews>(o ? `/api/v1/companies/${encodeURIComponent(o.company.id)}/reviews?limit=20` : null);
  const written = (reviews.data?.list ?? []).filter((x) => x.text).length;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef(uuid());
  const rank = o ? open.indexOf(o) : -1;

  async function choose() {
    if (!o || !b) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ continueUrl: string }>(`/api/v1/tours/bookings/${encodeURIComponent(b.id)}/offers/${encodeURIComponent(o.id)}/choose`, { method: 'POST', body: {}, idempotencyKey: key.current });
      await openPayment(r.continueUrl);
      router.replace('/trips');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const i = o?.includes ?? {};
  const rows: [string, string][] = o && b
    ? [
        ['Company', o.company.name],
        ['Included', includedWords(o)],
        ['Car', `${b.car === 'van' ? 'Van' : 'SUV'}${i.carYear ? `, ${i.carYear} or newer` : ''}`],
        ['Guide speaks', (i.langs ?? []).join(', ')],
        ['Day', `${dayLabel(b.day)}, ${b.start}`],
        ['Pickup', b.meet ?? ''],
        ['Offer open until', bakuWhen(o.validUntil)],
      ]
    : [];

  return (
    <Screen header={<TopBar title="Tour offer" />} footer={o ? <MainButton label={`Choose and pay ${azn(o.price)}`} busy={busy} onPress={choose} a11yHint="Fixes this price and opens the secure payment page." /> : null}>
      {loading && !b ? <Loading label="Loading the offer" /> : null}
      {error && !b ? <Note tone="bad">{error.message}</Note> : null}
      {b && !o ? <Note>This offer is no longer open here. If you chose it, it is in Trips.</Note> : null}
      {o && b ? (
        <>
          <View style={{ gap: 4 }}>
            <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
              {rank === 0 && open.length > 1 ? <Badge label="Lowest price" tone="ok" /> : null}
              {o.company.sample ? <Badge label="Sample" tone="quiet" /> : null}
            </View>
            <T size={28} w={700} a11y="header">{o.company.name}</T>
            <T size={15} color={C.muted}>{b.tour.name}</T>
          </View>
          <View>
            <T size={36} w={700} style={{ letterSpacing: -1 }}>{azn(o.price)}</T>
            <T size={13} color={C.muted}>{`For the whole group of ${b.adults + b.children}`}</T>
          </View>
          <Card style={{ paddingHorizontal: 16 }}>
            {rows.filter(([, v]) => v).map(([k, v], n) => (
              <View key={k}>
                {n ? <Hair /> : null}
                <View style={[s.row, { minHeight: 48, justifyContent: 'space-between', gap: 12, paddingVertical: 8 }]}>
                  <T size={15} color={C.muted}>{k}</T>
                  <T size={15} w={600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
                </View>
              </View>
            ))}
          </Card>
          {i.note ? (
            <View style={{ gap: 4 }}>
              <T size={13} color={C.muted}>{`${o.company.name} writes`}</T>
              <T size={15}>{i.note}</T>
            </View>
          ) : null}
          <T size={20} w={700}>{`Reviews of ${o.company.name}`}</T>
          <ReviewList data={reviews.data} fallback={{ rating: o.company.rating, reviews: reviewCount(o) }} max={3} />
          {written > 3 ? <SoftButton label={`See all ${written} reviews`} onPress={() => router.push({ pathname: '/reviews/[id]', params: { id: o.company.id } })} /> : null}
          {err ? <Note tone="bad">{err}</Note> : null}
        </>
      ) : null}
    </Screen>
  );
}
