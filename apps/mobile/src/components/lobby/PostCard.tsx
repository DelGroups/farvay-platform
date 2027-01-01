import { Image } from 'expo-image';
import { askName } from '@/components/lobby/askName';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { Badge, Icon, T, s } from '@/components/ui';
import { api } from '@/lib/api';
import { ago, count, type Post } from '@/lib/lobby';
import { C, R } from '@/lib/theme';
import { useSignedIn } from '@/lib/useSignedIn';

/**
 * One post, as on the approved Lobby feed: who and where, the photos (swipe), the words, then like, comment, save and
 * what the post carries (a trip plan to make your own, Chista to plan it, going too, tickets). Words are plain text.
 */
export function PostCard({ p, onMore, full }: { p: Post; onMore?: (p: Post) => void; full?: boolean }) {
  const signedIn = useSignedIn();
  const { width } = useWindowDimensions();
  const w = Math.min(width, 640);
  const [liked, setLiked] = useState(p.likedByMe);
  const [likes, setLikes] = useState(p.likes);
  const [saved, setSaved] = useState(p.savedByMe);
  const [at, setAt] = useState(0);
  const open = () => router.push({ pathname: '/lobby/post/[id]', params: { id: p.id } });

  async function like() {
    const on = !liked;
    setLiked(on);
    setLikes((n) => n + (on ? 1 : -1));
    try {
      const r = await api<{ liked: boolean; likes: number }>(`/api/v1/community/posts/${encodeURIComponent(p.id)}/like`, { method: on ? 'PUT' : 'DELETE' });
      setLikes(r.likes);
    } catch (e) {
      askName(e);
      setLiked(!on);
      setLikes((n) => n + (on ? -1 : 1));
    }
  }
  async function save() {
    const on = !saved;
    setSaved(on);
    await api(`/api/v1/community/posts/${encodeURIComponent(p.id)}/save`, { method: on ? 'PUT' : 'DELETE' }).catch((e) => {
      askName(e);
      setSaved(!on);
    });
  }

  const h = p.photos[0] ? Math.min(Math.round((w * p.photos[0].height) / Math.max(1, p.photos[0].width)), Math.round(w * 1.25)) : 0;
  return (
    <View style={{ gap: 10, paddingVertical: 14 }}>
      <View style={[s.row, { gap: 12, paddingHorizontal: 20 }]}>
        <Pressable onPress={() => router.push({ pathname: '/lobby/person/[handle]', params: { handle: p.author.handle } })} accessibilityRole="button" accessibilityLabel={`${p.author.name}, open profile`} style={[s.row, { gap: 12, flex: 1 }]}>
          <Avatar a={p.author} size={40} />
          <View style={{ flex: 1 }}>
            <T size={15} w={600}>{p.author.name}</T>
            <T size={13} color={C.muted}>{[p.place, ago(p.createdAt)].filter(Boolean).join(', ')}</T>
          </View>
        </Pressable>
        {onMore ? (
          <Pressable onPress={() => onMore(p)} accessibilityRole="button" accessibilityLabel="More: report, block" hitSlop={8} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="more" />
          </Pressable>
        ) : null}
      </View>
      {p.photos.length ? (
        <View>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onScroll={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / w))} scrollEventThrottle={32}>
            {p.photos.map((ph, i) => (
              <Pressable key={ph.url} onPress={full ? undefined : open} accessibilityRole={full ? 'image' : 'button'} accessibilityLabel={ph.alt || `Photo ${i + 1} of ${p.photos.length}`}>
                <Image source={{ uri: full ? ph.url : ph.smallUrl }} style={{ width: w, height: h, backgroundColor: C.sunk }} contentFit="cover" transition={150} />
              </Pressable>
            ))}
          </ScrollView>
          {p.booked ? (
            <View style={[s.row, { position: 'absolute', left: 12, top: 12, gap: 6, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: R.pill, paddingHorizontal: 12, height: 30 }]}>
              <Icon name="check" size={14} />
              <T size={13} w={600}>Booked with Ride2Room</T>
            </View>
          ) : null}
          {p.photos.length > 1 ? (
            <View style={{ position: 'absolute', right: 12, top: 12, backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: R.pill, paddingHorizontal: 10, height: 30, justifyContent: 'center' }}>
              <T size={13} w={600}>{`${at + 1} of ${p.photos.length}`}</T>
            </View>
          ) : null}
        </View>
      ) : null}
      <View style={[s.row, { paddingHorizontal: 12 }]}>
        <Pressable onPress={() => signedIn(like)} accessibilityRole="button" accessibilityLabel={liked ? 'Unlike' : 'Like'} accessibilityState={{ selected: liked }} style={[s.row, { height: 44, paddingHorizontal: 8, gap: 6 }]}>
          <Icon name="heart" color={liked ? C.bad : C.ink} fill={liked ? C.bad : 'none'} />
          <T size={15} w={600}>{String(likes)}</T>
        </Pressable>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`Comments, ${p.comments}`} style={[s.row, { height: 44, paddingHorizontal: 8, gap: 6 }]}>
          <Icon name="msg" />
          <T size={15} w={600}>{String(p.comments)}</T>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => signedIn(save)} accessibilityRole="button" accessibilityLabel={saved ? 'Saved. Tap to remove' : 'Save'} accessibilityState={{ selected: saved }} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="save" fill={saved ? C.ink : 'none'} />
        </Pressable>
      </View>
      {p.caption ? (
        <Pressable onPress={full ? undefined : open} disabled={full} style={{ paddingHorizontal: 20 }}>
          <T size={15} lines={full ? undefined : 4}>
            <T size={15} w={600}>{`${p.author.name} `}</T>
            {p.caption}
          </T>
        </Pressable>
      ) : null}
      {p.attach ? <AttachRow p={p} /> : null}
      {p.sample || p.audience !== 'everyone' ? (
        <View style={[s.row, { gap: 8, paddingHorizontal: 20 }]}>
          {p.sample ? <Badge label="Sample" tone="quiet" /> : null}
          {p.audience === 'followers' ? <Badge label="Followers only" tone="quiet" /> : p.audience === 'me' ? <Badge label="Only you" tone="quiet" /> : null}
        </View>
      ) : null}
      {!full && p.comments ? (
        <Pressable onPress={open} style={{ paddingHorizontal: 20 }}>
          <T size={13} color={C.muted}>{`See ${count(p.comments, 'comment')}`}</T>
        </Pressable>
      ) : null}
    </View>
  );
}

/** What a post carries: each opens a real flow in the app, never a dead end. */
function AttachRow({ p }: { p: Post }) {
  const a = p.attach!;
  const [title, note, label, go]: [string, string, string, () => void] =
    a.kind === 'plan'
      ? [a.title, `${count(a.people, 'person', 'people')}${a.perPerson ? ` · about ${a.perPerson} AZN each` : ''}`, 'Make this trip mine', () => router.push({ pathname: '/planner', params: { route: a.route } })]
      : a.kind === 'chista'
        ? [`A trip to ${a.dest}`, 'Chista asks three questions and makes a plan with prices.', 'Plan this with Chista', () => router.push({ pathname: '/chista', params: { ask: `Plan a trip to ${a.dest}` } })]
        : a.kind === 'share'
          ? [`Going to ${a.to}`, 'Share the car and everyone pays less.', 'I am going too', () => router.push({ pathname: '/planner', params: { route: a.to } })]
          : [a.name, `from ${a.from} AZN`, 'See tickets', () => router.push('/tickets')];
  return (
    <Pressable onPress={go} accessibilityRole="button" accessibilityLabel={`${label}: ${title}`} style={[s.soft, s.row, { marginHorizontal: 20, borderRadius: R.card, padding: 14, gap: 12 }]}>
      <Icon name={a.kind === 'plan' ? 'plan' : a.kind === 'chista' ? 'spark' : a.kind === 'share' ? 'users' : 'ticket'} />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15} w={600}>{title}</T>
        <T size={13} color={C.muted}>{note}</T>
        <T size={13} w={600} style={{ textDecorationLine: 'underline' }}>{label}</T>
      </View>
      <Icon name="chev" size={18} color={C.muted} />
    </Pressable>
  );
}
