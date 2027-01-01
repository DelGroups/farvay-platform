import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Badge, Loading, Note, Screen, Star, T, TopBar, s } from '@/components/ui';
import { azn, bakuTime } from '@/lib/format';
import { carName, holdOffer, liveOffers, offersPath, type OffersAnswer } from '@/lib/offers';
import { C, R, RAISED } from '@/lib/theme';
import type { Offer } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

const COL = 168;
type Row = { label: string; h: number; cell: (o: Offer) => string; best?: (o: Offer) => boolean };

/**
 * Every open ride offer side by side, one column each, lowest price first: price, car, rating, free waiting, free
 * cancel, pay on site. Gold marks the best value in a row; a column opens the full offer, and each can be chosen.
 */
export default function Compare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error } = useApi<OffersAnswer>(offersPath(String(id)), 8000);
  const all = liveOffers(data);
  const now = useNow();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // The best in a row is marked only when the offers differ there (no mark when all are the same).
  const bestOf = (f: (o: Offer) => number) => {
    const v = all.map(f);
    const top = Math.max(...v);
    return new Set(v).size > 1 ? (o: Offer) => f(o) === top : () => false;
  };
  const rows: Row[] = [
    { label: 'Price', h: 58, cell: (o) => azn(o.total), best: bestOf((o) => -o.total) },
    { label: 'Car', h: 66, cell: carName },
    { label: 'Rating', h: 52, cell: (o) => (o.company.rating ? `${o.company.rating.toFixed(1)} (${o.company.reviews})` : 'New'), best: bestOf((o) => o.company.rating ?? 0) },
    { label: 'Free waiting', h: 52, cell: (o) => `${o.freeWaitMinutes} min`, best: bestOf((o) => o.freeWaitMinutes) },
    { label: 'Free cancel until', h: 52, cell: (o) => (new Date(o.freeCancelUntil).getTime() > now ? bakuTime(o.freeCancelUntil) : 'Passed'), best: bestOf((o) => new Date(o.freeCancelUntil).getTime()) },
    { label: 'Pay on site', h: 52, cell: (o) => (o.payOnSite ? 'Yes' : 'Online only'), best: bestOf((o) => (o.payOnSite ? 1 : 0)) },
  ];

  async function choose(offerId: string) {
    setBusy(offerId);
    setErr(null);
    try {
      await holdOffer(offerId);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen header={<TopBar title="Compare offers" />}>
      {loading && !data ? <Loading label="Loading offers" /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {data && !all.length ? <Note>No open offers right now.</Note> : null}
      {all.length ? (
        <>
          <T size={15} color={C.muted}>{`${all.length} offers, lowest price first. A gold line marks the best in each row.${all.length > 2 ? ' Swipe to see them all.' : ''}`}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, padding: 4, paddingBottom: 12 }}>
            {all.map((o) => (
              <View key={o.id} style={{ width: COL, backgroundColor: C.white, borderRadius: R.card, padding: 14, gap: 10, boxShadow: RAISED }}>
                <Pressable onPress={() => router.push({ pathname: '/offer/[id]', params: { id: o.id, request: String(id) } })} accessibilityRole="link" accessibilityLabel={`Open ${o.company.name}'s offer`} style={{ gap: 4, height: 96 }}>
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
                        {row.label === 'Rating' && o.company.rating ? <Star size={12} /> : null}
                        <T size={row.label === 'Price' ? 22 : 15} w={row.label === 'Price' ? 700 : 600} lines={2} style={{ flexShrink: 1 }}>{row.cell(o)}</T>
                      </View>
                      <View style={{ height: 3, width: 28, borderRadius: 2, marginTop: 'auto', backgroundColor: best ? C.gold : 'transparent' }} />
                    </View>
                  );
                })}
                <Pressable onPress={() => choose(o.id)} disabled={!!busy} accessibilityRole="button" accessibilityLabel={`Choose ${o.company.name} for ${azn(o.total)}`} style={{ height: 44, borderRadius: R.pill, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
                  <T size={15} w={600}>{busy === o.id ? 'Holding…' : 'Choose'}</T>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}
      {err ? <Note tone="bad">{err}</Note> : null}
    </Screen>
  );
}
