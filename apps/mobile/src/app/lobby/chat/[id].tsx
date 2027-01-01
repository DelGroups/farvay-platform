import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { askName } from '@/components/lobby/askName';
import { Avatar } from '@/components/lobby/Avatar';
import { Icon, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api, ApiError, uuid } from '@/lib/api';
import { bakuTime } from '@/lib/format';
import { addMessages, type LobbyChat, type LobbyMessage } from '@/lib/lobby';
import { C, F, R } from '@/lib/theme';

const WORDS: Record<string, string> = {
  wait_for_accept: 'Wait until they accept your request before writing more.',
  too_many_messages: 'You have written a lot today. Try again tomorrow.',
};

/**
 * One Lobby conversation. `id` is a conversation, or "new" with `to` (a handle) for a first message. New messages are
 * read every 4 seconds with ?after=. Until a request is accepted the server takes phone numbers, emails and links out.
 */
export default function LobbyChatScreen() {
  const { id, to } = useLocalSearchParams<{ id: string; to?: string }>();
  const [tid, setTid] = useState(id === 'new' ? null : String(id));
  const [chat, setChat] = useState<Omit<LobbyChat, 'messages'> | null>(null);
  const [msgs, setMsgs] = useState<LobbyMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const draft = useRef<{ text: string; key: string } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const last = msgs[msgs.length - 1]?.id;
  const lastRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    lastRef.current = last;
  }, [last]);

  useEffect(() => {
    if (!tid) return;
    let on = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let quietSince = Date.now();
    const path = `/api/v1/community/threads/${encodeURIComponent(tid)}`;
    // Every 4 s while open; every 15 s after 3 quiet minutes; paused while the app is in the background; stops if gone.
    const next = () => {
      if (on && AppState.currentState === 'active') timer = setTimeout(read, Date.now() - quietSince > 180_000 ? 15_000 : 4_000);
    };
    async function read() {
      try {
        const after = lastRef.current;
        const r = await api<LobbyChat>(after ? `${path}?after=${encodeURIComponent(after)}` : path);
        if (!on) return;
        if (r.messages.some((m) => !m.mine) || !after) quietSince = Date.now();
        setChat({ id: r.id, state: r.state, with: r.with });
        setMsgs((m) => addMessages(m, r.messages));
      } catch (e) {
        if (on && e instanceof ApiError && e.status === 404) {
          setErr('This conversation is gone.');
          on = false;
        }
      }
      next();
    }
    const sub = AppState.addEventListener('change', (st) => {
      clearTimeout(timer);
      if (st === 'active' && on) read();
    });
    read();
    return () => {
      on = false;
      clearTimeout(timer);
      sub.remove();
    };
  }, [tid]);
  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [last]);

  async function send() {
    const clean = text.trim().slice(0, 500);
    if (!clean || busy) return;
    setBusy(true);
    setErr(null);
    setNote(null);
    if (draft.current?.text !== clean) draft.current = { text: clean, key: uuid() };
    try {
      const r: { message: LobbyMessage; removed: boolean; thread?: { id: string } } = tid
        ? await api<{ message: LobbyMessage; removed: boolean }>(`/api/v1/community/threads/${encodeURIComponent(tid)}/messages`, { method: 'POST', body: { text: clean }, idempotencyKey: draft.current.key })
        : await api<{ thread: { id: string }; message: LobbyMessage; removed: boolean }>('/api/v1/community/threads', { method: 'POST', body: { to: String(to ?? ''), text: clean }, idempotencyKey: draft.current.key });
      draft.current = null;
      setText('');
      setMsgs((m) => addMessages(m, [r.message]));
      if (r.thread && !tid) setTid(r.thread.id);
      if (chat?.state === 'request') setChat({ ...chat, state: 'open' });
      if (r.removed) setNote('We took out a phone number, email or link. They come through once your request is accepted.');
    } catch (e) {
      const a = e as ApiError;
      if (!askName(e)) setErr(WORDS[a.code] ?? a.message);
    } finally {
      setBusy(false);
    }
  }
  async function answer(yes: boolean) {
    if (!tid) return;
    setBusy(true);
    try {
      if (yes) {
        await api(`/api/v1/community/threads/${encodeURIComponent(tid)}/accept`, { method: 'POST' });
        if (chat) setChat({ ...chat, state: 'open' });
      } else {
        await api(`/api/v1/community/threads/${encodeURIComponent(tid)}`, { method: 'DELETE' });
        router.back();
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const who = chat?.with.name ?? (to ? `@${to}` : 'Traveller');
  return (
    <Screen
      scroll={false}
      pad={0}
      gap={0}
      header={
      <TopBar
        title={who}
        right={
          chat ? (
            <Pressable onPress={() => router.push({ pathname: '/lobby/person/[handle]', params: { handle: chat.with.handle } })} accessibilityRole="button" accessibilityLabel={`${who}, open profile`}>
              <Avatar a={chat.with} size={36} />
            </Pressable>
          ) : undefined
        }
      />
      }
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, gap: 10 }} accessibilityLabel="Messages">
          {chat?.state === 'sent' ? <Note>{`${who} does not follow you, so this is a request. You can send up to 3 messages until they accept.`}</Note> : null}
          {!tid ? <Note>{`${who} may not follow you: your first message goes as a request. Phone numbers, emails and links are taken out until they accept.`}</Note> : null}
          {msgs.map((m) => (
            <View key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 2 }} accessible accessibilityLabel={`${m.mine ? 'You' : who}, ${bakuTime(m.createdAt)}: ${m.text}`}>
              {m.post ? (
                <Pressable onPress={() => router.push({ pathname: '/lobby/post/[id]', params: { id: m.post!.id } })} accessibilityRole="button" accessibilityLabel={`Post by ${m.post.author.name}: ${m.post.caption}`} style={[s.soft, { borderRadius: 16, padding: 12, gap: 4 }]}>
                  <T size={13} w={600}>{m.post.author.name}</T>
                  <T size={13} lines={3}>{m.post.caption}</T>
                </Pressable>
              ) : null}
              {m.text ? (
                <View style={{ backgroundColor: m.mine ? C.ink : C.sunk, borderRadius: 18, borderBottomRightRadius: m.mine ? 6 : 18, borderBottomLeftRadius: m.mine ? 18 : 6, paddingHorizontal: 14, paddingVertical: 10 }}>
                  <T size={15} color={m.mine ? C.white : C.ink}>{m.text}</T>
                </View>
              ) : null}
              <T size={11} color={C.muted} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start' }}>{bakuTime(m.createdAt)}</T>
            </View>
          ))}
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingBottom: 16, paddingTop: 8, gap: 10, borderTopWidth: 1, borderTopColor: C.line }}>
          {note ? <Note>{note}</Note> : null}
          {err ? <Note tone="bad">{err}</Note> : null}
          {chat?.state === 'request' ? (
            <>
              <T size={13} color={C.muted}>{`${who} wants to write to you. They won’t know you read this until you answer.`}</T>
              <View style={[s.row, { gap: 10 }]}>
                <View style={{ flex: 1 }}><SoftButton label="Delete" icon="close" onPress={() => answer(false)} /></View>
                <View style={{ flex: 1 }}><SoftButton label="Accept" icon="check" primary onPress={() => answer(true)} /></View>
              </View>
            </>
          ) : null}
          {chat?.state !== 'request' ? (
            <View style={[s.row, { gap: 10 }]}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Write a message"
                placeholderTextColor={C.muted}
                maxLength={500}
                multiline
                accessibilityLabel="Your message"
                style={{ flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: C.sunk, borderRadius: R.pill, paddingHorizontal: 18, paddingVertical: 13, fontFamily: F.regular, fontSize: 15, color: C.ink }}
              />
              <Pressable onPress={send} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel="Send" style={{ width: 48, height: 48, borderRadius: R.pill, backgroundColor: text.trim() ? C.ink : C.line, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="send" size={20} color={C.white} />
              </Pressable>
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
