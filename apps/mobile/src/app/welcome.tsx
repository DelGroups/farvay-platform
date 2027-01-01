import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Logo } from '@/components/Logo';
import { T } from '@/components/ui';
import { IMG } from '@/lib/images';
import { setFlag } from '@/lib/store';
import { C, CONTROL, R, RAISED } from '@/lib/theme';

/**
 * First start. Sign-in is the email code today. Apple and Google buttons join this screen once their app keys exist
 * (the site hides them the same way until then). "Look around first" is the guest path: prices and places need no account.
 */
export default function Welcome() {
  async function email() {
    await setFlag('welcomed');
    router.replace('/sign-in?next=/');
  }
  async function look() {
    await setFlag('welcomed');
    router.replace('/');
  }
  return (
    <View style={{ flex: 1, backgroundColor: C.white }}>
      <View style={{ height: 400 }}>
        <Image source={IMG.flame} style={{ position: 'absolute', inset: 0 }} contentFit="cover" contentPosition={{ left: '62%', top: '50%' }} accessibilityLabel="Baku seafront with the Flame Towers" />
        <LinearGradient colors={['rgba(255,255,255,0)', C.white]} locations={[0.55, 1]} style={{ position: 'absolute', inset: 0 }} />
      </View>
      <SafeAreaView edges={['bottom']} style={{ flex: 1, paddingHorizontal: 24, paddingBottom: 12, gap: 12, marginTop: -24 }}>
        <Logo height={30} />
        <T size={28} w={700} a11y="header" style={{ marginTop: 8, letterSpacing: -0.8 }}>Your ride, your room and your tickets in Baku.</T>
        <T size={17} color={C.muted} style={{ marginBottom: 8 }}>Say what you need. Local drivers and hotels answer with their price, and you choose.</T>
        <View style={{ flex: 1 }} />
        <Big label="Continue with email" onPress={email} />
        <Pressable onPress={look} accessibilityRole="button" style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <T size={17} w={600}>Look around first</T>
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

function Big({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ height: CONTROL, borderRadius: R.pill, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', boxShadow: RAISED, opacity: pressed ? 0.88 : 1 })}>
      <T size={17} w={600} color={C.white}>{label}</T>
    </Pressable>
  );
}
