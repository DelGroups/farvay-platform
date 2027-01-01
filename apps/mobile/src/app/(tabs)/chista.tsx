import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Hair, Icon, SoftButton, T, s } from '@/components/ui';
import { api } from '@/lib/api';
import { C, F, R, SOFT } from '@/lib/theme';
import type { Reading } from '@/lib/types';

type Msg = { who: 'me' | 'chista'; text: string; reading?: Reading };
const SVC: Record<string, string> = { transfer: 'Ride', hotel: 'Hotel', ticket: 'Tickets', tour: 'Tour' };

/**
 * Chista reads what the traveller writes into a draft (POST /api/v1/assistant/read, ADR 0022). She never books or pays:
 * the draft only opens the right screen, where the traveller taps themselves. Her words are shown as plain text.
 */
export default function Chista() {
  const [msgs, setMsgs] = useState<Msg[]>([{ who: 'chista', text: 'Hello, I am Chista. Tell me what you need in Baku, in one sentence: a ride, a hotel or tickets. For example: "Car from the airport to Old City tomorrow at 14:30, 2 people".' }]);
  const { ask } = useLocalSearchParams<{ ask?: string }>();
  const [text, setText] = useState(typeof ask === 'string' ? ask.slice(0, 300) : '');
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setText('');
    setMsgs((m) => [...m, { who: 'me', text: t }]);
    setBusy(true);
    try {
      const r = await api<{ reading: Reading; sentence: string }>('/api/v1/assistant/read', { method: 'POST', body: { text: t.slice(0, 300) } });
      const known = r.reading.svc && SVC[r.reading.svc];
      setMsgs((m) => [...m, { who: 'chista', text: known ? 'Here is what I understood. Check it, then tap to go on:' : 'I did not catch that. Try naming a ride, a hotel or a place to visit, with a day.', reading: known ? r.reading : undefined }]);
    } catch (e) {
      setMsgs((m) => [...m, { who: 'chista', text: (e as Error).message }]);
    } finally {
      setBusy(false);
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    }
  }

  function go(r: Reading) {
    if (r.svc === 'transfer') router.push({ pathname: '/ride', params: { from: r.from ?? '', to: r.to ?? '', date: r.date ?? '', time: r.time ?? '', people: String(r.people ?? 1) } });
    else if (r.svc === 'hotel') router.push('/hotels');
    else if (r.svc === 'tour') router.push('/tours');
    else router.push('/tickets');
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.white }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[s.row, { paddingHorizontal: 20, paddingVertical: 12, gap: 12 }]}>
          <View style={{ width: 44, height: 44, borderRadius: R.pill, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="spark" size={22} color={C.white} />
          </View>
          <View>
            <T size={20} w={600} a11y="header">Chista</T>
            <T size={13} color={C.muted}>Your travel assistant</T>
          </View>
        </View>
        <ScrollView ref={scroll} contentContainerStyle={{ padding: 20, gap: 12 }} keyboardShouldPersistTaps="handled">
          {msgs.map((m, i) => (
            <View key={i} style={{ alignSelf: m.who === 'me' ? 'flex-end' : 'flex-start', maxWidth: '86%', gap: 10 }}>
              <View style={{ backgroundColor: m.who === 'me' ? C.ink : C.sunk, borderRadius: R.card, paddingHorizontal: 16, paddingVertical: 12 }}>
                <T size={17} color={m.who === 'me' ? C.white : C.ink}>{m.text}</T>
              </View>
              {m.reading ? (
                <View style={{ backgroundColor: C.white, borderRadius: R.card, boxShadow: SOFT, padding: 16, gap: 4, minWidth: 280 }}>
                  <T size={17} w={600}>{[SVC[m.reading.svc ?? ''], m.reading.from && m.reading.to ? `${m.reading.from} to ${m.reading.to}` : (m.reading.place ?? m.reading.to)].filter(Boolean).join(': ')}</T>
                  {(
                    [
                      ['When', [m.reading.date, m.reading.time].filter(Boolean).join(', ')],
                      ['People', m.reading.people ? String(m.reading.people) : ''],
                    ] as const
                  )
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <View key={k}>
                        <Hair />
                        <View style={[s.row, { justifyContent: 'space-between', minHeight: 40 }]}>
                          <T size={15} color={C.muted}>{k}</T>
                          <T size={15} w={600}>{v}</T>
                        </View>
                      </View>
                    ))}
                  <SoftButton primary label={m.reading.svc === 'transfer' ? 'Check and get offers' : 'Open'} onPress={() => go(m.reading!)} style={{ marginTop: 8 }} />
                </View>
              ) : null}
            </View>
          ))}
          <T size={13} color={C.muted} center>I never book or pay without your tap.</T>
        </ScrollView>
        <View style={[s.row, { margin: 16, marginBottom: 12, height: 56, borderRadius: R.pill, backgroundColor: C.white, boxShadow: SOFT, paddingLeft: 18, paddingRight: 6, gap: 8 }]}>
          <TextInput value={text} onChangeText={setText} onSubmitEditing={send} returnKeyType="send" placeholder="Ask or tell me anything" placeholderTextColor={C.muted} accessibilityLabel="Message to Chista" maxLength={300} style={{ flex: 1, fontFamily: F.regular, fontSize: 17, color: C.ink }} />
          <Pressable onPress={send} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Send" style={{ width: 44, height: 44, borderRadius: R.pill, backgroundColor: text.trim() ? C.ink : C.sunk, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="send" size={20} color={text.trim() ? C.white : C.muted} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
