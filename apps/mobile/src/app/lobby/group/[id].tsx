import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Avatar } from '@/components/lobby/Avatar';
import { Sheet } from '@/components/lobby/Sheet';
import { Card, Icon, Loading, MainButton, Note, SoftButton, T, TopBar, Screen, s } from '@/components/ui';
import { api, ApiError, uuid } from '@/lib/api';
import { bakuTime, dayLabel } from '@/lib/format';
import { openPayment } from '@/lib/pay';
import { bagLine, fromMinor, groupStep, placeName, timeLeft, type Group } from '@/lib/sharing';
import { C, F, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

const PART_WORDS = { due: 'to pay', held: 'paid, held', charged: 'paid', released: 'let go', given_up: 'gave up the seat' } as const;

/**
 * A trip-sharing group: who goes, the car that fits, the leaving hour, each one's part by seats, and the group chat.
 * The opener asks our drivers once; the opener picks within 12 hours (then anyone); each pays their own part by the
 * deadline on the payment page. Leaving is free until the car is booked.
 */
export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/api/v1/community/sharing/groups/${encodeURIComponent(String(id))}`;
  const { data: g, error, loading, reload } = useApi<Group>(path, 8_000);
  useNow(30_000);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sure, setSure] = useState(false);
  const draft = useRef<{ text: string; key: string } | null>(null);

  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      await fn();
      await reload();
    } catch (e) {
      setErr((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }
  const askDrivers = () => run(() => api(`${path}/drivers`, { method: 'POST' }));
  const pick = (offer: string) => run(() => api(`${path}/pick`, { method: 'POST', body: { offer } }));
  const pay = () =>
    run(async () => {
      const r = await api<{ continueUrl: string }>(`${path}/pay`, { method: 'POST' });
      await openPayment(r.continueUrl);
    });
  const leave = () =>
    run(async () => {
      setSure(false);
      await api(path, { method: 'DELETE' });
      router.back();
    });
  async function say() {
    const clean = text.trim().slice(0, 500);
    if (!clean) return;
    if (draft.current?.text !== clean) draft.current = { text: clean, key: uuid() };
    await run(async () => {
      await api(`${path}/messages`, { method: 'POST', body: { text: clean }, idempotencyKey: draft.current!.key });
      draft.current = null;
      setText('');
    });
  }

  const step = g ? groupStep(g) : null;
  const mine = g?.parts.find((p) => p.mine);
  const footer =
    step === 'ask_drivers' ? <MainButton label="Ask our drivers for the whole group" busy={busy} onPress={askDrivers} />
    : step === 'pay' && mine ? <MainButton label={`Pay my part, ${fromMinor(mine.amountMinor)} AZN`} busy={busy} onPress={pay} />
    : null;

  return (
    <Screen header={<TopBar title={g ? `${placeName(g.from)} → ${placeName(g.to)}` : 'Your group'} />} gap={14} footer={footer}>
      {loading && !g ? <Loading /> : null}
      {error && !g ? <Note tone="bad">{error.status === 404 ? 'This group is not yours or has ended.' : error.message}</Note> : null}
      {g ? (
        <>
          <T size={15} color={C.muted}>{`${dayLabel(g.day)} · leaving about ${g.leaveAt} · ${g.people} people in a ${g.car}`}</T>
          <Card style={{ padding: 16, gap: 12 }}>
            {g.travellers.map((t) => (
              <View key={t.id} style={[s.row, { gap: 12 }]}>
                <Avatar a={t.person} size={40} />
                <View style={{ flex: 1 }}>
                  <T size={15} w={600}>{`${t.person.name}${t.person.sample ? ' · Sample' : ''}`}</T>
                  <T size={13} color={C.muted}>{`${t.people} ${t.people === 1 ? 'person' : 'people'}, ${bagLine(t.bags)} · ${t.area}`}</T>
                </View>
              </View>
            ))}
          </Card>

          {step === 'ask_drivers' ? <Note>You opened this trip, so you ask our drivers: one request for everyone and every bag, with the areas only.</Note> : null}
          {step === 'wait_drivers' ? <Note>The traveller who opened the trip asks our drivers. You see the offers here.</Note> : null}
          {step === 'wait_offers' ? <Note>Drivers are answering. Offers show here.</Note> : null}
          {g.estimate && (step === 'ask_drivers' || step === 'wait_drivers') ? <T size={15}>{`Today’s estimate for your seats: ${g.estimate.yourPart} AZN (alone ${g.estimate.alone} AZN).`}</T> : null}

          {step === 'pick' ? (
            <>
              <T size={17} w={600} a11y="header">Offers</T>
              <T size={13} color={C.muted}>{g.opener ? 'You opened the trip, so you pick. After 12 hours anyone in the group may.' : 'The traveller who opened the trip picks first. After 12 hours anyone in the group may.'}</T>
              {g.offers.map((o) => (
                <Card key={o.id} style={{ padding: 16, gap: 6 }}>
                  <T size={15} w={600}>{o.company}</T>
                  <T size={13} color={C.muted}>{`${o.car} ${o.year} · whole car ${fromMinor(o.totalMinor)} AZN`}</T>
                  <T size={22} w={700}>{`${fromMinor(o.yourPartMinor)} AZN your part`}</T>
                  <SoftButton label={busy ? '…' : 'Pick this offer'} icon="check" onPress={() => pick(o.id)} />
                </Card>
              ))}
            </>
          ) : null}

          {g.status === 'picked' || g.status === 'booking' || g.status === 'booked' ? (
            <Card style={{ padding: 16, gap: 8 }}>
              <T size={17} w={600}>Parts by seats</T>
              {g.parts.map((p, i) => (
                <View key={i} style={[s.row, { justifyContent: 'space-between' }]}>
                  <T size={15} w={p.mine ? 600 : 400}>{`${p.mine ? 'You' : 'Traveller'} · ${p.seats} ${p.seats === 1 ? 'seat' : 'seats'}`}</T>
                  <T size={15}>{`${fromMinor(p.amountMinor)} AZN, ${PART_WORDS[p.status]}`}</T>
                </View>
              ))}
              {g.payBy && g.status === 'picked' ? <T size={13} color={C.muted}>{`Everyone pays by ${bakuTime(g.payBy)}: ${timeLeft(g.payBy)}. Whoever has not paid leaves the group, holds are let go and the others pick again.`}</T> : null}
              <T size={13} color={C.muted}>Your part is held on your card until every part is held, then the car is booked once and every part is charged.</T>
            </Card>
          ) : null}
          {step === 'booking' ? <Note>Everyone paid. The car is being booked.</Note> : null}
          {g.booking ? <Note tone="ok">{`Booked: ${g.booking.ref}. Leaving now gives nothing back for now (money back when another traveller takes your seat comes in a later step). The others never pay more.`}</Note> : null}

          <T size={17} w={600} a11y="header">Group chat</T>
          <T size={13} color={C.muted}>Phone numbers, emails and links are always taken out here.</T>
          {g.messages.map((m) => (
            <View key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '82%', gap: 2 }} accessible accessibilityLabel={`${m.mine ? 'You' : m.by.name}, ${bakuTime(m.createdAt)}: ${m.text}`}>
              {m.mine ? null : <T size={12} color={C.muted}>{m.by.name}</T>}
              <View style={{ backgroundColor: m.mine ? C.ink : C.sunk, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 }}>
                <T size={15} color={m.mine ? C.white : C.ink}>{m.text}</T>
              </View>
            </View>
          ))}
          <View style={[s.row, { gap: 10 }]}>
            <TextInput value={text} onChangeText={setText} placeholder="Write to the group" placeholderTextColor={C.muted} maxLength={500} multiline accessibilityLabel="Message to the group" style={{ flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: C.sunk, borderRadius: R.pill, paddingHorizontal: 18, paddingVertical: 13, fontFamily: F.regular, fontSize: 15, color: C.ink }} />
            <Pressable onPress={say} disabled={busy || !text.trim()} accessibilityRole="button" accessibilityLabel="Send to the group" style={{ width: 48, height: 48, borderRadius: R.pill, backgroundColor: text.trim() ? C.ink : C.line, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="send" size={20} color={C.white} />
            </Pressable>
          </View>

          {err ? <Note tone="bad">{err}</Note> : null}
          {g.status !== 'booking' && g.status !== 'ended' ? <SoftButton label="Leave the group" onPress={() => setSure(true)} /> : null}
          <Sheet open={sure} title="Leave this group?" onClose={() => setSure(false)}>
            <View style={{ paddingHorizontal: 20, gap: 12, paddingBottom: 8 }}>
              <T size={15}>
                {g.status === 'booked'
                  ? 'The car is booked. Your part is not paid back for now (money back when another traveller takes your seat comes in a later step). The others never pay more.'
                  : g.status === 'picked'
                    ? 'Any hold on your card is let go, and the others pick again at a new price or leave for free.'
                    : 'Leaving is free before the car is booked. The others go on without you.'}
              </T>
              <SoftButton label="Stay in the group" primary onPress={() => setSure(false)} />
              <SoftButton label={busy ? '…' : 'Leave'} danger onPress={leave} />
            </View>
          </Sheet>
        </>
      ) : null}
    </Screen>
  );
}
