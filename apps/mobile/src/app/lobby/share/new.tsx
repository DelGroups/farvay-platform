import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { askName } from '@/components/lobby/askName';
import { Chip, MainButton, Note, Screen, Stepper, T, TopBar, s } from '@/components/ui';
import { api, uuid } from '@/lib/api';
import { bakuIso, dayLabel } from '@/lib/format';
import { carFor, LEAVE_TIMES, SHARE_AREAS, SHARE_FROM, SHARE_LANGUAGES, SHARE_TO, type Sharing } from '@/lib/sharing';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/** The next 90 days from tomorrow (Baku time) as YYYY-MM-DD. */
function days(): string[] {
  const out: string[] = [];
  const base = Date.parse(bakuIso(new Date()).slice(0, 10) + 'T00:00:00Z');
  for (let i = 1; i <= 90; i++) out.push(new Date(base + i * 864e5).toISOString().slice(0, 10));
  return out;
}

/**
 * Turn sharing on for a road and a day, before booking anything: from, to, day, people, bags by number and size, the
 * pick-up area (never an address) and when you can leave. You can turn it off at any time.
 */
export default function NewSharing() {
  const [dayList] = useState(days);
  const [from, setFrom] = useState('baku');
  const [to, setTo] = useState('shahdag');
  const [day, setDay] = useState(dayList[0] ?? '');
  const [flexible, setFlexible] = useState(false);
  const [people, setPeople] = useState(1);
  const [small, setSmall] = useState(0);
  const [medium, setMedium] = useState(1);
  const [large, setLarge] = useState(0);
  const [area, setArea] = useState('City centre area');
  const [leaveFrom, setLeaveFrom] = useState('08:00');
  const [leaveTo, setLeaveTo] = useState('10:00');
  const [language, setLanguage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const key = useRef<{ body: string; key: string } | null>(null);
  const bags = { small, medium, large };
  const car = carFor(people, bags);
  const look = useApi<{ travellers: number; estimate: { part: number; alone: number } }>(from !== to ? `/api/v1/community/sharing/find?from=${from}&to=${to}&day=${day}&people=${people}` : null);
  const lookCount = look.data?.travellers;

  async function save() {
    setBusy(true);
    setErr(null);
    const body = { what: 'car', from, to, day, flexible, people, bags, area, leaveFrom, leaveTo, language };
    const sig = JSON.stringify(body);
    if (key.current?.body !== sig) key.current = { body: sig, key: uuid() };
    try {
      const r = await api<{ sharing: Sharing }>('/api/v1/community/sharing', { method: 'POST', body, idempotencyKey: key.current.key });
      key.current = null;
      router.replace({ pathname: '/lobby/share/[id]', params: { id: r.sharing.id } });
    } catch (e) {
      if (!askName(e)) setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const chips = (list: { id: string; name: string }[], v: string, set: (x: string) => void, skip?: string) => (
    <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
      {list.filter((p) => p.id !== skip).map((p) => <Chip key={p.id} label={p.name} on={v === p.id} onPress={() => set(p.id)} />)}
    </View>
  );

  return (
    <Screen header={<TopBar title="Share a trip" />} gap={14} footer={<MainButton label="Find travellers going my way" disabled={!car || leaveTo <= leaveFrom} busy={busy} onPress={save} />}>
      <T size={15} w={600}>From</T>
      {chips(SHARE_FROM, from, (f) => {
        setFrom(f);
        if (f === to) setTo(SHARE_TO.find((x) => x.id !== f)!.id);
      })}
      <T size={15} w={600}>To</T>
      {chips(SHARE_TO, to, setTo, from)}
      <T size={15} w={600}>Day</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {dayList.map((d) => <Chip key={d} label={dayLabel(d)} on={day === d} onPress={() => setDay(d)} />)}
      </ScrollView>
      <Chip label="A day before or after is fine" icon={flexible ? 'check' : undefined} on={flexible} onPress={() => setFlexible(!flexible)} />
      <Stepper label="People" note="Children count as a seat" value={people} onChange={setPeople} min={1} max={7} />
      <T size={15} w={600}>Bags, by number and size</T>
      <Stepper label="Small" note="Backpack, cabin bag" value={small} onChange={setSmall} max={8} />
      <Stepper label="Medium" note="Up to 24 inch" value={medium} onChange={setMedium} max={8} />
      <Stepper label="Large" note="Over 24 inch" value={large} onChange={setLarge} max={8} />
      {car ? <T size={13} color={C.muted}>{`Everyone and every bag fit a ${car} with others who fit too.`}</T> : <Note tone="bad">That is more than one van takes. Split into two trips.</Note>}
      <T size={15} w={600}>Where you get in</T>
      <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
        {SHARE_AREAS.map((a) => <Chip key={a} label={a} on={area === a} onPress={() => setArea(a)} />)}
      </View>
      <T size={13} color={C.muted}>The area only. Your address goes to the driver after booking.</T>
      <T size={15} w={600}>You can leave between</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {LEAVE_TIMES.map((t) => <Chip key={t} label={t} on={leaveFrom === t} onPress={() => setLeaveFrom(t)} />)}
      </ScrollView>
      <T size={15} w={600}>and</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
        {LEAVE_TIMES.filter((t) => t > leaveFrom).map((t) => <Chip key={t} label={t} on={leaveTo === t} onPress={() => setLeaveTo(t)} />)}
      </ScrollView>
      <T size={15} w={600}>A language you want to share (optional)</T>
      <View style={[s.row, { gap: 8, flexWrap: 'wrap' }]}>
        {SHARE_LANGUAGES.map((l) => <Chip key={l} label={l} on={language === l} onPress={() => setLanguage(language === l ? null : l)} />)}
      </View>
      {typeof lookCount === 'number' ? <Note>{lookCount ? `${lookCount} ${lookCount === 1 ? 'traveller shares' : 'travellers share'} this road on that day.` : 'Nobody shares this road on that day yet. Turn it on and we tell you when someone does.'}</Note> : null}
      {err ? <Note tone="bad">{err}</Note> : null}
    </Screen>
  );
}
