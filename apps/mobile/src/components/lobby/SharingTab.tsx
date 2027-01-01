import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { Card, Loading, MainButton, Note, SoftButton, T, s } from '@/components/ui';
import { api } from '@/lib/api';
import { dayLabel } from '@/lib/format';
import { bagLine, timeLeft, type AskForMe, type MySharing } from '@/lib/sharing';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useSignedIn } from '@/lib/useSignedIn';

/**
 * Lobby's Trip sharing tab: find people going the same way on the same day BEFORE booking, share one car, each pays
 * their own seats. Your shared roads, requests waiting for your yes, and your groups.
 */
export function SharingTab({ signedInNow }: { signedInNow: boolean }) {
  const signedIn = useSignedIn();
  const mine = useApi<{ items: MySharing[] }>(signedInNow ? '/api/v1/community/sharing' : null, 30_000);
  const asks = useApi<{ items: AskForMe[] }>(signedInNow ? '/api/v1/community/sharing/asks' : null, 30_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function answer(id: string, yes: boolean) {
    setBusy(id);
    setErr(null);
    try {
      await api(`/api/v1/community/sharing/asks/${encodeURIComponent(id)}/answer`, { method: 'POST', body: { yes } });
      await Promise.all([asks.reload(), mine.reload()]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ padding: 20, gap: 14 }}>
      <T size={24} w={700} a11y="header">Share the road</T>
      <T size={15} color={C.muted}>Going somewhere on a day? Find travellers going the same way before you book, share one car and each pay only your own seats.</T>
      <MainButton label="Share a trip" onPress={() => signedIn(() => router.push('/lobby/share/new'))} />

      {err ? <Note tone="bad">{err}</Note> : null}
      {(asks.data?.items ?? []).map((a) => (
        <Card key={a.id} style={{ padding: 16, gap: 10 }}>
          <View style={[s.row, { gap: 12 }]}>
            <Avatar a={a.person} size={44} />
            <View style={{ flex: 1 }}>
              <T size={15} w={600}>{`${a.person.name} wants to join your trip`}</T>
              <T size={13} color={C.muted}>{`${a.sharing.from.name} to ${a.sharing.to.name}, ${dayLabel(a.sharing.day)} · ${a.sharing.people} ${a.sharing.people === 1 ? 'person' : 'people'}, ${bagLine(a.sharing.bags)} · ${a.sharing.area}`}</T>
            </View>
          </View>
          {a.message ? <T size={15}>{a.message}</T> : null}
          <T size={13} color={C.muted}>{`Answer within 24 hours: ${timeLeft(a.until)}. No answer counts as no.`}</T>
          <View style={[s.row, { gap: 10 }]}>
            <View style={{ flex: 1 }}><SoftButton label="No" onPress={() => answer(a.id, false)} /></View>
            <View style={{ flex: 1 }}><SoftButton label={busy === a.id ? '…' : 'Yes'} icon="check" onPress={() => answer(a.id, true)} /></View>
          </View>
        </Card>
      ))}

      {signedInNow && mine.loading && !mine.data ? <Loading /> : null}
      {(mine.data?.items ?? []).length ? <T size={17} w={600} a11y="header">Your shared trips</T> : null}
      {(mine.data?.items ?? []).map((x) => (
        <Card
          key={x.id}
          onPress={() => (x.group ? router.push({ pathname: '/lobby/group/[id]', params: { id: x.group } }) : router.push({ pathname: '/lobby/share/[id]', params: { id: x.id } }))}
          label={`${x.from.name} to ${x.to.name}, ${dayLabel(x.day)}`}
          style={{ padding: 16, gap: 6 }}
        >
          <T size={17} w={600}>{`${x.from.name} → ${x.to.name}`}</T>
          <T size={13} color={C.muted}>{`${dayLabel(x.day)}${x.flexible ? ' (a day either side is fine)' : ''} · leave ${x.leave.from}–${x.leave.to} · ${x.people} ${x.people === 1 ? 'person' : 'people'}, ${bagLine(x.bags)}`}</T>
          <T size={15} w={600} color={x.group ? C.ok : C.ink}>
            {x.group ? 'In a group: open it' : x.asked.length ? `Asked to join: waiting for a yes (${x.asked.length})` : x.matches.length ? `${x.matches.length} ${x.matches.length === 1 ? 'match' : 'matches'} going your way` : 'No match yet. We tell you when someone goes your way.'}
          </T>
        </Card>
      ))}
      <T size={13} color={C.muted}>Others see your first name, the road, the day, people, bags, your area and when you leave. Never an address or a phone number.</T>
    </View>
  );
}
