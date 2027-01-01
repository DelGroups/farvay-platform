import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, T, s } from '@/components/ui';
import { askedFor, left, pass, type PartnerRequest } from '@/lib/driver';
import { azn, bagWords, bakuWhen } from '@/lib/format';
import { C, CONTROL, R } from '@/lib/theme';
import { useApi } from '@/lib/useApi';
import { useNow } from '@/lib/useNow';

const DARK = { card: '#152952', line: '#34497A', soft: '#B9C5DE', okText: '#6FD6B4' };

/**
 * A new ride request, full screen and dark so it is seen at a glance in the car (design DRequest). The bags are shown by
 * size and the driver ticks that they fit before any price (Del's luggage rule): the app never decides that for them.
 */
export default function DriverRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useApi<{ requests: PartnerRequest[] }>('/api/v1/partner/requests', 5000);
  const r = data?.requests.find((x) => x.id === id);
  const now = useNow(1000);
  const [fits, setFits] = useState(false);
  const gone = data && (!r || new Date(r.offersCloseAt).getTime() <= now || r.myOffer);
  const urgent = r ? new Date(r.offersCloseAt).getTime() - now < 30_000 : false;

  async function skip() {
    if (r) await pass(r.id);
    router.back();
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.ink }}>
      <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 16, gap: 18 }}>
        <View style={[s.row, { gap: 16 }]}>
          <View accessible accessibilityLabel={r ? `${left(r.offersCloseAt, now)} left to answer` : 'Loading'} style={{ width: 76, height: 76, borderRadius: R.pill, borderWidth: 7, borderColor: urgent ? C.bad : C.gold, alignItems: 'center', justifyContent: 'center' }}>
            <T size={20} w={700} color={C.white}>{r ? left(r.offersCloseAt, now) : '…'}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T size={28} w={700} color={C.white} a11y="header" style={{ letterSpacing: -0.8 }}>{r?.mode === 'now' ? 'New ride now' : 'New ride request'}</T>
            <T size={15} w={500} color={DARK.soft}>{gone ? 'This request is no longer open' : 'Time left to send your price'}</T>
          </View>
        </View>
        {r ? (
          <>
            <View style={{ borderRadius: R.card, backgroundColor: DARK.card, padding: 16, flexDirection: 'row', gap: 12 }}>
              <View style={{ alignItems: 'center', paddingTop: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: C.white }} />
                <View style={{ flex: 1, width: 3, backgroundColor: C.gold, marginVertical: 4 }} />
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: C.gold }} />
              </View>
              <View style={{ flex: 1, gap: 14 }}>
                <View>
                  <T size={17} w={600} color={C.white}>{r.from}</T>
                  <T size={13} w={500} color={DARK.soft}>{r.mode === 'now' ? 'Pickup now' : `Pickup ${bakuWhen(r.pickupAt)}`}{r.flight ? ` · flight ${r.flight}` : ''}</T>
                </View>
                <View>
                  <T size={17} w={600} color={C.white}>{r.to ?? `${r.hours} hours with the car`}</T>
                  <T size={13} w={500} color={DARK.soft}>{[r.km ? `${r.km} km` : null, r.minutes ? `about ${r.minutes} min` : null].filter(Boolean).join(' · ')}</T>
                </View>
              </View>
            </View>
            <View>
              {(
                [
                  ['users', 'Passengers', String(r.people)],
                  ['bag', 'Bags', bagWords(r.luggage)],
                  ['car', 'Asked for', askedFor(r)],
                  ...(r.fixedPrice ? ([['card', 'Usual price', `about ${azn(r.fixedPrice)}`]] as const) : []),
                ] as const
              ).map(([icon, k, v]) => (
                <View key={k} style={[s.row, { gap: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: DARK.line }]}>
                  <Icon name={icon} size={22} color={DARK.soft} />
                  <T size={15} w={500} color={DARK.soft} style={{ flex: 1 }}>{k}</T>
                  <T size={17} w={600} color={C.white} style={{ textAlign: 'right', flexShrink: 1 }}>{v}</T>
                </View>
              ))}
            </View>
            {r.luggage ? (
              <Pressable onPress={() => setFits(!fits)} accessibilityRole="checkbox" accessibilityState={{ checked: fits }} style={[s.row, { gap: 10, minHeight: 44 }]}>
                <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: fits ? DARK.okText : DARK.soft, backgroundColor: fits ? DARK.okText : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {fits ? <Icon name="check" size={18} color={C.ink} width={2.6} /> : null}
                </View>
                <T size={15} w={600} color={fits ? DARK.okText : C.white} style={{ flex: 1 }}>I checked these bags: they fit my car</T>
              </Pressable>
            ) : null}
            {r.note ? <T size={13} color={DARK.soft}>{`Traveller's note: ${r.note}`}</T> : null}
          </>
        ) : null}
      </View>
      <View style={{ paddingHorizontal: 24, paddingBottom: 16, paddingTop: 12, gap: 6 }}>
        <Pressable
          disabled={!r || Boolean(gone) || (Boolean(r.luggage) && !fits)}
          onPress={() => r && router.replace({ pathname: '/driver/price/[id]', params: { id: r.id, fits: fits ? '1' : '0' } })}
          accessibilityRole="button"
          style={({ pressed }) => ({ height: CONTROL, borderRadius: R.pill, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', opacity: !r || gone || (r.luggage && !fits) ? 0.4 : pressed ? 0.88 : 1 })}
        >
          <T size={17} w={600}>{gone ? 'Closed' : 'Send my price'}</T>
        </Pressable>
        <Pressable onPress={skip} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <T size={17} w={600} color={C.white}>Pass</T>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
