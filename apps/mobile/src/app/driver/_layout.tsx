import { Redirect, Stack } from 'expo-router';
import { Loading, MainButton, Note, Screen, SoftButton, T } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/lib/auth';
import { DriverRole, type DriverRide, type PartnerMe } from '@/lib/driver';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

/**
 * The driver app (design page "Driver app"). Sign-in is the same email code; the email must be on a transfer company's
 * team in the partner panel. The owner and office see the whole company (requests, prices, every ride, money). A team
 * member with the driver role sees only the rides given to them, once the company has linked their sign-in to their
 * driver name (ADR 0042); the server enforces this, the app only shows the right screens.
 */
export default function DriverLayout() {
  const { ready, me, signOut } = useAuth();
  const p = useApi<PartnerMe>(me ? '/api/v1/partner/me' : null);
  const isDriver = p.data?.role === 'driver' && p.data.company.service === 'transfer';
  const mine = useApi<{ rides: DriverRide[] }>(isDriver ? '/api/v1/partner/driver/rides' : null);
  if (!ready) return null;
  if (!me) return <Redirect href="/sign-in?next=/driver" />;
  if ((p.loading && !p.data) || (isDriver && mine.loading && !mine.data)) return <Screen><Loading /></Screen>;
  if (isDriver && !mine.data)
    return (
      <Screen footer={<MainButton label="Sign in with another email" onPress={signOut} />}>
        <Logo height={24} />
        <T size={28} w={700} a11y="header">{mine.error?.code === 'no_driver_profile' ? 'Almost there' : 'Your rides could not load'}</T>
        <Note tone={mine.error?.code === 'no_driver_profile' ? 'quiet' : 'bad'}>
          {mine.error?.code === 'no_driver_profile'
            ? `Signed in as ${me.email}. Ask your company's office to link this sign-in to your driver name in the partner panel. Then your rides show here.`
            : mine.error?.status === 0 ? 'No internet. Connect and try again.' : (mine.error?.message ?? 'Try again in a moment.')}
        </Note>
        <SoftButton label="Try again" onPress={() => mine.reload()} />
      </Screen>
    );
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
  return (
    <DriverRole.Provider value={isDriver}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.white } }} />
    </DriverRole.Provider>
  );
}
