import * as Location from 'expo-location';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from './api';

/**
 * While `on` (between "on the way" and pickup), the phone sends where it is to `url` every 10 seconds; the server keeps
 * only the newest reading. Foreground permission only. Stops when the screen closes or the step moves on, also when that
 * happens while the permission prompt or the watch is still starting.
 */
export function useSharePosition(on: boolean, url: string | null, ask: () => Promise<boolean>) {
  useEffect(() => {
    if (!on || !url || Platform.OS === 'web') return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    let last = 0;
    ask().then(async (ok) => {
      if (!ok || cancelled) return;
      const w = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 20 }, (p) => {
        if (cancelled || Date.now() - last < 9_000) return;
        last = Date.now();
        api(url, { method: 'POST', body: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.min(100_000, p.coords.accuracy ?? 50) } }).catch(() => {});
      });
      if (cancelled) w.remove();
      else sub = w;
    });
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [on, url, ask]);
}
