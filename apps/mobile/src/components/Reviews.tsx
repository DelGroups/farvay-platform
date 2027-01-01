import { View } from 'react-native';
import { Card, Star, T, s } from '@/components/ui';
import type { PublicReviews } from '@/lib/offers';
import { C } from '@/lib/theme';

/** Rating line and review cards from GET /api/v1/companies/{id}/reviews. Texts are travellers' and companies' words: plain text only. */
export function ReviewList({ data, fallback, max }: { data: PublicReviews | null; fallback?: { rating: number | null; reviews: number }; max?: number }) {
  const rating = data?.rating ?? fallback?.rating ?? null;
  const count = data?.reviews ?? fallback?.reviews ?? 0;
  const list = (data?.list ?? []).filter((x) => x.text).slice(0, max ?? 100);
  return (
    <View style={{ gap: 10 }}>
      {rating ? (
        <View style={[s.row, { gap: 6 }]}>
          <Star size={16} />
          <T size={15} w={600}>{rating.toFixed(1)}</T>
          <T size={15} color={C.muted}>{`· ${count} ${count === 1 ? 'review' : 'reviews'}`}</T>
        </View>
      ) : (
        <T size={15} color={C.muted}>New on Ride2Room: not enough reviews yet for a rating.</T>
      )}
      {data && !list.length && rating ? <T size={15} color={C.muted}>No written reviews yet, only stars.</T> : null}
      {list.map((x, i) => (
        <Card key={i} style={{ padding: 14, gap: 6 }}>
          <View style={[s.row, { gap: 2 }]} accessible accessibilityLabel={`${x.stars} of 5 stars`}>
            {Array.from({ length: x.stars }, (_, k) => <Star key={k} size={12} />)}
          </View>
          <T size={15}>{x.text}</T>
          {x.answer ? <T size={13} color={C.muted}>{`The company answered: ${x.answer}`}</T> : null}
          <T size={12} color={C.muted}>{x.by}</T>
        </Card>
      ))}
    </View>
  );
}
