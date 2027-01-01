import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { useIsDriver } from '@/lib/driver';
import { TabBar, type Tabs as TabList } from '@/components/TabBar';

const DRIVER_TABS: TabList = {
  index: { label: 'Home', icon: 'home' },
  rides: { label: 'Rides', icon: 'car' },
  earnings: { label: 'Earnings', icon: 'wallet' },
  account: { label: 'Account', icon: 'user' },
};

export default function DriverTabs() {
  // A linked driver has no company screens (requests, prices, money): only their own rides.
  const isDriver = useIsDriver();
  if (isDriver) return <Redirect href="/driver/mine" />;
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} tabs={DRIVER_TABS} />}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="rides" options={{ title: 'Rides' }} />
      <Tabs.Screen name="earnings" options={{ title: 'Earnings' }} />
      <Tabs.Screen name="account" options={{ title: 'Account' }} />
    </Tabs>
  );
}
