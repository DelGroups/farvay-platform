import { Image } from 'expo-image';
import { View } from 'react-native';
import { Icon, T } from '@/components/ui';
import type { Author } from '@/lib/lobby';
import { API_BASE, SITE_HOST } from '@/lib/config';
import { lobbyPicUrl } from '@/lib/photoUrl';
import { C } from '@/lib/theme';

/** Generated sample faces (not real people) for the Lobby's sample travellers, as on the approved design. Real people show initials until the server has their photo. */
const SAMPLE_FACES: Record<string, number> = {
  aiko: require('../../../assets/lobby/aiko.webp'),
  anna: require('../../../assets/lobby/anna.webp'),
  farid: require('../../../assets/lobby/farid.webp'),
  jonas: require('../../../assets/lobby/jonas.webp'),
  leyla: require('../../../assets/lobby/leyla.webp'),
  mariam: require('../../../assets/lobby/mariam.webp'),
  sofia: require('../../../assets/lobby/sofia.webp'),
  tomas: require('../../../assets/lobby/tomas.webp'),
};

/** A person's round picture, or their initials on their own colour; a green tick when their identity is checked. */
export function Avatar({ a, size = 44, ring }: { a: Pick<Author, 'initials' | 'idChecked' | 'avatarUrl' | 'name'> & { handle?: string; sample?: boolean }; size?: number; ring?: boolean }) {
  const pic = lobbyPicUrl(a.avatarUrl, API_BASE, SITE_HOST);
  const face = pic ? { uri: pic } : a.sample && a.handle ? SAMPLE_FACES[a.handle] : undefined;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`${a.name}${a.idChecked ? ', identity checked' : ''}`} accessible>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2.5 : 0, borderColor: C.ink }}>
        {face ? <Image source={face} style={{ width: size, height: size }} contentFit="cover" /> : <T size={size > 56 ? 20 : 15} w={700} color={C.white}>{a.initials}</T>}
      </View>
      {a.idChecked ? (
        <View style={{ position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: C.ok, borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={11} color={C.white} width={3} />
        </View>
      ) : null}
    </View>
  );
}
