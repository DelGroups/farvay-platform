import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Card, Hair, Icon, ListRow, Note, Screen, SoftButton, T, TopBar, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { openSite } from '@/lib/site';
import { C, R } from '@/lib/theme';

/** Account. Privacy pages (view, export, delete data and what Chista remembers) open the site's own pages for now. */
export default function Account() {
  const { me, signOut, deleteAccount } = useAuth();
  const [sure, setSure] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const rows: [Parameters<typeof ListRow>[0]['icon'], string, string | undefined, (() => void) | undefined][] = [
    ['user', 'Personal details', me?.email, () => router.push('/account-pages/details')],
    ['users', 'Your Lobby profile', 'The name and words other travellers see', () => router.push('/lobby/me')],
    ['card', 'Payment methods and vouchers', 'Cards stay with the payment provider', () => router.push('/account-pages/payments')],
    ['bell', 'Notifications', 'Push and SMS on service day', () => router.push('/notifications')],
    ['spark', 'What Chista remembers about you', 'View, export or delete', () => router.push('/account-pages/privacy')],
    ['share', 'Export my data', 'A copy of everything we keep about you', () => router.push('/account-pages/privacy')],
    ['off', 'Offline tickets', 'Tickets you opened are kept on this phone', () => router.push('/trips')],
    ['globe', 'Language and currency', 'English and AZN, the only ones for now', undefined],
    ['help', 'Help', 'Something wrong with a booking? Our team answers', () => router.push('/help')],
    ['brief', 'Work with us as a driver or hotel', undefined, () => openSite('/partner-with-us')],
  ];
  return (
    <Screen header={<TopBar title="Account" />}>
      <Card style={[s.row, { padding: 16, gap: 14, backgroundColor: C.sunk, boxShadow: 'none' }]}>
        <View style={{ width: 56, height: 56, borderRadius: R.pill, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="user" size={26} />
        </View>
        <View style={{ flex: 1 }}>
          <T size={20} w={600}>{me?.name || 'Your name'}</T>
          <T size={15} color={C.muted} lines={1}>{me?.email ?? 'Not signed in'}</T>
        </View>
      </Card>
      <View>
        {rows.map(([icon, title, note, onPress], i) => (
          <View key={title}>
            {i ? <Hair /> : null}
            <ListRow icon={icon} title={title} note={note} onPress={onPress} />
          </View>
        ))}
      </View>
      {me ? (
        <>
          {sure ? <Note tone="bad">Your account will be deleted and you will be signed out everywhere. Signing in within 30 days brings it back.</Note> : null}
          {err ? <Note tone="bad">{err}</Note> : null}
          <SoftButton
            label={sure ? 'Yes, delete my account' : 'Delete my account'}
            danger
            onPress={async () => {
              if (!sure) return setSure(true);
              try {
                await deleteAccount();
                router.replace('/');
              } catch (e) {
                setErr((e as Error).message);
              }
            }}
          />
        </>
      ) : null}
      {me ? (
        <SoftButton
          label="Sign out"
          danger
          onPress={async () => {
            await signOut();
            router.replace('/');
          }}
        />
      ) : (
        <SoftButton primary label="Sign in" onPress={() => router.push('/sign-in')} />
      )}
    </Screen>
  );
}
