import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Chip, Loading, Note, Screen, T, TopBar, s } from '@/components/ui';
import { azn, dayLabel } from '@/lib/format';
import { eventPicPath, type EventItem } from '@/lib/events';
import { siteUrl } from '@/lib/site';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

const KINDS = [
  ['all', 'All'],
  ['concert', 'Concerts'],
  ['theatre', 'Theatre'],
  ['kids', 'For children'],
] as const;

/** Concerts, theatre and children's shows, by day, as on the approved event pages. Prices are full prices, without an account. */
export default function Events() {
  const { data, error, loading } = useApi<{ events: EventItem[]; sample?: boolean }>('/api/v1/events');
  const [kind, setKind] = useState<string>('all');
  const rows = (data?.events ?? [])
    .filter((e) => kind === 'all' || e.kind.id === kind)
    .flatMap((e) => e.sessions.filter((x) => x.bookable).map((x) => ({ e, x })))
    .sort((a, b) => a.x.startsAt.localeCompare(b.x.startsAt));
  const days = [...new Set(rows.map((r) => r.x.day))];

  return (
    <Screen header={<TopBar title="Concerts and theatre" />} gap={14}>
      <T size={15} color={C.muted}>Choose the date and your seats on the plan of the hall, pay once, and the tickets open on your phone. Prices are final, in manat.</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {KINDS.map(([id, name]) => (
          <Chip key={id} label={name} on={kind === id} onPress={() => setKind(id)} />
        ))}
      </ScrollView>
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {data && !rows.length ? <Note>Nothing on in the next days for this choice.</Note> : null}
      {days.map((d) => (
        <View key={d} style={{ gap: 10 }}>
          <T size={17} w={600} a11y="header">{dayLabel(d)}</T>
          {rows
            .filter((r) => r.x.day === d)
            .map(({ e, x }) => {
              const pic = eventPicPath(e.id);
              return (
                <Card key={`${e.id}-${x.n}`} onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.id, session: String(x.n) } })} label={`${e.name}, ${x.time}, ${e.venue.name}, from ${azn(e.from)}`} style={[s.row, { padding: 10, gap: 12 }]}>
                  {pic ? <Image source={{ uri: siteUrl(pic) }} style={{ width: 84, height: 84, borderRadius: 14, backgroundColor: C.sunk }} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
                  <View style={{ flex: 1, gap: 2 }}>
                    <T size={13} w={600} color={C.muted}>{`${x.time} · ${e.kind.name}`}</T>
                    <T size={17} w={600} lines={2}>{e.name}</T>
                    <T size={13} color={C.muted} lines={1}>{e.venue.name}</T>
                    <T size={15} w={600}>{`from ${azn(e.from)}`}</T>
                  </View>
                </Card>
              );
            })}
        </View>
      ))}
      {data?.sample ? <T size={13} color={C.muted}>Sample programme: events, halls and prices are examples until sellers join.</T> : null}
    </Screen>
  );
}
