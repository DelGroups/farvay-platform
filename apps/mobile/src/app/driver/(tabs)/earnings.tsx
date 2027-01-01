import { View } from 'react-native';
import { Card, Hair, Note, Screen, T, s } from '@/components/ui';
import { azn, dayLabel } from '@/lib/format';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

type Money = {
  currency: string; sharePercent: number | null;
  booked: { rides: number; total: number; yours: number | null };
  waiting: { rides: number; total: number; yours: number | null };
  paid: { rides: number; total: number; yours: number };
  weeks: { until: string; rides: number; total: number; yours: number | null }[];
};

/**
 * Earnings (design DEarn), from the company's money page (owners only). Payouts stay empty until real payments start;
 * "yours" is an estimate from Ride2Room's share in the company's rules, and shows only when that rule exists.
 */
export default function DriverEarnings() {
  const { data, error, loading } = useApi<Money>('/api/v1/partner/money');
  const yours = (x: { total: number; yours: number | null }) => (x.yours !== null ? azn(x.yours) : azn(x.total));
  return (
    <Screen gap={16}>
      <T size={32} w={700} a11y="header">Earnings</T>
      {loading && !data ? <Note>Loading…</Note> : null}
      {error && !data ? <Note tone={error.status === 403 ? 'quiet' : 'bad'}>{error.status === 403 ? 'Only the company owner sees the money. Ask them, or open the partner panel.' : error.message}</Note> : null}
      {data ? (
        <>
          <View style={{ backgroundColor: C.ink, borderRadius: R.panel, padding: 20, gap: 4 }}>
            <T size={15} w={500} color="#B9C5DE">Paid out so far</T>
            <T size={44} w={700} color={C.white} style={{ letterSpacing: -1.5 }}>{azn(data.paid.yours)}</T>
            <T size={15} color="#B9C5DE">{`${data.waiting.rides} rides done and waiting for payout · ${yours(data.waiting)}`}</T>
            {data.sharePercent !== null ? <T size={13} color="#B9C5DE">Amounts after the fee are an estimate from your partner terms.</T> : null}
          </View>
          <View style={[s.row, { gap: 12 }]}>
            <View style={{ flex: 1, backgroundColor: C.sunk, borderRadius: R.card, padding: 14 }}>
              <T size={24} w={700}>{String(data.booked.rides)}</T>
              <T size={13} color={C.muted}>booked ahead</T>
            </View>
            <View style={{ flex: 1, backgroundColor: C.sunk, borderRadius: R.card, padding: 14 }}>
              <T size={24} w={700}>{yours(data.booked)}</T>
              <T size={13} color={C.muted}>{data.sharePercent !== null ? 'yours, after the fee' : 'customers pay'}</T>
            </View>
          </View>
          <T size={17} w={600} a11y="header">Last weeks</T>
          <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
            {[...data.weeks].reverse().slice(0, 6).map((w, i) => (
              <View key={w.until}>
                {i ? <Hair /> : null}
                <View style={[s.row, { minHeight: 52, justifyContent: 'space-between' }]}>
                  <View>
                    <T size={15} w={600}>{`Week to ${dayLabel(w.until.slice(0, 10))}`}</T>
                    <T size={13} color={C.muted}>{`${w.rides} ${w.rides === 1 ? 'ride' : 'rides'}`}</T>
                  </View>
                  <T size={17} w={700}>{yours(w)}</T>
                </View>
              </View>
            ))}
          </Card>
          <T size={13} color={C.muted}>{data.sharePercent !== null ? 'Amounts are after the Ride2Room fee, as estimates until each payout.' : 'Amounts are what customers paid. Your part follows your partner terms.'}</T>
        </>
      ) : null}
    </Screen>
  );
}
