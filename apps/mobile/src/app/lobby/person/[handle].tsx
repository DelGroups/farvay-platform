import { Image } from 'expo-image';
import { askName } from '@/components/lobby/askName';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { Badge, Loading, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { count, type Page, type Person, type Post } from '@/lib/lobby';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

/** A traveller's public profile: first name and one letter, home, languages, a few words, and their posts in a grid. */
export default function PersonScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const signedIn = useSignedIn();
  const { width } = useWindowDimensions();
  const h = encodeURIComponent(String(handle));
  const person = useApi<{ person: Person }>(`/api/v1/community/people/${h}`);
  const posts = useApi<Page<Post>>(`/api/v1/community/posts?author=${h}&limit=30`);
  const [follow, setFollow] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const p = person.data?.person;
  const on = follow ?? p?.followedByMe ?? false;
  const tile = Math.floor((Math.min(width, 640) - 40 - 8) / 3);

  async function toggle() {
    setBusy(true);
    try {
      await api(`/api/v1/community/people/${h}/follow`, { method: on ? 'DELETE' : 'PUT' });
      setFollow(!on);
      person.reload();
    } catch (e) {
      askName(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title={p?.name ?? 'Traveller'} />} gap={16}>
      {person.loading && !p ? <Loading /> : null}
      {person.error && !p ? <Note tone="bad">{person.error.status === 404 ? 'This profile is not available.' : person.error.message}</Note> : null}
      {p ? (
        <>
          <View style={[s.row, { gap: 16 }]}>
            <Avatar a={{ ...p, avatarUrl: null }} size={76} />
            <View style={{ flex: 1, gap: 4 }}>
              <T size={24} w={700}>{p.name}</T>
              <T size={13} color={C.muted}>{`${count(p.followers, 'follower')} · ${p.following} following`}</T>
              <View style={[s.row, { gap: 6, flexWrap: 'wrap' }]}>
                {p.idChecked ? <Badge label="Identity checked" icon="check" /> : null}
                {p.sample ? <Badge label="Sample" tone="quiet" /> : null}
              </View>
            </View>
          </View>
          {p.about ? <T size={15}>{p.about}</T> : null}
          {p.home || p.languages ? <T size={13} color={C.muted}>{[p.home ? `Lives in ${p.home}` : null, p.languages ? `Speaks ${p.languages}` : null].filter(Boolean).join(' · ')}</T> : null}
          {p.me ? null : (
            <View style={[s.row, { gap: 10 }]}>
              <View style={{ flex: 1 }}><SoftButton label={busy ? '…' : on ? 'Following' : 'Follow'} primary={!on} icon={on ? 'check' : 'plus'} onPress={() => signedIn(toggle)} /></View>
              <View style={{ flex: 1 }}><SoftButton label="Message" icon="msg" onPress={() => signedIn(() => router.push({ pathname: '/lobby/chat/[id]', params: { id: 'new', to: p.handle } }))} /></View>
            </View>
          )}
          <T size={17} w={600} a11y="header">Posts</T>
          {posts.data && !posts.data.items.length ? <T size={15} color={C.muted}>No posts yet.</T> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {(posts.data?.items ?? []).map((x) => (
              <Pressable key={x.id} onPress={() => router.push({ pathname: '/lobby/post/[id]', params: { id: x.id } })} accessibilityRole="button" accessibilityLabel={`${x.place ?? 'Post'}: ${x.caption.slice(0, 60)}`} style={{ width: tile, height: tile, backgroundColor: C.sunk, borderRadius: 8, overflow: 'hidden', justifyContent: 'center' }}>
                {x.photos[0] ? <Image source={{ uri: x.photos[0].smallUrl }} style={{ width: tile, height: tile }} contentFit="cover" /> : <T size={13} style={{ padding: 8 }} lines={5}>{x.caption}</T>}
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}
