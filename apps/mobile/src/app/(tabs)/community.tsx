import { LOBBY_CREDIT, LobbyStage } from '@/components/lobby/LobbyStage';
import { SharingTab } from '@/components/lobby/SharingTab';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { PostCard } from '@/components/lobby/PostCard';
import { PostMenu } from '@/components/lobby/PostMenu';
import { Chip, Icon, Loading, Note, Screen, SoftButton, T, s } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { LOBBY_PLACES, mergePage, unreadThreads, type LobbyThread, type Page, type Post, type StoryGroup } from '@/lib/lobby';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

type Tab = 'feed' | 'discover' | 'sharing';

/**
 * Lobby (approved look, Del 2027-01-01): the photo stage with the big word, one panel with the tabs and New post,
 * then the feed with the stories row, or Discover by place. Everyone can read; posting, liking and following need
 * an email sign-in. Post words and names are plain text.
 */
export default function Lobby() {
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const [tab, setTab] = useState<Tab>('feed');
  const [following, setFollowing] = useState(false);
  const [place, setPlace] = useState<string>(LOBBY_PLACES[0]!);
  const [items, setItems] = useState<Post[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [menu, setMenu] = useState<Post | null>(null);
  const stories = useApi<Page<StoryGroup>>('/api/v1/community/stories', 60_000);
  const threads = useApi<Page<LobbyThread>>(me && !me.guest ? '/api/v1/community/threads' : null, 30_000);
  const unread = unreadThreads(threads.data?.items ?? []);
  const base = tab === 'feed' ? `/api/v1/community/feed?limit=10${following ? '&following=1' : ''}` : `/api/v1/community/posts?limit=10&place=${encodeURIComponent(place)}`;
  const ask = useRef(0);

  const load = useCallback(
    async (cursor: string | null) => {
      const n = ++ask.current;
      setLoading(true);
      setErr(null);
      try {
        const r = await api<Page<Post>>(`${base}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        if (n !== ask.current) return;
        setItems((have) => (cursor ? mergePage(have, r.items) : r.items));
        setNext(r.nextCursor);
      } catch (e) {
        if (n === ask.current) setErr((e as Error).message);
      } finally {
        if (n === ask.current) setLoading(false);
      }
    },
    [base],
  );
  useEffect(() => {
    if (tab === 'sharing') return;
    const t = setTimeout(() => load(null), 0);
    return () => clearTimeout(t);
  }, [load, me?.id, tab]);

  const drop = (id: string) => setItems((l) => l.filter((x) => x.id !== id));

  return (
    <Screen pad={0} gap={0}>
      <LobbyStage />
      <View style={{ marginTop: -26, borderTopLeftRadius: R.panel, borderTopRightRadius: R.panel, backgroundColor: C.white, paddingTop: 14 }}>
        <View style={[s.row, { paddingHorizontal: 16, gap: 10 }]}>
          <View style={[s.row, { flex: 1, backgroundColor: C.sunk, borderRadius: R.pill, padding: 4 }]}>
            {([['feed', 'Feed'], ['discover', 'Discover'], ['sharing', 'Trip sharing']] as [Tab, string][]).map(([id, label]) => (
              <Pressable key={id} onPress={() => setTab(id)} accessibilityRole="tab" accessibilityState={{ selected: tab === id }} style={[{ flex: 1, height: 40, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' }, tab === id ? s.soft : null]}>
                <T size={14} w={tab === id ? 600 : 500} color={tab === id ? C.ink : C.muted} lines={1}>{label}</T>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => signedIn(() => router.push('/lobby/messages'))} accessibilityRole="button" accessibilityLabel={unread ? `Messages, ${unread} new` : 'Messages'} style={[s.soft, { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }]}>
            <Icon name="msg" />
            {unread ? (
              <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: C.bad, borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
                <T size={11} w={700} color={C.white}>{unread > 9 ? '9+' : String(unread)}</T>
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => signedIn(() => router.push('/lobby/new'))} accessibilityRole="button" accessibilityLabel="New post" style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" color={C.white} />
          </Pressable>
        </View>

        {tab === 'feed' ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 16, gap: 14 }}>
              <Pressable onPress={() => signedIn(() => router.push({ pathname: '/lobby/new', params: { kind: 'story' } }))} accessibilityRole="button" accessibilityLabel="Add your story" style={{ alignItems: 'center', gap: 6, width: 72 }}>
                <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="plus" />
                </View>
                <T size={13} lines={1}>Your story</T>
              </Pressable>
              {(stories.data?.items ?? []).map((g) => (
                <Pressable key={g.author.handle} onPress={() => router.push({ pathname: '/lobby/story/[handle]', params: { handle: g.author.handle } })} accessibilityRole="button" accessibilityLabel={`${g.author.name}'s story`} style={{ alignItems: 'center', gap: 6, width: 72 }}>
                  <Avatar a={g.author} size={64} ring />
                  <T size={13} lines={1}>{g.author.name.split(' ')[0]}</T>
                </Pressable>
              ))}
            </ScrollView>
            {me && !me.guest ? (
              <View style={[s.row, { gap: 8, paddingHorizontal: 16, paddingBottom: 4 }]}>
                <Chip label="Everyone" on={!following} onPress={() => setFollowing(false)} />
                <Chip label="People I follow" on={following} onPress={() => setFollowing(true)} />
              </View>
            ) : null}
          </>
        ) : tab === 'discover' ? (
          <View style={{ paddingVertical: 16, gap: 10 }}>
            <T size={15} color={C.muted} style={{ paddingHorizontal: 20 }}>Posts from one place, newest first.</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
              {LOBBY_PLACES.map((p) => (
                <Chip key={p} label={p} on={place === p} onPress={() => setPlace(p)} />
              ))}
            </ScrollView>
          </View>
        ) : (
          <SharingTab signedInNow={Boolean(me && !me.guest)} />
        )}

        {tab !== 'sharing' ? (
          <>
        {loading && !items.length ? <Loading /> : null}
        {err && !items.length ? <View style={{ padding: 20 }}><Note tone="bad" action={{ label: 'Try again', onPress: () => load(null) }}>{err}</Note></View> : null}
        {!loading && !err && !items.length ? (
          <View style={{ padding: 20 }}>
            <Note>{tab === 'feed' && following ? 'Nothing yet from people you follow. Follow travellers from their posts.' : 'No posts here yet. Be the first: tap the plus.'}</Note>
          </View>
        ) : null}
        {items.map((p, i) => (
          <View key={p.id}>
            {i ? <View style={[s.hair, { marginHorizontal: 20 }]} /> : null}
            <PostCard p={p} onMore={setMenu} />
          </View>
        ))}
        {next ? (
          <View style={{ padding: 20 }}>
            <SoftButton label={loading ? 'Loading…' : 'Show more'} onPress={() => load(next)} />
          </View>
        ) : null}
          </>
        ) : null}
        <T size={13} color={C.muted} style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 }}>{LOBBY_CREDIT}</T>
      </View>
      <PostMenu post={menu} onClose={() => setMenu(null)} onGone={drop} />
    </Screen>
  );
}
