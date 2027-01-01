import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Card, Hair, Loading, MainButton, Note, Screen, SoftButton, Star, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { azn, bakuWhen, inMinutes, peopleBags } from '@/lib/format';
import { openPayment } from '@/lib/pay';
import { C, R } from '@/lib/theme';
import type { Booking, Offer, TransferRequest } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

type OffersAnswer = { request: TransferRequest; offers: Offer[]; stillComing: boolean };

/** Offers as they come in (read again every few seconds), then hold, then the provider's payment page. */
export default function Offers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading } = useApi<OffersAnswer>(`/api/v1/transfers/requests/${id}/offers`, 4000);
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [calling, setCalling] = useState(false);

  const live = (data?.offers ?? []).filter((o) => o.status === 'active');
  const chosen = live.find((o) => o.id === pick) ?? live[0];
  const r = data?.request;
  const now = useNow(5000);
  const closed = r ? new Date(r.offersCloseAt).getTime() <= now : false;

  async function book() {
    if (!chosen) return;
    setErr(null);
    setBusy(true);
    try {
      const h = await api<{ booking: Booking }>(`/api/v1/transfers/offers/${chosen.id}/hold`, { method: 'POST', body: {} });
      const p = await api<{ continueUrl: string }>(`/api/v1/bookings/${h.booking.id}/payment`, { method: 'POST', body: {} });
      await openPayment(p.continueUrl);
      router.replace(`/booking/${h.booking.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
      footer={chosen ? <MainButton label={`Book ${chosen.company.name} for ${azn(chosen.total)}`} onPress={book} busy={busy} a11yHint="Holds the price for you and opens the secure payment page." /> : null}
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
            const on = chosen?.id === o.id;
            return (
              <View key={o.id}>
                {i ? <Hair /> : null}
                <Pressable onPress={() => setPick(o.id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${o.company.name}, ${azn(o.total)} all included`} style={[s.row, { paddingVertical: 14, gap: 12 }]}>
                  <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: on ? C.ink : 'transparent' }} />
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
                </Pressable>
              </View>
            );
          })}
        </Card>
      ) : r && !closed ? (
        <Note>Drivers see your route, time, people and every bag with its size. Offers show here as they come; you can leave this screen, they wait in Trips.</Note>
      ) : null}

      {chosen ? <T size={13} color={C.muted}>{`Free to cancel until ${bakuWhen(chosen.freeCancelUntil)}. The price is held for you while you pay.`}</T> : null}
      {err ? <Note tone="bad">{err}</Note> : null}
      {r && r.status === 'open' ? <SoftButton label={calling ? 'Calling off…' : 'Call off this request'} onPress={callOff} danger style={{ borderRadius: R.pill }} /> : null}
    </Screen>
  );
}
