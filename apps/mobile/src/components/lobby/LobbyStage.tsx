import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { T } from '@/components/ui';
import { IMG } from '@/lib/images';
import { C } from '@/lib/theme';

/** Lobby belongs to every place, not one city: the stage changes slowly between places. One still picture when reduced motion is on. */
const PLACES = [
  { img: IMG.sheki, name: 'Sheki' },
  { img: IMG.gabala, name: 'Gabala' },
  { img: IMG.mud, name: 'Gobustan' },
  { img: IMG.flame, name: 'Absheron' },
  { img: IMG.baku, name: 'Baku' },
];
const EVERY_MS = 7000;

export function LobbyStage() {
  const [i, setI] = useState(() => Math.floor(Math.random() * PLACES.length));
  const [still, setStill] = useState(true);
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled().then((r) => on && setStill(r)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (r) => setStill(r));
    return () => {
      on = false;
      sub.remove();
    };
  }, []);
  useEffect(() => {
    if (still) return;
    const t = setInterval(() => setI((n) => (n + 1) % PLACES.length), EVERY_MS);
    return () => clearInterval(t);
  }, [still]);
  const p = PLACES[i] ?? PLACES[0]!;
  return (
    <View style={{ height: 250 }}>
      <Image source={p.img} style={{ position: 'absolute', inset: 0 }} contentFit="cover" transition={still ? 0 : 900} accessibilityIgnoresInvertColors />
      <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(11,27,63,0.32)' }} />
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: 44, gap: 6 }}>
        <T size={44} w={700} color={C.white} a11y="header" style={{ fontSize: 96, lineHeight: 100, letterSpacing: -4, opacity: 0.92 }}>Lobby</T>
        <T size={17} color={C.white}>Where travellers meet before the trip, and tell about it after.</T>
      </View>
      <T size={12} color="rgba(255,255,255,0.85)" style={{ position: 'absolute', right: 16, top: 52 }}>{p.name}</T>
    </View>
  );
}
