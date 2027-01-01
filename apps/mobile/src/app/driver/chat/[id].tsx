import { useLocalSearchParams } from 'expo-router';
import { ChatThread } from '@/components/Chat';
import { Screen, TopBar } from '@/components/ui';

/** The driver's side of the ride chat. The traveller's phone stays hidden; this is how to reach them. */
export default function DriverChat() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const who = name?.slice(0, 40) || 'the traveller';
  return (
    <Screen scroll={false} pad={0} gap={0} header={<TopBar title={`Chat with ${who}`} />}>
      <ChatThread bookingId={String(id)} other={who} quick={['I am on my way', 'I have arrived at the pickup', 'I am 5 minutes away', 'Where are you?']} />
    </Screen>
  );
}
