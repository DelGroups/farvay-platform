import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { askName } from '@/components/lobby/askName';
import { Avatar } from '@/components/lobby/Avatar';
import { Card, Field, Loading, MainButton, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { api, ApiError, uuid } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import { bagLine, type Match, type MySharing } from '@/lib/sharing';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/**
 * One shared road and day: up to three trips you can join (the one that saves most first). Asking needs your age
 * confirmed once; everyone already in that trip says yes or no within 24 hours.
 */
export default function SharingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const list = useApi<{ items: MySharing[] }>('/api/v1/community/sharing', 20_000);
  const x = list.data?.items.find((i) => i.id === id);
  const [pick, setPick] = useState<Match | null>(null);
  const [message, setMessage] = useState('');
  const [adult, setAdult] = useState(false);
  const [needAge, setNeedAge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);

  async function ask() {
    if (!pick || !x) return;
    setBusy(true);
    setErr(null);
    try {
      if (needAge) await api('/api/v1/community/me/identity', { method: 'POST', body: { adult } });
      const body = { target: pick.target, message: message.trim() };
      const sig = JSON.stringify(body);
      if (key.current?.body !== sig) key.current = { body: sig, key: uuid() };
      const r = await api<{ removed: boolean; sample: boolean }>(`/api/v1/community/sharing/${encodeURIComponent(x.id)}/asks`, { method: 'POST', body, idempotencyKey: key.current.key });
      key.current = null;
      setNote(r.sample ? 'These are sample travellers: they say yes at once.' : 'Asked. Everyone in that trip has 24 hours to say yes. We tell you.');
      setPick(null);
      setMessage('');
      await list.reload();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'identity_check_needed') setNeedAge(true);
      else if (!askName(e)) setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function off() {
    if (!x) return;
    setBusy(true);
    try {
      await api(`/api/v1/community/sharing/${encodeURIComponent(x.id)}`, { method: 'DELETE' });
      router.back();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const footer = pick ? <MainButton label={needAge ? 'Confirm and ask to join' : 'Ask to join'} disabled={needAge && !adult} busy={busy} onPress={ask} /> : null;
  return (
    <Screen header={<TopBar title={x ? `${x.from.name} → ${x.to.name}` : 'Shared trip'} />} gap={14} footer={footer}>
      {list.loading && !list.data ? <Loading /> : null}
      {list.data && !x ? <Note tone="bad">This shared trip is turned off.</Note> : null}
      {x ? (
        <>
          <T size={15} color={C.muted}>{`${dayLabel(x.day)}${x.flexible ? ' (a day either side is fine)' : ''} · leave ${x.leave.from}–${x.leave.to} · ${x.people} ${x.people === 1 ? 'person' : 'people'}, ${bagLine(x.bags)} · ${x.area}`}</T>
          {x.group ? <SoftButton label="Open your group" icon="users" primary onPress={() => router.replace({ pathname: '/lobby/group/[id]', params: { id: x.group! } })} /> : null}
          {x.asked.length ? <Note>{`You asked to join ${x.asked.length === 1 ? 'a trip' : `${x.asked.length} trips`}. Waiting for a yes from everyone in it (24 hours).`}</Note> : null}
          {note ? <Note tone="ok">{note}</Note> : null}
          <T size={17} w={600} a11y="header">Going your way</T>
          {!x.matches.length ? <T size={15} color={C.muted}>No match yet. We tell you when someone goes your way. Three days before, if nobody does, we suggest a near day, a group tour or your own car.</T> : null}
          {x.matches.map((m) => {
            const asked = x.asked.some((a) => a.target === m.target);
            const on = pick?.target === m.target;
            return (
              <Card key={m.target} onPress={asked || x.group ? undefined : () => setPick(on ? null : m)} label={`Trip with ${m.travellers.map((t) => t.person.name).join(', ')}`} style={{ padding: 16, gap: 10, borderWidth: on ? 2 : 0, borderColor: C.ink }}>
                {m.travellers.map((t) => (
                  <View key={t.id} style={[s.row, { gap: 12 }]}>
                    <Avatar a={t.person} size={40} />
                    <View style={{ flex: 1 }}>
                      <T size={15} w={600}>{`${t.person.name}${t.person.sample ? ' · Sample' : ''}`}</T>
                      <T size={13} color={C.muted}>{`${t.people} ${t.people === 1 ? 'person' : 'people'}, ${bagLine(t.bags)} · ${t.area} · leaves ${t.leave.from}–${t.leave.to}`}</T>
                    </View>
                  </View>
                ))}
                <T size={15}>{`Together ${m.people} people in a ${m.car}, leaving about ${m.leaveAt}.`}</T>
                <T size={22} w={700}>{`${m.estimate.together} AZN for your seats`}</T>
                <T size={13} color={C.muted}>{`Alone ${m.estimate.alone} AZN · you keep about ${m.estimate.keep} AZN. ${m.estimate.note}`}</T>
                {asked ? <T size={13} w={600}>Asked. Waiting for their yes.</T> : null}
              </Card>
            );
          })}
          {pick ? (
            <>
              <Field label="A few words to them (optional)" icon="msg" value={message} onChangeText={setMessage} placeholder="Hi! We are two with one bag each" multiline maxLength={300} />
              {needAge ? (
                <Card style={{ padding: 16, gap: 10 }}>
                  <T size={15} w={600}>Once, before your first request</T>
                  <T size={13} color={C.muted}>Trip sharing is for travellers of 18 or older. Others will see “Said they are 18 or older”. A real identity check comes before trip sharing opens to everyone.</T>
                  <SoftButton label="I am 18 or older and the name on my profile is mine" icon={adult ? 'check' : undefined} onPress={() => setAdult(!adult)} />
                </Card>
              ) : null}
            </>
          ) : null}
          {err ? <Note tone="bad">{err}</Note> : null}
          <SoftButton label="Turn sharing off for this trip" icon="close" onPress={off} />
          <T size={13} color={C.muted}>Each pays only their own seats, separately. Nobody pays the driver in the car.</T>
        </>
      ) : null}
    </Screen>
  );
}
