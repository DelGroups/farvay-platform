import { useLocalSearchParams } from 'expo-router';
import { ChatThread } from '@/components/Chat';
import { Screen, TopBar } from '@/components/ui';
import type { BookingAnswer } from '@/lib/types';
import { useApi } from '@/lib/useApi';

/** The traveller's chat with the driver of one paid ride (design "Chat"). */
export default function TravellerChat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data } = useApi<BookingAnswer>(`/api/v1/bookings/${encodeURIComponent(String(id))}`);
  const ride = data?.ride;
  const title = ride ? `Chat with ${ride.driver}` : 'Chat with your driver';
  return (
    <Screen scroll={false} pad={0} gap={0} header={<TopBar title={title} />}>
      <ChatThread bookingId={String(id)} other={ride?.driver ?? 'your driver'} quick={['I am at the meeting point', 'I need 5 more minutes', 'Where are you?']} />
    </Screen>
  );
}
