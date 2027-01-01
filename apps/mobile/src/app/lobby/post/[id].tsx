import { router, useLocalSearchParams } from 'expo-router';
import { askName } from '@/components/lobby/askName';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { PostCard } from '@/components/lobby/PostCard';
import { PostMenu } from '@/components/lobby/PostMenu';
import { Field, Loading, MainButton, Note, Screen, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { ago, type Comment, type Page, type Post } from '@/lib/lobby';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

/** One post with its comments. Phone numbers, emails and links in a comment are removed before anyone sees it. */
export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const path = `/api/v1/community/posts/${encodeURIComponent(String(id))}`;
  const post = useApi<{ post: Post }>(path);
  const comments = useApi<Page<Comment>>(`${path}/comments`, 20_000);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [menu, setMenu] = useState<Post | null>(null);
  const key = useRef<{ text: string; key: string } | null>(null);
  const p = post.data?.post;

  async function send() {
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setErr(null);
    setNote(null);
    if (key.current?.text !== clean) key.current = { text: clean, key: uuid() };
    try {
      const r = await api<{ removed: boolean }>(`${path}/comments`, { method: 'POST', body: { text: clean }, idempotencyKey: key.current.key });
      key.current = null;
      setText('');
      if (r.removed) setNote('We took out a phone number, email or link. Share those only in a private message once someone accepts it.');
      await comments.reload();
    } catch (e) {
      if (!askName(e)) setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      header={<TopBar title="Post" />}
      pad={0}
      gap={0}
      footer={p ? (me && !me.guest ? <MainButton label="Comment" disabled={!text.trim()} busy={busy} onPress={send} /> : <MainButton label="Sign in to comment" onPress={() => signedIn(() => {})} />) : null}
    >
      {post.loading && !p ? <Loading /> : null}
      {post.error && !p ? <View style={{ padding: 20 }}><Note tone="bad">{post.error.status === 404 ? 'This post is gone or not shared with you.' : post.error.message}</Note></View> : null}
      {p ? (
        <>
          <PostCard p={p} full onMore={setMenu} />
          <View style={[s.hair, { marginHorizontal: 20 }]} />
          <View style={{ padding: 20, gap: 16 }}>
            <T size={17} w={600} a11y="header">Comments</T>
            {comments.data && !comments.data.items.length ? <T size={15} color={C.muted}>No comments yet.</T> : null}
            {(comments.data?.items ?? []).map((c) => (
              <View key={c.id} style={[s.row, { gap: 12, alignItems: 'flex-start', opacity: c.hidden ? 0.5 : 1 }]}>
                <Pressable onPress={() => router.push({ pathname: '/lobby/person/[handle]', params: { handle: c.author.handle } })} accessibilityRole="button" accessibilityLabel={`${c.author.name}, open profile`}>
                  <Avatar a={c.author} size={34} />
                </Pressable>
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={15}>
                    <T size={15} w={600}>{`${c.author.name} `}</T>
                    {c.hidden ? 'Hidden while our team looks at a report.' : c.text}
                  </T>
                  <T size={13} color={C.muted}>{ago(c.createdAt)}</T>
                </View>
              </View>
            ))}
            {me && !me.guest ? <Field label="Your comment" icon="msg" value={text} onChangeText={setText} placeholder="Say something kind and useful" multiline maxLength={500} /> : null}
            {note ? <Note>{note}</Note> : null}
            {err ? <Note tone="bad">{err}</Note> : null}
          </View>
        </>
      ) : null}
      <PostMenu post={menu} onClose={() => setMenu(null)} onGone={() => router.back()} />
    </Screen>
  );
}
