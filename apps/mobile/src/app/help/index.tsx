import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Card, Chip, Field, Icon, Loading, MainButton, Note, Screen, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dayLabel } from '@/lib/format';
import { FALLBACK_REASONS, whyText, type Case, type Kind, type Reasons } from '@/lib/support';
import { C } from '@/lib/theme';
import type { TripItem, Trips } from '@/lib/types';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

const KINDS: Kind[] = ['transfer', 'hotel', 'ticket'];

/**
 * Help: your problem reports and their answers, and "Something is wrong" about one of your own bookings. A person on
 * the team answers; the thread opens from here (POST /api/v1/support/cases, site ADR 0016).
 */
export default function Help() {
  const { me } = useAuth();
  const signedIn = useSignedIn();
  const on = Boolean(me && !me.guest);
  const cases = useApi<{ cases: Case[] }>(on ? '/api/v1/support/cases' : null, 20000);
  const trips = useApi<Trips>(on ? '/api/v1/me/trips' : null);
  const reasonsApi = useApi<Reasons>('/api/v1/support/reasons');
  const reasons = reasonsApi.data ?? FALLBACK_REASONS;
  const mine = [...(trips.data?.upcoming ?? []), ...(trips.data?.past ?? [])].filter((t) => KINDS.includes(t.kind as Kind));
  const [about, setAbout] = useState<TripItem | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [wish, setWish] = useState('fix');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);

  async function send() {
    if (!about) return setErr('Choose the booking it is about.');
    if (!why) return setErr('Choose what happened.');
    if (text.trim().length < 5) return setErr('Tell us in a few words.');
    setBusy(true);
    setErr(null);
    const body = { about: { kind: about.kind, id: about.id }, why, wish, text: text.trim() };
    const t = JSON.stringify(body);
    if (key.current?.body !== t) key.current = { body: t, key: uuid() };
    try {
      const r = await api<{ case: Case }>('/api/v1/support/cases', { method: 'POST', body, idempotencyKey: key.current.key });
      key.current = null;
      setAbout(null);
      setWhy(null);
      setText('');
      cases.reload();
      router.push({ pathname: '/help/[id]', params: { id: r.case.id } });
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<TopBar title="Help" />} gap={14} footer={on ? <MainButton label="Send to our team" busy={busy} onPress={() => signedIn(send)} a11yHint="A person answers here and by email." /> : <MainButton label="Sign in" onPress={() => router.push({ pathname: '/sign-in', params: { next: '/help' } })} />}>
      {!on ? <Note>Sign in to tell us about a problem with one of your bookings, and to read our answers.</Note> : null}
      {cases.data?.cases.length ? (
        <>
          <T size={17} w={600} a11y="header">Your reports</T>
          {cases.data.cases.map((c) => {
            const last = c.messages[c.messages.length - 1];
            return (
              <Card key={c.id} onPress={() => router.push({ pathname: '/help/[id]', params: { id: c.id } })} label={`${whyText(reasons, c.about.kind, c.why)}, ${c.status}. Open`} style={[s.row, { padding: 14, gap: 12 }]}>
                <Icon name="help" size={22} />
                <View style={{ flex: 1 }}>
                  <T size={15} w={600}>{whyText(reasons, c.about.kind, c.why)}</T>
                  <T size={13} color={last?.from === 'support' ? C.ok : C.muted} lines={1}>{last ? `${last.from === 'support' ? 'Our team' : 'You'}: ${last.text}` : c.ref}</T>
                </View>
                <T size={13} w={600} color={c.status === 'open' ? C.goldText : C.muted}>{c.status === 'open' ? 'Open' : 'Closed'}</T>
                <Icon name="chev" size={18} color={C.muted} />
              </Card>
            );
          })}
        </>
      ) : null}

      {on ? (
        <>
          <T size={20} w={700} a11y="header">Something is wrong?</T>
          <T size={15} color={C.muted}>Tell us about one of your bookings. A person on our team answers, usually within the hour; on the day of your trip, first.</T>
          <T size={15} w={600}>Which booking</T>
          {trips.loading && !trips.data ? <Loading /> : null}
          {trips.data && !mine.length ? <Note>No bookings yet. For anything else, write to us from the website’s help page.</Note> : null}
          <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
            {mine.slice(0, 12).map((t) => (
              <Chip key={`${t.kind}-${t.id}`} label={`${t.title} · ${dayLabel(t.date)}`} on={about?.id === t.id} onPress={() => { setAbout(t); setWhy(null); }} />
            ))}
          </View>
          {about ? (
            <>
              <T size={15} w={600}>What happened</T>
              <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
                {reasons[about.kind as Kind].map((r) => (
                  <Chip key={r.id} label={r.text} on={why === r.id} onPress={() => setWhy(r.id)} />
                ))}
              </View>
              <T size={15} w={600}>What would you like</T>
              <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
                {reasons.wishes.map((r) => (
                  <Chip key={r.id} label={r.text} on={wish === r.id} onPress={() => setWish(r.id)} />
                ))}
              </View>
              <Field label="Tell us more" icon="msg" value={text} onChangeText={setText} placeholder="What happened, in a few words" multiline maxLength={2000} />
            </>
          ) : null}
          {err ? <Note tone="bad">{err}</Note> : null}
        </>
      ) : null}
    </Screen>
  );
}
