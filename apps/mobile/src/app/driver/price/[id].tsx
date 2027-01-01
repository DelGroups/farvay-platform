import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, TextInput, View } from 'react-native';
import { Card, Chip, Hair, MainButton, Note, Screen, T, TopBar, s } from '@/components/ui';
import { api } from '@/lib/api';
import { askedFor, carFits, LEVEL_YEAR, rideLine, whenLine, type PartnerCar, type PartnerMe, type PartnerRequest } from '@/lib/driver';
import { azn } from '@/lib/format';
import { openSite } from '@/lib/site';
import { C, F, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/**
 * The driver's own price (design DPrice). The fee line uses Ride2Room's share from the company's rules (kept in the
 * database, given only to signed-in partners); without it the fee is not guessed. The car must meet the level asked for.
 */
export default function DriverPrice() {
  const { id, fits } = useLocalSearchParams<{ id: string; fits?: string }>();
  const reqs = useApi<{ requests: PartnerRequest[] }>('/api/v1/partner/requests');
  const me = useApi<PartnerMe>('/api/v1/partner/me');
  const fleet = useApi<{ cars: PartnerCar[] }>('/api/v1/partner/cars');
  const r = reqs.data?.requests.find((x) => x.id === id);
  const cars = r ? (fleet.data?.cars ?? []).filter((c) => carFits(c, r)) : [];
  const [price, setPrice] = useState<string | null>(null);
  const [carId, setCarId] = useState<string | null>(null);
  const [onSite, setOnSite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const shown = price ?? String(r?.fromRules?.total ?? r?.fixedPrice ?? '');
  const total = Number(shown.replace(',', '.'));
  const car = cars.find((c) => c.id === carId) ?? cars[0];
  const rawShare = me.data?.rules['share.car'];
  const share = typeof rawShare === 'number' && rawShare >= 0 && rawShare < 100 ? rawShare : null;
  const fee = share !== null && total > 0 ? Math.round(total * share) / 100 : null;

  async function send() {
    if (!r || !car) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/v1/partner/requests/${r.id}/offers`, { method: 'POST', body: { total, carModel: car.model, carYear: car.year, payOnSite: onSite, ...(r.luggage ? { luggageChecked: fits === '1' } : {}) } });
      router.replace('/driver/rides');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const ok = Boolean(r && car && total > 0 && total < 100000 && (!r.luggage || fits === '1'));
  return (
    <Screen header={<TopBar title="Your price" />} gap={16} footer={<MainButton label={total > 0 ? `Send ${azn(total)}` : 'Type your price'} disabled={!ok} busy={busy} onPress={send} a11yHint="The traveller sees your price next to other companies' prices." />}>
      {r ? (
        <>
          <View>
            <T size={17} w={600}>{r.trip}</T>
            <T size={13} color={C.muted}>{`${whenLine(r)} · ${rideLine(r)} · ${askedFor(r)}`}</T>
          </View>
          <View style={[s.row, { alignSelf: 'center', alignItems: 'baseline', gap: 8, paddingVertical: 8 }]}>
            <TextInput value={shown} onChangeText={(t) => setPrice(t.replace(/[^\d.,]/g, '').slice(0, 7))} keyboardType="decimal-pad" accessibilityLabel="Your price in AZN" style={{ fontFamily: F.bold, fontSize: 56, color: C.ink, minWidth: 90, textAlign: 'center', borderBottomWidth: 3, borderBottomColor: C.gold, paddingVertical: 0 }} />
            <T size={24} w={600} color={C.muted}>AZN</T>
          </View>
          {r.fixedPrice ? <T size={13} color={C.muted} center>{`Ride2Room's fixed price for this ride: ${azn(r.fixedPrice)}`}</T> : null}
          <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
            <Line k="Customer pays" v={total > 0 ? azn(total) : '—'} />
            <Hair />
            <Line k="Ride2Room fee" v={fee !== null ? azn(fee) : 'As in your partner terms'} />
            <Hair />
            <Line k="You get" v={fee !== null ? azn(Math.round((total - fee) * 100) / 100) : '—'} strong />
          </Card>
          <T size={15} w={600}>Car for this ride</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {cars.map((c) => (
              <Chip key={c.id} label={`${c.model} · ${c.plate}`} on={car?.id === c.id} onPress={() => setCarId(c.id)} />
            ))}
          </View>
          {fleet.data && !cars.length ? <Note tone="bad">{`No ready ${askedFor(r).toLowerCase()} from ${LEVEL_YEAR[r.level] ?? 2018} or newer on your team. Add or check a car in the partner panel.`}</Note> : null}
          <View style={[s.row, { gap: 12, minHeight: 48 }]}>
            <View style={{ flex: 1 }}>
              <T size={15} w={600}>Customer may pay in the car</T>
              <T size={13} color={C.muted}>Cash or your card machine</T>
            </View>
            <Switch value={onSite} onValueChange={setOnSite} accessibilityLabel="Customer may pay in the car" trackColor={{ true: C.ok, false: C.line }} thumbColor={C.white} />
          </View>
          <Pressable onPress={() => openSite('/partner')} accessibilityRole="link" style={{ backgroundColor: C.sunk, borderRadius: R.card, padding: 16, gap: 2 }}>
            <T size={15} w={600}>Send my usual price by itself</T>
            <T size={13} color={C.muted}>Automatic prices for rides like this, only when the bags fit the class. You confirm the bags after booking. Set it in the partner panel.</T>
          </Pressable>
        </>
      ) : (
        <Note>{reqs.loading ? 'Loading…' : 'This request is no longer open.'}</Note>
      )}
      {err ? <Note tone="bad">{err}</Note> : null}
    </Screen>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <View style={[s.row, { justifyContent: 'space-between', minHeight: 44 }]}>
      <T size={15} color={strong ? C.ink : C.muted} w={strong ? 600 : 400}>{k}</T>
      <T size={strong ? 17 : 15} w={strong ? 700 : 600}>{v}</T>
    </View>
  );
}
