import * as Location from 'expo-location';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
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

/** "At work" switches itself off after this long with no ride of yours in progress, or this long in the background. */
export const AT_WORK_IDLE_MS = 4 * 3600_000;
export const AT_WORK_AWAY_MS = 30 * 60_000;

/**
 * A linked driver's "At work" (site ADR 0047): while on, the phone sends where it is to the company's live map every
 * 30 seconds (POST /api/v1/partner/driver/position); switching off, or the automatic stop, sends DELETE so the map
 * forgets it at once. Foreground permission only.
 */
export function useAtWork(on: boolean, busy: boolean, ask: () => Promise<boolean>, stop: (why: string) => void) {
  const url = '/api/v1/partner/driver/position';
  useEffect(() => {
    if (!on || Platform.OS === 'web') return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    let last = 0;
    ask().then(async (ok) => {
      if (cancelled) return;
      if (!ok) return stop('Location is off for Ride2Room, so your company can’t see you. Allow it in the phone’s settings.');
      const w = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 30_000, distanceInterval: 50 }, (p) => {
        if (cancelled || Date.now() - last < 25_000) return;
        last = Date.now();
        api(url, { method: 'POST', body: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.min(100_000, p.coords.accuracy ?? 100) } }).catch(() => {});
      });
      if (cancelled) w.remove();
      else sub = w;
    });
    return () => {
      cancelled = true;
      sub?.remove();
      api(url, { method: 'DELETE' }).catch(() => {});
    };
  }, [on, ask, stop]);

  // The automatic stop: hours without a ride in progress, or a long time away from the app.
  const since = useRef(0);
  useEffect(() => {
    if (on) since.current = Date.now();
  }, [on, busy]);
  useEffect(() => {
    if (!on) return;
    let away = 0;
    const t = setInterval(() => {
      if (!busy && Date.now() - since.current > AT_WORK_IDLE_MS) stop('“At work” switched off by itself after 4 hours without a ride.');
    }, 60_000);
    const a = AppState.addEventListener('change', (st) => {
      if (st !== 'active') away = Date.now();
      else if (away && Date.now() - away > AT_WORK_AWAY_MS) stop('“At work” switched off by itself while the app was closed.');
      else away = 0;
    });
    return () => {
      clearInterval(t);
      a.remove();
    };
  }, [on, busy, stop]);
}
