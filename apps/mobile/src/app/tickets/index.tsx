import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Chip, Loading, Note, Screen, T, TopBar, s } from '@/components/ui';
import { azn } from '@/lib/format';
import { photoFor } from '@/lib/images';
import { openSite } from '@/lib/site';
import { C } from '@/lib/theme';
import type { TicketPlace } from '@/lib/types';
import { useApi } from '@/lib/useApi';

/** Fixed-price tickets, no offers: the seller's own price (Del, 2027-01-01). Samples until sellers join. */
export default function Tickets() {
  const { data, error, loading } = useApi<{ places: TicketPlace[] }>('/api/v1/tickets');
  const [kind, setKind] = useState<string | null>(null);
  const kinds = [...new Map((data?.places ?? []).map((p) => [p.kind.id, p.kind.name])).entries()];
  const list = (data?.places ?? []).filter((p) => !kind || p.kind.id === kind);
  return (
    <Screen header={<TopBar title="Tickets in Baku" />} gap={14}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        <Chip label="All" on={!kind} onPress={() => setKind(null)} />
        {kinds.map(([id, name]) => (
          <Chip key={id} label={name} on={kind === id} onPress={() => setKind(id)} />
        ))}
        <Chip label="Concerts and theatre" onPress={() => openSite('/baku/events')} />
      </ScrollView>
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {list.map((p, i) => {
        const adult = p.types.find((t) => t.price > 0);
        return (
          <Card key={p.id} onPress={() => router.push(`/tickets/${p.id}`)} label={`${p.name}, ${adult ? `${azn(adult.price)} per ${adult.name.toLowerCase()}` : 'free'}`}>
            <Image source={photoFor(p.id, i)} style={{ height: 132 }} contentFit="cover" />
            <View style={[s.row, { padding: 16, gap: 12, alignItems: 'flex-end' }]}>
              <View style={{ flex: 1, gap: 2 }}>
                <T size={17} w={600}>{p.name}</T>
                <T size={13} color={C.muted} lines={2}>{`${p.where} · ${p.duration}`}</T>
              </View>
              {adult ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <T size={20} w={700}>{azn(adult.price)}</T>
                  <T size={13} color={C.muted}>{`per ${adult.name.toLowerCase()}`}</T>
                </View>
              ) : null}
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
