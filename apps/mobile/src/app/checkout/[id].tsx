import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Card, FLOW, Hair, Loading, MainButton, Note, PayWay, Rows, Screen, Star, Steps, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { azn, bagWords, bakuWhen, carClass } from '@/lib/format';
import { openPayment } from '@/lib/pay';
import { C } from '@/lib/theme';
import type { BookingAnswer } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

/**
 * Check and pay (design "Pay"). The card is paid on the payment provider's own page (ADR 0002): no card number is typed
 * in the app. Apple Pay and paying the driver in the car arrive with the chosen payment provider; until then they show
 * with the reason and cannot be picked.
 */
export default function Pay() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<BookingAnswer>(`/api/v1/bookings/${id}`);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const now = useNow();
  const b = data?.booking;
  const o = data?.offer;
  const r = data?.request;

  async function pay() {
    if (!b) return;
    setBusy(true);
    setErr(null);
    try {
      const p = await api<{ continueUrl: string }>(`/api/v1/bookings/${b.id}/payment`, { method: 'POST', body: {} });
      await openPayment(p.continueUrl);
      const again = await reload();
      if (again?.booking.status === 'paid') router.replace(`/booked/${b.id}`);
      else setErr('The payment did not go through, so nothing was charged. You can try again while the price is held.');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (b && b.status !== 'held') {
    // Already paid, cancelled or ended: this page has nothing to pay.
    return <Redirect href={b.status === 'paid' ? `/booked/${b.id}` : `/booking/${b.id}`} />;
  }
  const freeUntil = o ? new Date(o.freeCancelUntil) : null;
  const rule = freeUntil && freeUntil.getTime() > now ? `Free to cancel until ${bakuWhen(freeUntil)}.` : 'The free cancellation time has passed for this ride: a cancellation after paying is not refunded.';
  return (
    <Screen header={<TopBar title="Check and pay" />} gap={16} footer={b ? <MainButton label={`Pay ${azn(b.total)}`} onPress={pay} busy={busy} a11yHint="Opens the secure payment page of the bank." /> : null}>
      <Steps items={FLOW} at={2} />
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {b && o && r ? (
        <>
          <Card style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            <View style={{ paddingVertical: 8, gap: 2 }}>
              <T size={17} w={600}>{o.company.name}</T>
              <View style={[s.row, { gap: 4 }]}>
                {o.company.rating ? <Star /> : null}
                <T size={13} color={C.muted}>{[o.company.rating?.toFixed(1), carClass(r.car, r.level), o.car.model].filter(Boolean).join(' · ')}</T>
              </View>
            </View>
            {(
              [
                ['From', r.from],
                ['To', r.to ?? (r.hours ? `${r.hours} hours with the driver` : '')],
                ['When', r.mode === 'now' ? 'Now' : bakuWhen(r.pickupAt)],
                ['People and bags', `${r.people} ${r.people === 1 ? 'person' : 'people'} · ${bagWords(r.luggage)}`],
              ] as const
            ).map(([k, v]) => (
              <View key={k}>
                <Hair />
                <View style={[s.row, { justifyContent: 'space-between', gap: 12, paddingVertical: 10 }]}>
                  <T size={15} color={C.muted}>{k}</T>
                  <T size={15} w={600} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
                </View>
              </View>
            ))}
          </Card>

          <T size={17} w={600} a11y="header">How to pay</T>
          <View style={{ gap: 10 }} accessibilityRole="radiogroup">
            <PayWay icon="card" title="Card" note="On the bank's secure page" price={azn(b.total)} on />
            <PayWay icon="phone" title="Apple Pay" note="One tap" price={azn(b.total)} off="Comes with the payment provider" />
            <PayWay icon="wallet" title="Pay the driver" note="Cash or card in the car" price={azn(b.total)} off={o.payOnSite ? 'Comes with the payment provider' : 'This company takes payment online only'} />
          </View>

          <Rows rows={[[r.kind === 'hourly' ? 'Hours with the driver, everything included' : 'Ride, everything included', azn(b.total)], ['Total', azn(b.total)]]} />
          <T size={13} color={C.muted}>{`${rule} We hold your money and pay the company after the ride.`}</T>
          {b.holdUntil ? <T size={13} color={C.muted}>{`This price is held for you until ${bakuWhen(b.holdUntil)}.`}</T> : null}
        </>
      ) : null}
      {err ? <Note tone="bad">{err}</Note> : null}
    </Screen>
  );
}
