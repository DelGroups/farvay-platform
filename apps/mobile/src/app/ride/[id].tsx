import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Card, Hair, Icon, Loading, MainButton, Note, Screen, SoftButton, Star, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { azn, bakuWhen, inMinutes, peopleBags } from '@/lib/format';
import { C, R } from '@/lib/theme';
import { liveOffers, type OffersAnswer } from '@/lib/offers';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

/** Offers as they come in (read again every few seconds), lowest price first. Each opens its own page; all can be compared. */
export default function Offers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading } = useApi<OffersAnswer>(`/api/v1/transfers/requests/${id}/offers`, 4000);
  const [err, setErr] = useState<string | null>(null);
  const [calling, setCalling] = useState(false);

  const live = liveOffers(data);
  const r = data?.request;
  const now = useNow(5000);
  const closed = r ? new Date(r.offersCloseAt).getTime() <= now : false;

  async function callOff() {
    setCalling(true);
    try {
      await api(`/api/v1/transfers/requests/${id}/cancel`, { method: 'POST', body: {} });
      router.replace('/trips');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setCalling(false);
    }
  }

  return (
    <Screen
      header={<TopBar title="Offers" />}
      footer={live.length > 1 ? <MainButton label={`Compare all ${live.length} offers`} onPress={() => router.push({ pathname: '/compare/[id]', params: { id: String(id) } })} /> : null}
    >
      {loading && !data ? <Loading label="Loading offers" /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {r ? (
        <View style={{ gap: 4 }}>
          <View style={[s.row, { gap: 6 }]}>
            {['Request', 'Offers', 'Pay', 'Booked'].map((x, i) => (
              <View key={x} style={{ flex: 1, gap: 6 }}>
                <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= 1 ? C.gold : C.line }} />
                <T size={13} w={i === 1 ? 600 : 400} color={i <= 1 ? C.ink : C.muted}>{x}</T>
              </View>
            ))}
          </View>
          <T size={28} w={700} a11y="header" style={{ marginTop: 14 }}>
            {live.length ? `${live.length} ${live.length === 1 ? 'offer' : 'offers'} so far` : r.mode === 'now' ? 'Finding a driver…' : 'Waiting for offers'}
          </T>
          <T size={15} color={C.muted}>{`${r.trip} · ${r.mode === 'now' ? 'now' : bakuWhen(r.pickupAt)} · ${peopleBags(r.people, r.bags)}.`}</T>
          <T size={15} color={C.muted}>{closed ? 'Drivers can no longer answer this request.' : `More drivers can answer until ${bakuWhen(r.offersCloseAt)} (${inMinutes(r.offersCloseAt, now)}).`}</T>
        </View>
      ) : null}

      {live.length ? (
        <Card style={{ paddingHorizontal: 16 }}>
          {live.map((o, i) => {
            return (
              <View key={o.id}>
                {i ? <Hair /> : null}
                <Pressable onPress={() => router.push({ pathname: '/offer/[id]', params: { id: o.id, request: String(id) } })} accessibilityRole="link" accessibilityLabel={`${o.company.name}, ${azn(o.total)} all included. Open to see the car and reviews.`} style={[s.row, { paddingVertical: 14, gap: 12 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
                      <T size={17} w={600}>{o.company.name}</T>
                      {i === 0 ? <Badge label="Lowest price" tone="gold" /> : null}
                      {o.company.sample ? <Badge label="Sample" tone="quiet" /> : null}
                    </View>
                    {o.company.rating ? (
                      <View style={[s.row, { gap: 4 }]}>
                        <Star />
                        <T size={13} color={C.muted}>{`${o.company.rating.toFixed(1)} · ${o.company.reviews} reviews`}</T>
                      </View>
                    ) : null}
                    <T size={13} color={C.muted}>{[o.car.model, o.car.year].filter(Boolean).join(' ') || 'Car named after booking'}{` · ${o.freeWaitMinutes} min free wait`}</T>
                    {o.payOnSite ? <T size={13} color={C.ok}>Pay on site possible</T> : null}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T size={24} w={700}>{azn(o.total)}</T>
                    <T size={13} color={C.muted}>all included</T>
                  </View>
                  <Icon name="chev" size={18} color={C.muted} />
                </Pressable>
              </View>
            );
          })}
        </Card>
      ) : r && !closed ? (
        <Note>Drivers see your route, time, people and every bag with its size. Offers show here as they come; you can leave this screen, they wait in Trips.</Note>
      ) : null}

      {live.length ? <T size={13} color={C.muted}>{"Tap an offer to see the car, what is included and the company's reviews, then choose it there."}</T> : null}
      {err ? <Note tone="bad">{err}</Note> : null}
      {r && r.status === 'open' ? <SoftButton label={calling ? 'Calling off…' : 'Call off this request'} onPress={callOff} danger style={{ borderRadius: R.pill }} /> : null}
    </Screen>
  );
}
