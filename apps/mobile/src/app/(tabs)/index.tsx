import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Logo } from '@/components/Logo';
import { Card, Icon, Screen, Section, T, s } from '@/components/ui';
import type { IconName } from '@/components/icons';
import { useAuth } from '@/lib/auth';
import { azn } from '@/lib/format';
import { photoFor, IMG } from '@/lib/images';
import { C, R } from '@/lib/theme';
import type { TicketPlace, Trips } from '@/lib/types';
import { useApi } from '@/lib/useApi';

const SERVICES: { label: string; icon: IconName; href: string }[] = [
  { label: 'Ride', icon: 'car', href: '/ride' },
  { label: 'Hotels', icon: 'bed', href: '/hotels' },
  { label: 'Tickets', icon: 'ticket', href: '/tickets' },
  { label: 'Tours', icon: 'tour', href: '/tours' },
  { label: 'Planner', icon: 'plan', href: '/planner' },
];

export default function Explore() {
  const { me } = useAuth();
  const places = useApi<{ places: TicketPlace[] }>('/api/v1/tickets');
  const trips = useApi<Trips>(me ? '/api/v1/me/trips' : null, 30_000);
  const live = trips.data?.upcoming.find((t) => t.kind === 'transfer' && t.status === 'paid');

  return (
    <Screen>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Logo height={22} />
        <View style={[s.row, { gap: 8 }]}>
          <Pressable onPress={() => router.push('/notifications')} accessibilityRole="button" accessibilityLabel="Notifications" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="bell" />
          </Pressable>
          <Pressable onPress={() => router.push(me ? '/account' : '/sign-in')} accessibilityRole="button" accessibilityLabel={me ? 'Your account' : 'Sign in'} style={{ width: 44, height: 44, borderRadius: R.pill, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="user" size={22} />
          </Pressable>
        </View>
      </View>

      <View style={{ height: 172, borderRadius: R.panel, overflow: 'hidden' }}>
        <Image source={IMG.baku} style={{ position: 'absolute', inset: 0 }} contentFit="cover" accessibilityLabel="Baku seafront and the Flame Towers" />
        <View style={{ position: 'absolute', left: 20, bottom: 14 }}>
          <T size={44} w={700} color={C.white} style={{ letterSpacing: -1.2, textShadowColor: 'rgba(11,27,63,0.55)', textShadowRadius: 12 }}>
            Baku
          </T>
        </View>
        <Pressable onPress={() => router.push('/map')} accessibilityRole="button" accessibilityLabel="Open map" style={[s.row, { position: 'absolute', right: 12, bottom: 14, height: 40, paddingHorizontal: 14, gap: 6, borderRadius: R.pill, backgroundColor: 'rgba(255,255,255,0.92)' }]}>
          <Icon name="map" size={18} />
          <T size={15} w={600}>Open map</T>
        </Pressable>
      </View>

      <Pressable onPress={() => router.push('/chista')} accessibilityRole="search" accessibilityLabel="Where to? Ask Chista" style={[s.soft, s.row, { height: 56, borderRadius: R.field, paddingHorizontal: 16, gap: 12 }]}>
        <Icon name="search" size={22} />
        <T size={17} color={C.muted} style={{ flex: 1 }}>
          Where to? Ask Chista
        </T>
        <View style={{ width: 36, height: 36, borderRadius: R.pill, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="mic" size={18} />
        </View>
      </Pressable>

      <View style={[s.row, { justifyContent: 'space-between' }]}>
        {SERVICES.map((x) => (
          <Pressable key={x.label} onPress={() => router.push(x.href as never)} accessibilityRole="button" accessibilityLabel={x.label} style={{ alignItems: 'center', gap: 6, width: 64 }}>
            <View style={[s.soft, { width: 56, height: 56, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' }]}>
              <Icon name={x.icon} />
            </View>
            <T size={13} w={500}>{x.label}</T>
          </Pressable>
        ))}
      </View>

      {live ? (
        <Pressable onPress={() => router.push(`/booking/${live.id}`)} accessibilityRole="button" style={[s.row, { backgroundColor: C.ink, borderRadius: R.card, padding: 16, gap: 14 }]}>
          <View style={{ width: 44, height: 44, borderRadius: R.pill, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="car" size={22} />
          </View>
          <View style={{ flex: 1 }}>
            <T size={17} w={600} color={C.white} lines={1}>
              Your ride
            </T>
            <T size={13} color="#C9D2E5" lines={1}>
              {live.title}
            </T>
          </View>
          <T size={15} w={600} color={C.white}>
            Track ›
          </T>
        </Pressable>
      ) : null}

      <Section title="Near you now" link={{ label: 'See on map', onPress: () => router.push('/map') }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 12, paddingBottom: 8 }}>
        {(places.data?.places ?? []).slice(0, 6).map((p, i) => {
          const adult = p.types.find((t) => t.price > 0);
          return (
            <Card key={p.id} style={{ width: 168 }} onPress={() => router.push(`/tickets/${p.id}`)} label={`${p.name}, from ${adult ? azn(adult.price) : 'free'}`}>
              <Image source={photoFor(p.id, i)} style={{ height: 92 }} contentFit="cover" />
              <View style={{ padding: 12, gap: 2 }}>
                <T size={15} w={600} lines={1}>{p.name}</T>
                <T size={13} color={C.muted} lines={1}>
                  {p.kind.name}
                  {adult ? ` · ${azn(adult.price)}` : ''}
                </T>
              </View>
            </Card>
          );
        })}
      </ScrollView>
      {places.data ? null : <T size={13} color={C.muted}>{places.error ? places.error.message : 'Loading places…'}</T>}
    </Screen>
  );
}
