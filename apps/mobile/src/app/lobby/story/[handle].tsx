import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { Icon, Loading, T, s } from '@/components/ui';
import { ago, type Page, type StoryGroup } from '@/lib/lobby';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/** A person's 24-hour stories, one after another (tap right for the next, left for the one before). */
export default function StoryScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const { data } = useApi<Page<StoryGroup>>('/api/v1/community/stories');
  const groups = data?.items ?? [];
  const gi = groups.findIndex((g) => g.author.handle === handle);
  const g = groups[gi];
  const [i, setI] = useState(0);
  const st = g?.stories[i];

  function step(d: number) {
    if (!g) return;
    const n = i + d;
    if (n >= 0 && n < g.stories.length) return setI(n);
    const next = groups[gi + (d > 0 ? 1 : -1)];
    if (next) router.replace({ pathname: '/lobby/story/[handle]', params: { handle: next.author.handle } });
    else router.back();
  }
  useEffect(() => {
    if (!st) return;
    const t = setTimeout(() => step(1), 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st?.id]);

  return (
    <View style={{ flex: 1, backgroundColor: '#05070D' }}>
      {!g ? <Loading /> : null}
      {st?.photos[0] ? <Image source={{ uri: st.photos[0].url }} style={{ position: 'absolute', inset: 0 }} contentFit="contain" accessibilityLabel={st.photos[0].alt || st.caption || 'Story'} /> : null}
      {g && st ? (
        <>
          <View style={{ position: 'absolute', top: 52, left: 12, right: 12, gap: 10 }}>
            <View style={[s.row, { gap: 4 }]}>
              {g.stories.map((x, k) => (
                <View key={x.id} style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: k <= i ? C.white : 'rgba(255,255,255,0.35)' }} />
              ))}
            </View>
            <View style={[s.row, { gap: 10 }]}>
              <Avatar a={g.author} size={36} />
              <View style={{ flex: 1 }}>
                <T size={15} w={600} color={C.white}>{g.author.name}</T>
                <T size={13} color="rgba(255,255,255,0.8)">{[st.place, ago(st.createdAt)].filter(Boolean).join(', ')}</T>
              </View>
              <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="close" color={C.white} />
              </Pressable>
            </View>
          </View>
          <View style={[s.row, { position: 'absolute', top: 140, bottom: 120, left: 0, right: 0 }]}>
            <Pressable style={{ flex: 1, height: '100%' }} onPress={() => step(-1)} accessibilityRole="button" accessibilityLabel="Previous" />
            <Pressable style={{ flex: 2, height: '100%' }} onPress={() => step(1)} accessibilityRole="button" accessibilityLabel="Next" />
          </View>
          {st.caption ? (
            <View style={{ position: 'absolute', left: 20, right: 20, bottom: 48, backgroundColor: 'rgba(11,27,63,0.55)', borderRadius: 16, padding: 14 }}>
              <T size={15} color={C.white}>{st.caption}</T>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
