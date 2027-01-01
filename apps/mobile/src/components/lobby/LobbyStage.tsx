import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import { T } from '@/components/ui';
import { IMG } from '@/lib/images';
import { C } from '@/lib/theme';

/**
 * Lobby belongs to every place, not one city (Del, 2027-01-01): like the site (STAGE_TOWNS), one town picked at random
 * on each visit, with no timer. The town's name is not shown on phones.
 */
const TOWNS = [
  IMG.baku,
  require('../../../assets/lobby/stage/sheki.webp'),
  require('../../../assets/lobby/stage/gabala.webp'),
  require('../../../assets/lobby/stage/quba.webp'),
  require('../../../assets/lobby/stage/shamakhi.webp'),
  require('../../../assets/lobby/stage/lankaran.webp'),
  require('../../../assets/lobby/stage/ganja.webp'),
];

export function LobbyStage() {
  const [pic] = useState(() => TOWNS[Math.floor(Math.random() * TOWNS.length)]);
  return (
    <View style={{ height: 250 }}>
      <Image source={pic} style={{ position: 'absolute', inset: 0 }} contentFit="cover" accessibilityIgnoresInvertColors />
      <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(11,27,63,0.32)' }} />
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: 44, gap: 6 }}>
        <T size={44} w={700} color={C.white} a11y="header" style={{ fontSize: 96, lineHeight: 100, letterSpacing: -4, opacity: 0.92 }}>Lobby</T>
        <T size={17} color={C.white}>Where travellers meet before the trip, and tell about it after.</T>
      </View>
    </View>
  );
}

/** The same credit line as the site's Lobby footer. */
export const LOBBY_CREDIT =
  'Photos: Diego Delso, Ludvig14, Asif Masimov and Sefer azeri (CC BY-SA 4.0), Gulustan (CC BY-SA 3.0), Peretz Partensky (CC BY-SA 2.0), cropped, via Wikimedia Commons; Zulfugar Karimov, isgandar Ganbarov, Tahir Xəlfəquliyev, Nilufar Jabrayilbayli, Ibrahim Dursunoglu and Ren Lavsad, Pexels. The picture of Baku is generated from a real photo. The faces of the sample travellers are generated pictures, not real people.';
