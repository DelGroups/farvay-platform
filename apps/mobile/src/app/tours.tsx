import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Card, Chip, Loading, Note, Screen, T, TopBar, s } from '@/components/ui';
import { azn } from '@/lib/format';
import { photoFor } from '@/lib/images';
import { openSite } from '@/lib/site';
import { C } from '@/lib/theme';
import type { Tour } from '@/lib/types';
import { useApi } from '@/lib/useApi';

export default function Tours() {
  const { data, error, loading } = useApi<{ tours: Tour[] }>('/api/v1/tours');
  const [len, setLen] = useState<'all' | 'one' | 'more'>('all');
  const list = (data?.tours ?? []).filter((t) => len === 'all' || (len === 'one' ? t.days === 1 : t.days > 1));
  return (
    <Screen header={<TopBar title="Tours from Baku" />} gap={14}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label="All" on={len === 'all'} onPress={() => setLen('all')} />
        <Chip label="One day" on={len === 'one'} onPress={() => setLen('one')} />
        <Chip label="Two days or more" on={len === 'more'} onPress={() => setLen('more')} />
      </ScrollView>
      {loading && !data ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {list.map((t, i) => (
        <Card key={t.id} onPress={() => openSite(`/baku/tours#tour-${t.id}`)} label={`${t.name}${t.group ? `, ${azn(t.group.pricePerAdult)} per person` : ''}`}>
          <Image source={photoFor(t.id, i)} style={{ height: 132 }} contentFit="cover" />
          <View style={[s.row, { padding: 16, gap: 12, alignItems: 'flex-end' }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size={17} w={600}>{t.name}</T>
              <T size={13} color={C.muted}>{`${t.days === 1 ? 'One day' : `${t.days} days`} · ${t.start} to ${t.back} · ${t.freeCancel.startsWith('until') ? `free to cancel ${t.freeCancel}` : t.freeCancel}`}</T>
            </View>
            {t.group ? (
              <View style={{ alignItems: 'flex-end' }}>
                <T size={20} w={700}>{azn(t.group.pricePerAdult)}</T>
                <T size={13} color={C.muted}>per person</T>
              </View>
            ) : null}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
