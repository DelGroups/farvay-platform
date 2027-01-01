import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Card, Icon, Loading, Note, Screen, T, TopBar, s } from '@/components/ui';
import { bakuWhen, dayLabel } from '@/lib/format';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

type Trip = {
  id: string;
  ref: string;
  firstDay: string;
  adults: number;
  children: number;
  rides: { requestId: string; kind: string; from: string; to: string | null; pickupAt: string; status: string; offers: number }[];
  stays: { town: string; checkIn: string; checkOut: string; status: 'asked' | 'no_hotels_yet'; priceRequestId?: string; answers?: number; note?: string }[];
};

/** A sent plan: every part with how many offers it has. A ride opens its offers; a Baku stay opens its hotel prices. */
export default function PlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading } = useApi<{ trip: Trip }>(`/api/v1/trips/${encodeURIComponent(String(id))}`, 10000);
  const t = data?.trip ?? null;
  return (
    <Screen header={<TopBar title="Your plan" />} gap={12}>
      {loading && !t ? <Loading label="Loading your plan" /> : null}
      {error && !t ? <Note tone="bad">{error.message}</Note> : null}
      {t ? (
        <>
          <T size={15} color={C.muted}>{`From ${dayLabel(t.firstDay)} · ${t.adults + t.children} people · ${t.ref}. Open a part to see its offers and choose.`}</T>
          {t.rides.length ? <T size={17} w={600} a11y="header">Rides</T> : null}
          {t.rides.map((r) => (
            <Card key={r.requestId} onPress={() => router.push({ pathname: '/ride/[id]', params: { id: r.requestId } })} label={`${r.from} to ${r.to ?? ''}, ${r.offers} offers. Open`} style={[s.row, { padding: 14, gap: 12 }]}>
              <Icon name="car" size={22} />
              <View style={{ flex: 1 }}>
                <T size={15} w={600}>{r.kind === 'hourly' ? `A day out from ${r.from}` : `${r.from} to ${r.to}`}</T>
                <T size={13} color={C.muted}>{bakuWhen(r.pickupAt)}</T>
              </View>
              <T size={13} w={600} color={r.offers ? C.ok : C.goldText}>{r.status === 'booked' ? 'Booked' : r.offers ? `${r.offers} ${r.offers === 1 ? 'offer' : 'offers'}` : 'Waiting'}</T>
              <Icon name="chev" size={18} color={C.muted} />
            </Card>
          ))}
          {t.stays.length ? <T size={17} w={600} a11y="header">Hotels</T> : null}
          {t.stays.map((h, i) => {
            const open = h.priceRequestId ? () => router.push({ pathname: '/hotel-offers/[id]', params: { id: h.priceRequestId! } }) : undefined;
            return (
              <Card key={`${h.town}-${i}`} onPress={open} label={`${h.town}, ${dayLabel(h.checkIn)}${open ? '. Open' : ''}`} style={[s.row, { padding: 14, gap: 12 }]}>
                <Icon name="bed" size={22} />
                <View style={{ flex: 1 }}>
                  <T size={15} w={600}>{h.town}</T>
                  <T size={13} color={C.muted}>{`${dayLabel(h.checkIn)} to ${dayLabel(h.checkOut)}`}</T>
                  {h.note ? <T size={13} color={C.muted}>{h.note}</T> : null}
                </View>
                {open ? <T size={13} w={600} color={h.answers ? C.ok : C.goldText}>{h.answers ? `${h.answers} prices` : 'Waiting'}</T> : null}
                {open ? <Icon name="chev" size={18} color={C.muted} /> : null}
              </Card>
            );
          })}
        </>
      ) : null}
    </Screen>
  );
}
