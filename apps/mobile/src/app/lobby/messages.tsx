import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { Loading, Note, Screen, T, TopBar, s } from '@/components/ui';
import { ago, type LobbyThread, type Page } from '@/lib/lobby';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

/** Your Lobby conversations. Someone who does not follow you writes a request first: you accept, delete or report it. */
export default function Messages() {
  const signedIn = useSignedIn();
  const { data, error, loading } = useApi<Page<LobbyThread>>('/api/v1/community/threads', 15_000);
  const list = data?.items ?? [];
  const requests = list.filter((t) => t.state === 'request');
  const rest = list.filter((t) => t.state !== 'request');

  const row = (t: LobbyThread) => (
    <Pressable key={t.id} onPress={() => router.push({ pathname: '/lobby/chat/[id]', params: { id: t.id } })} accessibilityRole="button" accessibilityLabel={`${t.with.name}${t.unread ? `, ${t.unread} new` : ''}`} style={[s.row, { gap: 14, paddingVertical: 10 }]}>
      <Avatar a={t.with} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <T size={15} w={t.unread ? 700 : 600}>{t.with.name}</T>
        <T size={13} color={t.unread ? C.ink : C.muted} lines={1}>
          {t.state === 'sent' ? 'Request sent. They have not accepted yet.' : t.last ? `${t.last.mine ? 'You: ' : ''}${t.last.text || (t.last.post ? 'Shared a post' : '')}` : ''}
        </T>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <T size={12} color={C.muted}>{ago(t.lastAt)}</T>
        {t.unread ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.bad, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T size={12} w={700} color={C.white}>{String(t.unread)}</T></View> : null}
      </View>
    </Pressable>
  );

  return (
    <Screen header={<TopBar title="Messages" />} gap={8}>
      {loading && !data ? <Loading /> : null}
      {error?.status === 401 ? <Note action={{ label: 'Sign in', onPress: () => signedIn(() => {}) }}>Sign in with your email to write to other travellers.</Note> : error && !data ? <Note tone="bad">{error.message}</Note> : null}
      {requests.length ? (
        <>
          <T size={17} w={600} a11y="header">{`Requests (${requests.length})`}</T>
          <T size={13} color={C.muted}>From people you don’t follow. They don’t know you have read it until you answer.</T>
          {requests.map(row)}
        </>
      ) : null}
      {rest.length ? <T size={17} w={600} a11y="header" style={{ marginTop: requests.length ? 12 : 0 }}>Chats</T> : null}
      {rest.map(row)}
      {data && !list.length ? <T size={15} color={C.muted}>No messages yet. Open someone’s profile and tap Message.</T> : null}
    </Screen>
  );
}
