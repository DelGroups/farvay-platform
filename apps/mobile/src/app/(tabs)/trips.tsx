import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { Badge, Card, Icon, Loading, MainButton, Note, Screen, Segmented, T, s } from '@/components/ui';
import type { IconName } from '@/components/icons';
import { useAuth } from '@/lib/auth';
import { azn, dayLabel } from '@/lib/format';
import { photoFor } from '@/lib/images';
import { openSite } from '@/lib/site';
import { savedTickets, type SavedTicket } from '@/lib/store';
import { C, R } from '@/lib/theme';
import type { TripItem, Trips } from '@/lib/types';
import { useApi } from '@/lib/useApi';

type Tab = 'upcoming' | 'past' | 'plans';
const ICON: Record<string, IconName> = { transfer: 'car', hotel: 'bed', ticket: 'ticket', tour: 'tour' };
const WORD: Record<string, { label: string; tone: 'ok' | 'gold' | 'quiet' | 'bad' }> = {
  paid: { label: 'Booked', tone: 'ok' },
  confirmed: { label: 'Confirmed', tone: 'ok' },
  held: { label: 'Waiting for payment', tone: 'gold' },
  awaiting_payment: { label: 'Waiting for payment', tone: 'gold' },
  requested: { label: 'Waiting for the hotel', tone: 'gold' },
  completed: { label: 'Done', tone: 'quiet' },
};

function open(t: TripItem) {
  if (t.kind === 'transfer') router.push(`/booking/${t.id}`);
  else if (t.kind === 'ticket') router.push(`/ticket/${t.id}`);
  else openSite(t.links.page ?? '/account#trips');
}

export default function TripsTab() {
  const { me, ready, offline: noNet } = useAuth();
  const [tab, setTab] = useState<Tab>('upcoming');
  const trips = useApi<Trips>(me ? '/api/v1/me/trips' : null, 20_000);
  const [offline, setOffline] = useState<SavedTicket[]>([]);
  useFocusEffect(
    useCallback(() => {
      savedTickets(me?.id).then(setOffline);
      trips.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [me?.id]),
  );

  if (ready && !me)
    return (
      <Screen footer={<MainButton label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/trips' } })} />}>
        <T size={32} w={700} a11y="header">Trips</T>
        <Note>Sign in with your email to see your rides, tickets, stays and tours in one place. </Note>
      </Screen>
    );

  const list = tab === 'upcoming' ? (trips.data?.upcoming ?? []) : tab === 'past' ? (trips.data?.past ?? []) : [];
  return (
    <Screen>
      <T size={32} w={700} a11y="header">Trips</T>
      <Segmented<Tab> label="Trips" value={tab} onChange={setTab} items={[['upcoming', 'Upcoming'], ['past', 'Past'], ['plans', 'Plans']]} />
      {trips.loading && !trips.data ? <Loading /> : null}
      {trips.error && !trips.data ? <Note tone="bad">{trips.error.message}</Note> : null}
      {(noNet || (trips.error && !trips.data)) && offline.length ? (
        <>
          <T size={15} w={600} color={C.muted}>Saved on this phone</T>
          {offline.map((t) => (
            <Card key={t.orderId + t.code} onPress={() => router.push(`/ticket/${t.orderId}`)} style={{ padding: 16, gap: 4 }} label={`${t.place}, saved on this phone`}>
              <T size={17} w={600}>{t.place}</T>
              <T size={13} color={C.muted}>{`${dayLabel(t.day)}${t.time ? ` · ${t.time}` : ''} · ${t.people} people`}</T>
              <Badge label="Works without internet" tone="ok" icon="check" />
            </Card>
          ))}
        </>
      ) : null}

      {tab === 'upcoming' && trips.data?.requests.length ? (
        <>
          <T size={15} w={600} color={C.muted}>Waiting for offers</T>
          {trips.data.requests.map((r) => (
            <Card key={r.id} onPress={() => router.push(`/ride/${r.id}`)} style={[s.row, { padding: 14, gap: 14 }]} label={`${r.title}, see offers`}>
              <View style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="car" />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T size={17} w={600} lines={2}>{r.title}</T>
                <T size={13} color={C.muted}>{dayLabel(r.date)}</T>
                <Badge label="See offers" tone="gold" />
              </View>
              <Icon name="chev" size={20} color={C.muted} />
            </Card>
          ))}
        </>
      ) : null}

      {list.map((t, i) => {
        const w = WORD[t.status] ?? { label: t.status.replace(/_/g, ' '), tone: 'quiet' as const };
        const saved = t.kind === 'ticket' && offline.some((o) => o.orderId === t.id);
        return (
          <Card key={`${t.kind}-${t.id}`} onPress={() => open(t)} style={[s.row, { padding: 14, gap: 14 }]} label={`${t.title}, ${w.label}`}>
            {t.kind === 'transfer' ? (
              <View style={{ width: 72, height: 72, borderRadius: 14, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={ICON[t.kind] ?? 'bag'} />
              </View>
            ) : (
              <Image source={photoFor(t.links.page?.split(/[#-]/).slice(-2).join('-') ?? '', i)} style={{ width: 72, height: 72, borderRadius: 14 }} contentFit="cover" />
            )}
            <View style={{ flex: 1, gap: 3 }}>
              <T size={17} w={600} lines={2}>{t.title}</T>
              <T size={13} color={C.muted} lines={1}>{`${dayLabel(t.date)}${t.total != null ? ` · ${azn(t.total)}` : ''}`}</T>
              <View style={[s.row, { gap: 6 }]}>
                <Badge label={w.label} tone={w.tone} />
                {saved ? <Badge label="Saved on this phone" tone="ok" icon="check" /> : null}
              </View>
            </View>
            <Icon name="chev" size={20} color={C.muted} />
          </Card>
        );
      })}

      {tab !== 'plans' && trips.data && !list.length && !(tab === 'upcoming' && trips.data.requests.length) ? (
        <Note action={tab === 'upcoming' ? { label: 'Book a ride', onPress: () => router.push('/ride') } : undefined}>{tab === 'upcoming' ? 'Nothing booked yet.' : 'No past trips yet.'}</Note>
      ) : null}
      {tab === 'plans' ? (
        <Card onPress={() => router.push('/planner')} style={{ padding: 16, gap: 6, borderRadius: R.card }} label="Plan a trip">
          <T size={17} w={600}>Plan a trip</T>
          <T size={13} color={C.muted}>Towns, nights and drives in one plan, with one price for the open parts.</T>
        </Card>
      ) : null}
    </Screen>
  );
}
