import { Screen, Note, T } from '@/components/ui';
import { C } from '@/lib/theme';

/** Placeholder only: the social design is not approved yet (Del, 2027-01-01). Nothing is shared from here. */
export default function Community() {
  return (
    <Screen>
      <T size={32} w={700} a11y="header">Community</T>
      <T size={15} color={C.muted}>Stories from real trips, travelling together and the people you follow will live here.</T>
      <Note>Coming soon. You choose what others see; nothing is shared until you switch it on.</Note>
    </Screen>
  );
}
