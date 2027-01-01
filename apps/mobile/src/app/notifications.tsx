import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Badge, Hair, Icon, Loading, Note, Screen, T, TopBar, s } from '@/components/ui';
import type { IconName } from '@/components/icons';
import { useAuth } from '@/lib/auth';
import { azn, dayLabel } from '@/lib/format';
import { C, R } from '@/lib/theme';
import type { Trips } from '@/lib/types';
import { useApi } from '@/lib/useApi';

/** Notifications from what the server already knows (requests waiting for offers, bookings). Push comes with the server part. */
export default function Notifications() {
  const { me } = useAuth();
  const { data, loading } = useApi<Trips>(me ? '/api/v1/me/trips' : null);
  const items: { icon: IconName; title: string; body: string; go: () => void }[] = [
    ...(data?.requests ?? []).map((r) => ({ icon: 'car' as IconName, title: 'Offers are coming in', body: `${r.title}, ${dayLabel(r.date)}. Tap to see them.`, go: () => router.push(`/ride/${r.id}`) })),
    ...(data?.upcoming ?? []).map((t) => ({ icon: (t.kind === 'hotel' ? 'bed' : t.kind === 'ticket' ? 'ticket' : t.kind === 'tour' ? 'tour' : 'car') as IconName, title: t.title, body: `${dayLabel(t.date)}${t.total != null ? ` · ${azn(t.total)}` : ''} · ${t.status.replace(/_/g, ' ')}`, go: () => router.push(t.kind === 'ticket' ? `/ticket/${t.id}` : t.kind === 'transfer' ? `/booking/${t.id}` : '/trips') })),
  ];
  return (
    <Screen header={<TopBar title="Notifications" />}>
      <Note>These will also reach you as push messages, and as SMS on the day of a service.</Note>
      {!me ? <Note action={{ label: 'Sign in', onPress: () => router.push('/sign-in') }}>Sign in to see news about your trips.</Note> : null}
      {loading ? <Loading /> : null}
      {me && data && !items.length ? <T size={15} color={C.muted}>Nothing new.</T> : null}
      <View>
        {items.map((n, i) => (
          <View key={i}>
            {i ? <Hair /> : null}
            <Pressable onPress={n.go} accessibilityRole="button" style={[s.row, { paddingVertical: 14, gap: 14, alignItems: 'flex-start' }]}>
              <View style={{ width: 44, height: 44, borderRadius: R.pill, backgroundColor: C.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={n.icon} size={22} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T size={17} w={600}>{n.title}</T>
                <T size={15} color={C.muted}>{n.body}</T>
              </View>
            </Pressable>
          </View>
        ))}
      </View>
      {items.length ? <Badge label="Up to date" tone="quiet" /> : null}
    </Screen>
  );
}
