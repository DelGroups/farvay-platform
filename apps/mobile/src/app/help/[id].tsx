import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Badge, Field, Loading, MainButton, Note, Screen, T, TopBar } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { bakuWhen } from '@/lib/format';
import { FALLBACK_REASONS, whyText, type Case } from '@/lib/support';
import { C, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/** One problem report: the messages between you and our team, and a reply while it is open. Texts are plain text. */
export default function CaseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/api/v1/support/cases/${encodeURIComponent(String(id))}`;
  const { data, error, loading, reload } = useApi<{ case: Case }>(path, 15000);
  const c = data?.case;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef<{ text: string; key: string } | null>(null);

  async function reply() {
    const clean = text.trim();
    if (clean.length < 5) return setErr('Tell us in a few words.');
    setBusy(true);
    setErr(null);
    if (key.current?.text !== clean) key.current = { text: clean, key: uuid() };
    try {
      await api(`${path}/messages`, { method: 'POST', body: { text: clean }, idempotencyKey: key.current.key });
      key.current = null;
      setText('');
      await reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Your report" right={c ? <Badge label={c.status === 'open' ? 'Open' : 'Closed'} tone={c.status === 'open' ? 'gold' : 'quiet'} /> : undefined} />} gap={12} footer={c?.status === 'open' ? <MainButton label="Send" busy={busy} onPress={reply} /> : null}>
      {loading && !c ? <Loading /> : null}
      {error && !c ? <Note tone="bad">{error.message}</Note> : null}
      {c ? (
        <>
          <T size={20} w={700} a11y="header">{whyText(FALLBACK_REASONS, c.about.kind, c.why)}</T>
          <T size={13} color={C.muted}>{`${c.ref} · ${bakuWhen(c.createdAt)}`}</T>
          {c.messages.map((m, i) => (
            <View key={i} style={{ alignSelf: m.from === 'you' ? 'flex-end' : 'flex-start', maxWidth: '86%', backgroundColor: m.from === 'you' ? C.ink : C.sunk, borderRadius: R.card, padding: 12, gap: 4 }}>
              <T size={15} color={m.from === 'you' ? C.white : C.ink}>{m.text}</T>
              <T size={11} color={m.from === 'you' ? 'rgba(255,255,255,0.7)' : C.muted}>{`${m.from === 'you' ? 'You' : 'Our team'} · ${bakuWhen(m.at)}`}</T>
            </View>
          ))}
          {c.status === 'open' ? <Field label="Add a message" icon="msg" value={text} onChangeText={setText} placeholder="Write here" multiline maxLength={2000} /> : <Note>This report is closed. Something new? Send a new one from Help.</Note>}
          {err ? <Note tone="bad">{err}</Note> : null}
        </>
      ) : null}
    </Screen>
  );
}
