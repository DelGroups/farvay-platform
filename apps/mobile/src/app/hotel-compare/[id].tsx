import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Badge, Loading, Note, Screen, Star, T, TopBar, s } from '@/components/ui';
import { azn, dayLabel } from '@/lib/format';
import { openAnswers, priceRequestPath, type PriceAnswer, type PriceRequest } from '@/lib/hotels';
import { C, R, RAISED } from '@/lib/theme';
import { roomAndRate, useHotelDetails } from '@/lib/useHotelDetails';
import { useApi } from '@/lib/useApi';

const COL = 168;

/**
 * Every open hotel price for one request side by side, lowest first: price, stars, guest score, room, size,
 * breakfast, free cancel, area. Gold marks the best value in a row when they differ; a column opens the full price.
 */
export default function HotelCompare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error } = useApi<PriceRequest>(priceRequestPath(String(id)), 8000);
  const all = openAnswers(data);
  const details = useHotelDetails(all.map((a) => a.hotel.id), data?.stay);
  const info = (a: PriceAnswer) => {
    const d = details[a.hotel.id];
    return { d, ...roomAndRate(d, a.room, a.rate) };
  };
  const bestOf = (f: (a: PriceAnswer) => number) => {
    const v = all.map(f);
    const top = Math.max(...v);
    return new Set(v).size > 1 ? (a: PriceAnswer) => f(a) === top : () => false;
  };
  const rows: { label: string; h: number; cell: (a: PriceAnswer) => string; best?: (a: PriceAnswer) => boolean; star?: boolean }[] = [
    { label: 'Price', h: 58, cell: (a) => azn(a.total!), best: bestOf((a) => -a.total!) },
    { label: 'Stars', h: 52, cell: (a) => (info(a).d ? `${info(a).d!.stars} stars` : '…'), best: bestOf((a) => info(a).d?.stars ?? 0) },
    { label: 'Guest score', h: 52, cell: (a) => (info(a).d ? info(a).d!.score.toFixed(1) : '…'), best: bestOf((a) => info(a).d?.score ?? 0), star: true },
    { label: 'Room', h: 66, cell: (a) => info(a).room?.name ?? '…' },
    { label: 'Size', h: 52, cell: (a) => (info(a).room ? `${info(a).room!.sizeM2} m²` : '…'), best: bestOf((a) => info(a).room?.sizeM2 ?? 0) },
    { label: 'Breakfast', h: 52, cell: (a) => (info(a).rate ? (info(a).rate!.breakfast ? 'Included' : 'No') : '…'), best: bestOf((a) => (info(a).rate?.breakfast ? 1 : 0)) },
    { label: 'Free cancel', h: 52, cell: (a) => (info(a).rate ? (info(a).rate!.freeCancellationUntil ? `Until ${dayLabel(info(a).rate!.freeCancellationUntil!).slice(4)}` : 'No refund') : '…'), best: bestOf((a) => (info(a).rate?.freeCancellationUntil ? 1 : 0)) },
    { label: 'Area', h: 52, cell: (a) => info(a).d?.area.name ?? '…' },
  ];
  const open = (a: PriceAnswer) => router.push({ pathname: '/hotel-offer/[id]', params: { id: a.id, request: String(id) } });

  return (
    <Screen header={<TopBar title="Compare prices" />}>
      {loading && !data ? <Loading label="Loading prices" /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {data && !all.length ? <Note>No open prices right now.</Note> : null}
      {all.length ? (
        <>
          <T size={15} color={C.muted}>{`${all.length} prices, lowest first. A gold line marks the best in each row.${all.length > 2 ? ' Swipe to see them all.' : ''}`}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, padding: 4, paddingBottom: 12 }}>
            {all.map((a) => (
              <View key={a.id} style={{ width: COL, backgroundColor: C.white, borderRadius: R.card, padding: 14, gap: 10, boxShadow: RAISED }}>
                <Pressable onPress={() => open(a)} accessibilityRole="link" accessibilityLabel={`Open ${a.hotel.name}'s price`} style={{ gap: 4, height: 96 }}>
                  <T size={17} w={700} lines={2}>{a.hotel.name ?? 'Hotel'}</T>
                  {info(a).d?.sample ? <Badge label="Sample" tone="quiet" /> : null}
                  <T size={13} style={{ textDecorationLine: 'underline' }}>See room and reviews</T>
                </Pressable>
                {rows.map((row) => {
                  const best = row.best?.(a) ?? false;
                  return (
                    <View key={row.label} style={{ gap: 2, height: row.h }} accessible accessibilityLabel={`${row.label}: ${row.cell(a)}${best ? ', best' : ''}`}>
                      <T size={12} color={C.muted}>{row.label}</T>
                      <View style={[s.row, { gap: 4 }]}>
                        {row.star && info(a).d ? <Star size={12} /> : null}
                        <T size={row.label === 'Price' ? 22 : 15} w={row.label === 'Price' ? 700 : 600} lines={2} style={{ flexShrink: 1 }}>{row.cell(a)}</T>
                      </View>
                      <View style={{ height: 3, width: 28, borderRadius: 2, marginTop: 'auto', backgroundColor: best ? C.gold : 'transparent' }} />
                    </View>
                  );
                })}
                <Pressable onPress={() => open(a)} accessibilityRole="button" accessibilityLabel={`Choose ${a.hotel.name} for ${azn(a.total!)}`} style={{ height: 44, borderRadius: R.pill, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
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
