import { Redirect, Stack } from 'expo-router';
import { Loading, MainButton, Note, Screen, T } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/lib/auth';
import type { PartnerMe } from '@/lib/driver';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/**
 * The driver app (design page "Driver app"). Sign-in is the same email code; the email must be on a transfer company's
 * team in the partner panel. Until the site links a driver to their own sign-in, a team email opens the app.
 */
export default function DriverLayout() {
  const { ready, me, signOut } = useAuth();
  const p = useApi<PartnerMe>(me ? '/api/v1/partner/me' : null);
  if (!ready) return null;
  if (!me) return <Redirect href="/sign-in?next=/driver" />;
  if (p.loading && !p.data) return <Screen><Loading /></Screen>;
  if (!p.data || p.data.company.service !== 'transfer')
    return (
      <Screen footer={<MainButton label="Sign in with another email" onPress={signOut} />}>
        <Logo height={24} />
        <T size={28} w={700} a11y="header">This email is not on a driver team</T>
        <Note tone={p.error?.status === 0 ? 'bad' : 'quiet'}>
          {p.error?.status === 0 ? 'No internet. Connect and try again.' : `Signed in as ${me.email}. Ask your company to add this email to its team in the Ride2Room partner panel, or sign in with the email they added.`}
        </Note>
        <T size={13} color={C.muted}>Companies join Ride2Room at ride2room.com/partner.</T>
      </Screen>
    );
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.white } }} />;
}
