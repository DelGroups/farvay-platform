import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, T, s } from '@/components/ui';
import type { IconName } from '@/components/icons';
import { IMG } from '@/lib/images';
import { askPush, pushAllowed } from '@/lib/remind';
import { getFlag, setFlag } from '@/lib/store';
import { C, CONTROL, R, RAISED, SOFT } from '@/lib/theme';

/**
 * Our own short explanation before the phone's permission prompt (design AskLoc, AskPush). Shown once; "Not now"
 * leaves everything working without it. The system prompt only appears after "Allow".
 */
function AskSheet({ visible, art, title, points, allow, onAllow, onLater }: { visible: boolean; art: ReactNode; title: string; points: [IconName, string, string][]; allow: string; onAllow: () => void; onLater: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onLater}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.white }}>
        <View style={{ flex: 1, padding: 24, gap: 24 }}>
          {art}
          <T size={28} w={700} a11y="header" style={{ letterSpacing: -0.8 }}>{title}</T>
          <View style={{ gap: 18 }}>
            {points.map(([icon, head, body]) => (
              <View key={head} style={[s.row, { gap: 14, alignItems: 'flex-start' }]}>
                <View style={{ width: 44, height: 44, borderRadius: R.pill, backgroundColor: C.sunk, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={icon} size={22} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T size={17} w={600}>{head}</T>
                  <T size={15} color={C.muted}>{body}</T>
                </View>
              </View>
            ))}
          </View>
        </View>
        <View style={{ paddingHorizontal: 24, paddingBottom: 24, paddingTop: 12, gap: 4 }}>
          <Pressable onPress={onAllow} accessibilityRole="button" style={({ pressed }) => ({ height: CONTROL, borderRadius: R.pill, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', boxShadow: RAISED, opacity: pressed ? 0.88 : 1 })}>
            <T size={17} w={600} color={C.white}>{allow}</T>
          </Pressable>
          <Pressable onPress={onLater} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <T size={17} w={600}>Not now</T>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/** Before the first location request. `ask()` resolves true when the phone allows location. */
export function useAskLocation() {
  const [open, setOpen] = useState(false);
  const done = useRef<(ok: boolean) => void>(() => {});
  const ask = useCallback(async (): Promise<boolean> => {
    const now = await Location.getForegroundPermissionsAsync();
    if (now.granted) return true;
    if (!now.canAskAgain && Platform.OS !== 'web') return false;
    if (await getFlag('askedLocation')) return (await Location.requestForegroundPermissionsAsync()).granted;
    return new Promise<boolean>((resolve) => {
      done.current = resolve;
      setOpen(true);
    });
  }, []);
  const finish = async (allow: boolean) => {
    setOpen(false);
    await setFlag('askedLocation');
    done.current(allow ? (await Location.requestForegroundPermissionsAsync()).granted : false);
  };
  const sheet = (
    <AskSheet
      visible={open}
      title="May we see where you are?"
      allow="Allow location"
      onAllow={() => finish(true)}
      onLater={() => finish(false)}
      art={
        <View style={{ height: 250, borderRadius: R.panel, overflow: 'hidden', backgroundColor: C.sunk }}>
          <Image source={IMG.map} style={{ position: 'absolute', inset: 0 }} contentFit="cover" accessibilityIgnoresInvertColors />
          <View style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -12, marginTop: -12, width: 24, height: 24, borderRadius: 12, backgroundColor: C.me, borderWidth: 4, borderColor: C.white, boxShadow: SOFT }} />
        </View>
      }
      points={[
        ['car', 'Your driver finds you', 'Rides start from where you stand. No typing an address in a new city.'],
        ['walk', 'Directions on foot', 'See where you are next to the sights, and walk there with your maps app.'],
        ['shield', 'Only while you use the app', 'We never sell your location. You can switch it off any time.'],
      ]}
    />
  );
  return { ask, sheet };
}

/** Before the first notification request, after a booking or a ticket. Shown once. */
export function useAskPush() {
  const [open, setOpen] = useState(false);
  const offer = useCallback(async () => {
    if (Platform.OS === 'web' || (await pushAllowed()) || (await getFlag('askedPush'))) return;
    setOpen(true);
  }, []);
  const finish = async (allow: boolean) => {
    setOpen(false);
    await setFlag('askedPush');
    if (allow) await askPush();
  };
  const sheet = (
    <AskSheet
      visible={open}
      title="Hear it the moment it happens"
      allow="Allow notifications"
      onAllow={() => finish(true)}
      onLater={() => finish(false)}
      art={
        <View style={{ height: 250, borderRadius: R.panel, backgroundColor: C.sunk, paddingHorizontal: 20, justifyContent: 'center', gap: 12 }} accessible accessibilityLabel="Examples of notifications">
          <Sample icon="car" dark title="Your driver is on the way" body="Car and plate in the note" />
          <Sample icon="clock" title="Time to leave" body="Maiden Tower at 11:00" />
        </View>
      }
      points={[
        ['bell', 'Offers and arrivals', 'New prices, your driver on the way, a change in your booking.'],
        ['clock', 'Time to leave', 'A reminder before a ticket time or a pickup.'],
        ['shield', 'Nothing else', 'No advertising unless you ask for deals.'],
      ]}
    />
  );
  return { offer, sheet };
}

function Sample({ icon, title, body, dark }: { icon: IconName; title: string; body: string; dark?: boolean }) {
  return (
    <View style={[s.soft, s.row, { borderRadius: R.card, paddingHorizontal: 14, paddingVertical: 12, gap: 12 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: dark ? C.ink : C.gold, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={20} color={dark ? C.white : C.ink} />
      </View>
      <View>
        <T size={15} w={600}>{title}</T>
        <T size={13} color={C.muted}>{body}</T>
      </View>
    </View>
  );
}
