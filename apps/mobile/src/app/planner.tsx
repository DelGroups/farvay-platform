import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Card, MainButton, Note, Screen, T, TopBar } from '@/components/ui';
import { IMG } from '@/lib/images';
import { openSite } from '@/lib/site';
import { C } from '@/lib/theme';

/** The trip planner lives on the site (W35/W36, approved); the app's own planner screen follows its round-2 design. */
export default function Planner() {
  return (
    <Screen header={<TopBar title="Plan a trip" />} footer={<MainButton label="Open the planner" onPress={() => openSite('/plan')} />}>
      <Card>
        <Image source={IMG.azmap} style={{ height: 200 }} contentFit="cover" accessibilityLabel="Map of Azerbaijan" />
      </Card>
      <T size={24} w={700}>Towns, nights and drives in one plan</T>
      <T size={15} color={C.muted}>Pick the towns, the nights in each and the days out. Then ask drivers and hotels for the open parts in one go, with one price for the whole trip.</T>
      <Note>The planner opens inside the app with your same account.</Note>
      <Card onPress={() => router.push('/day')} style={{ padding: 16, gap: 4 }} label="Your days in Baku">
        <T size={17} w={600}>Your days in Baku</T>
        <T size={13} color={C.muted}>What you booked, hour by hour, with the walk between places.</T>
      </Card>
    </Screen>
  );
}
