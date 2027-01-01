import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Badge, Loading, Note, Screen, Star, T, TopBar, s } from '@/components/ui';
import { azn, bakuTime } from '@/lib/format';
import { C, R, RAISED } from '@/lib/theme';
import { openTourOffers, reviewCount, tourBookingPath, type TourBooking, type TourOffer } from '@/lib/tours';
import { useApi } from '@/lib/useApi';

const COL = 168;

/** Every open tour offer side by side, lowest first: price, rating, tickets, lunch, car year, languages. Gold marks the best where they differ. */
export default function TourCompare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error } = useApi<{ booking: TourBooking }>(tourBookingPath(String(id)), 8000);
  const all = openTourOffers(data?.booking ?? null);
  const bestOf = (f: (o: TourOffer) => number) => {
    const v = all.map(f);
    const top = Math.max(...v);
    return new Set(v).size > 1 ? (o: TourOffer) => f(o) === top : () => false;
  };
  const rows: { label: string; h: number; cell: (o: TourOffer) => string; best?: (o: TourOffer) => boolean; star?: boolean }[] = [
    { label: 'Price', h: 58, cell: (o) => azn(o.price), best: bestOf((o) => -o.price) },
    { label: 'Rating', h: 52, cell: (o) => (o.company.rating ? `${o.company.rating.toFixed(1)} (${reviewCount(o)})` : 'New'), best: bestOf((o) => o.company.rating ?? 0), star: true },
    { label: 'Entry tickets', h: 52, cell: (o) => (o.includes?.tickets ? 'Included' : 'Not included'), best: bestOf((o) => (o.includes?.tickets ? 1 : 0)) },
    { label: 'Lunch', h: 52, cell: (o) => (o.includes?.lunch ? 'Included' : 'Not included'), best: bestOf((o) => (o.includes?.lunch ? 1 : 0)) },
    { label: 'Car from', h: 52, cell: (o) => (o.includes?.carYear ? String(o.includes.carYear) : '—'), best: bestOf((o) => o.includes?.carYear ?? 0) },
    { label: 'Guide speaks', h: 66, cell: (o) => (o.includes?.langs ?? []).join(', ') || '—' },
    { label: 'Open until', h: 52, cell: (o) => bakuTime(o.validUntil) },
  ];
  const open = (o: TourOffer) => router.push({ pathname: '/tour-offer/[id]', params: { id: o.id, booking: String(id) } });
  return (
    <Screen header={<TopBar title="Compare offers" />}>
      {loading && !data ? <Loading label="Loading offers" /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {data && !all.length ? <Note>No open offers right now.</Note> : null}
      {all.length ? (
        <>
          <T size={15} color={C.muted}>{`${all.length} offers, lowest first. A gold line marks the best in each row.${all.length > 2 ? ' Swipe to see them all.' : ''}`}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, padding: 4, paddingBottom: 12 }}>
            {all.map((o) => (
              <View key={o.id} style={{ width: COL, backgroundColor: C.white, borderRadius: R.card, padding: 14, gap: 10, boxShadow: RAISED }}>
                <Pressable onPress={() => open(o)} accessibilityRole="link" accessibilityLabel={`Open ${o.company.name}'s offer`} style={{ gap: 4, height: 96 }}>
                  <T size={17} w={700} lines={2}>{o.company.name}</T>
                  {o.company.sample ? <Badge label="Sample" tone="quiet" /> : null}
                  <T size={13} style={{ textDecorationLine: 'underline' }}>See details and reviews</T>
                </Pressable>
                {rows.map((row) => {
                  const best = row.best?.(o) ?? false;
                  return (
                    <View key={row.label} style={{ gap: 2, height: row.h }} accessible accessibilityLabel={`${row.label}: ${row.cell(o)}${best ? ', best' : ''}`}>
                      <T size={12} color={C.muted}>{row.label}</T>
                      <View style={[s.row, { gap: 4 }]}>
                        {row.star && o.company.rating ? <Star size={12} /> : null}
                        <T size={row.label === 'Price' ? 22 : 15} w={row.label === 'Price' ? 700 : 600} lines={2} style={{ flexShrink: 1 }}>{row.cell(o)}</T>
                      </View>
                      <View style={{ height: 3, width: 28, borderRadius: 2, marginTop: 'auto', backgroundColor: best ? C.gold : 'transparent' }} />
                    </View>
                  );
                })}
                <Pressable onPress={() => open(o)} accessibilityRole="button" accessibilityLabel={`Choose ${o.company.name} for ${azn(o.price)}`} style={{ height: 44, borderRadius: R.pill, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
                  <T size={15} w={600}>Choose</T>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}
    </Screen>
  );
}
