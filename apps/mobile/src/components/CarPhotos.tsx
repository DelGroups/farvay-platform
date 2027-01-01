import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { T } from '@/components/ui';
import { API_BASE } from '@/lib/config';
import { okPhotoUrl } from '@/lib/photoUrl';
import { loadToken } from '@/lib/store';
import { C, R } from '@/lib/theme';

export type CarPhoto = { name: string; url: string; width: number; height: number };

/**
 * The company's own photos of the car it offers (site ADR 0048): checked by the team, outside and inside, no number
 * plate before booking. Each address needs the traveller's sign-in, so the phone sends the token with it; on the web
 * preview the picture is fetched first, since an <img> can't carry it.
 */
export function CarPhotos({ photos: all, fallback }: { photos: CarPhoto[]; fallback: ReactNode }) {
  const photos = all.filter((p) => okPhotoUrl(p.url));
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [blobs, setBlobs] = useState<Record<string, string>>({});
  const key = photos.map((p) => p.url).join('|');
  useEffect(() => {
    let gone = false;
    const made: string[] = [];
    loadToken().then(async (t) => {
      if (gone) return;
      setToken(t);
      setReady(true);
      if (Platform.OS !== 'web' || !t) return;
      for (const p of photos) {
        const r = await fetch(API_BASE + p.url, { headers: { authorization: `Bearer ${t}` } }).catch(() => null);
        if (!r?.ok || gone) continue;
        const u = URL.createObjectURL(await r.blob());
        made.push(u);
        setBlobs((b) => ({ ...b, [p.url]: u }));
      }
    });
    return () => {
      gone = true;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
    // Fetch again only when the list of photos changes, not on every refresh of the offers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!ready) return <View style={{ height: 210, backgroundColor: C.sunk }} />;
  if (!token || !photos.length) return <>{fallback}</>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 12 }} style={{ backgroundColor: C.sunk }}>
      {photos.map((p) => {
        const h = 186;
        const w = Math.round((h * p.width) / Math.max(1, p.height));
        const source = Platform.OS === 'web' ? (blobs[p.url] ? { uri: blobs[p.url] } : null) : { uri: API_BASE + p.url, headers: { authorization: `Bearer ${token}` } };
        return (
          <View key={p.url} style={{ width: w, height: h, borderRadius: R.field, overflow: 'hidden', backgroundColor: C.track }}>
            {source ? <Image source={source} style={{ width: w, height: h }} contentFit="cover" cachePolicy="memory" accessibilityLabel={`The offered car: ${p.name}`} /> : null}
            <View style={{ position: 'absolute', left: 8, bottom: 8, backgroundColor: 'rgba(255,255,255,0.86)', borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
              <T size={11} color={C.muted}>{p.name}</T>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}
