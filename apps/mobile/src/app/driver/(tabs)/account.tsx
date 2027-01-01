import { View } from 'react-native';
import { Logo } from '@/components/Logo';
import { Badge, Card, Hair, ListRow, Note, Screen, SoftButton, T, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import type { PartnerCar, PartnerDriver, PartnerMe } from '@/lib/driver';
import { carClass } from '@/lib/format';
import { openSite } from '@/lib/site';
import { C } from '@/lib/theme';
import { useApi } from '@/lib/useApi';

type AutoRules = { rules: { on: boolean } | null };

/** Account (design DAccount): company and role, the team's cars with their checks, automatic price, help and sign-out. */
export default function DriverAccount() {
  const { me, signOut } = useAuth();
  const p = useApi<PartnerMe>('/api/v1/partner/me');
  const fleet = useApi<{ cars: PartnerCar[]; drivers: PartnerDriver[] }>('/api/v1/partner/cars');
  const auto = useApi<AutoRules>('/api/v1/partner/auto-prices');
  const autoOn = Boolean(auto.data?.rules?.on);
  return (
    <Screen gap={16}>
      <T size={32} w={700} a11y="header">Account</T>
      {p.data ? (
        <Card style={{ padding: 16, gap: 4 }}>
          <T size={20} w={700}>{p.data.company.name}</T>
          <T size={15} color={C.muted}>{`${me?.email ?? ''} · ${p.data.role}`}</T>
          {p.data.company.sample ? <Badge label="Sample company" tone="quiet" /> : null}
        </Card>
      ) : null}
      <T size={17} w={600} a11y="header">Cars</T>
      <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
        {(fleet.data?.cars ?? []).map((c, i) => (
          <View key={c.id}>
            {i ? <Hair /> : null}
            <View style={[s.row, { minHeight: 60, gap: 12 }]}>
              <View style={{ flex: 1 }}>
                <T size={15} w={600}>{`${c.model}, ${c.year}`}</T>
                <T size={13} color={C.muted}>{`${carClass(c.car, c.level)} · ${c.plate} · ${c.seats} seats`}</T>
              </View>
              <Badge label={c.status === 'ready' ? 'Checked' : 'Being checked'} tone={c.status === 'ready' ? 'ok' : 'gold'} />
            </View>
          </View>
        ))}
        {fleet.data && !fleet.data.cars.length ? <T size={15} color={C.muted}>No cars yet.</T> : null}
      </Card>
      <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
        <ListRow icon="spark" title="Automatic price" note={autoOn ? 'On · sent only when the bags fit the class' : 'Off · you send each price yourself'} onPress={() => openSite('/partner')} />
        <Hair />
        <ListRow icon="users" title="Drivers on the team" note={`${fleet.data?.drivers.length ?? 0} drivers`} onPress={() => openSite('/partner')} />
        <Hair />
        <ListRow icon="shield" title="Documents" note="Licence, insurance and car photos in the partner panel" onPress={() => openSite('/partner')} />
        <Hair />
        <ListRow icon="help" title="Help" note="Chat with support" onPress={() => openSite('/account#help')} />
      </Card>
      <Note>Ride alerts: keep the app open and online. Loud alerts on a locked phone come with push notifications.</Note>
      <SoftButton label="Sign out" onPress={signOut} />
      <View style={{ alignItems: 'center', paddingTop: 8 }}>
        <Logo height={18} />
        <T size={13} color={C.muted}>Driver app</T>
      </View>
    </Screen>
  );
}
