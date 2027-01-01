import { useLocalSearchParams } from 'expo-router';
import { ReviewList } from '@/components/Reviews';
import { Loading, Note, Screen, T, TopBar } from '@/components/ui';
import type { PublicReviews } from '@/lib/offers';
import { useApi } from '@/lib/useApi';

/** All of a company's public reviews (no names, the month only), newest first. */
export default function CompanyReviews() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, loading, error } = useApi<PublicReviews & { company: { name: string } }>(`/api/v1/companies/${encodeURIComponent(String(id))}/reviews?limit=50`);
  return (
    <Screen header={<TopBar title="Reviews" />}>
      {loading && !data ? <Loading label="Loading reviews" /> : null}
      {error && !data ? <Note tone="bad">{error.status === 404 ? 'This company has no public reviews yet.' : error.message}</Note> : null}
      {data ? <T size={28} w={700} a11y="header">{data.company.name}</T> : null}
      {data ? <ReviewList data={data} /> : null}
    </Screen>
  );
}
