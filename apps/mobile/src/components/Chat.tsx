import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { Chip, Icon, Note, T, s } from '@/components/ui';
import { api, ApiError, uuid } from '@/lib/api';
import { bakuTime } from '@/lib/format';
import { C, F, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

export type ChatMessage = { id: string; from: 'traveller' | 'driver'; text: string; at: string; lang?: string | null };
type ChatAnswer = { messages: ChatMessage[]; you: 'traveller' | 'driver'; open: boolean };

const WORDS: Record<string, string> = {
  chat_closed: 'The chat opens once the ride is paid and closes 2 hours after the ride.',
  too_many_messages: 'That is a lot of messages at once. Wait a few minutes, then write again.',
};

/**
 * The ride chat (design "Chat"), the same for traveller and driver: GET/POST /api/v1/bookings/{id}/messages, read again
 * every 5 seconds while open. Messages are shown as plain text (React Native never renders markup) and are never
 * instructions to anyone. Phone numbers are not shown by the app; this is how they reach each other.
 */
export function ChatThread({ bookingId, quick, other }: { bookingId: string; quick: string[]; other: string }) {
  const path = `/api/v1/bookings/${encodeURIComponent(bookingId)}/messages`;
  const { data, error, loading, reload } = useApi<ChatAnswer>(path, 5_000);
  const [text, setText] = useState('');
  // One Idempotency-Key per draft: a retry after a lost answer never posts the message twice.
  const draftKey = useRef<{ text: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const count = data?.messages.length ?? 0;

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [count]);

  async function send(words: string) {
    const clean = words.trim().slice(0, 500);
    if (!clean || busy) return;
    setBusy(true);
    setErr(null);
    try {
      if (draftKey.current?.text !== clean) draftKey.current = { text: clean, key: uuid() };
      await api(path, { method: 'POST', body: { text: clean }, idempotencyKey: draftKey.current.key });
      draftKey.current = null;
      setText('');
      await reload();
    } catch (e) {
      const a = e as ApiError;
      setErr(WORDS[a.code] ?? a.message);
    } finally {
      setBusy(false);
    }
  }

  const open = data?.open ?? false;
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, gap: 10 }} accessibilityLabel="Messages">
        {loading && !data ? <Note>Loading…</Note> : null}
        {error && !data ? <Note tone="bad">{error.status === 0 ? 'No internet. Messages come back when you are online.' : error.message}</Note> : null}
        {data && !count ? <T size={15} color={C.muted} center>{`No messages yet. Write to ${other} here.`}</T> : null}
        {data?.messages.map((m) => {
          const mine = m.from === data.you;
          return (
            <View key={m.id} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 2 }} accessible accessibilityLabel={`${mine ? 'You' : other}, ${bakuTime(m.at)}: ${m.text}`}>
              <View style={{ backgroundColor: mine ? C.ink : C.sunk, borderRadius: 18, borderBottomRightRadius: mine ? 6 : 18, borderBottomLeftRadius: mine ? 18 : 6, paddingHorizontal: 14, paddingVertical: 10 }}>
                <T size={15} color={mine ? C.white : C.ink}>{m.text}</T>
              </View>
              <T size={11} color={C.muted} style={{ alignSelf: mine ? 'flex-end' : 'flex-start' }}>{bakuTime(m.at)}</T>
            </View>
          );
        })}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingBottom: 16, paddingTop: 8, gap: 10, borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.white }}>
        {err ? <Note tone="bad">{err}</Note> : null}
        {data && !open ? <Note>{WORDS.chat_closed}</Note> : null}
        {open ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {quick.map((q) => <Chip key={q} label={q} onPress={() => send(q)} />)}
            </ScrollView>
            <View style={[s.row, { gap: 10 }]}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Write in your language"
                placeholderTextColor={C.muted}
                maxLength={500}
                multiline
                accessibilityLabel="Your message"
                style={{ flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: C.sunk, borderRadius: R.pill, paddingHorizontal: 18, paddingVertical: 13, fontFamily: F.regular, fontSize: 15, color: C.ink }}
              />
              <Pressable
                onPress={() => send(text)}
                disabled={busy || !text.trim()}
                accessibilityRole="button"
                accessibilityLabel="Send"
                style={{ width: 48, height: 48, borderRadius: R.pill, backgroundColor: text.trim() ? C.ink : C.line, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="send" size={20} color={C.white} />
              </Pressable>
            </View>
          </>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}
