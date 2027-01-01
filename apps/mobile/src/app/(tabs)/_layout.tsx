import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import { TabBar } from '@/components/TabBar';
import { useAuth } from '@/lib/auth';
import { getFlag } from '@/lib/store';

export default function TabsLayout() {
  const { ready, me } = useAuth();
  const [welcomed, setWelcomed] = useState<boolean | null>(null);
  useEffect(() => {
    getFlag('welcomed').then(setWelcomed);
  }, []);
  if (!ready || welcomed === null) return null;
  // First start: the welcome screen, unless the person is already signed in.
  if (!welcomed && !me) return <Redirect href="/welcome" />;
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" options={{ title: 'Explore' }} />
      <Tabs.Screen name="map" options={{ title: 'Map' }} />
      <Tabs.Screen name="chista" options={{ title: 'Chista' }} />
      <Tabs.Screen name="community" options={{ title: 'Community' }} />
      <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
    </Tabs>
  );
}
