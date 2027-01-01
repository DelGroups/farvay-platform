import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** The session token lives in the phone's keychain / keystore (SecureStore); the web preview uses local storage. */
const TOKEN_KEY = 'r2r.session';
export async function loadToken(): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(TOKEN_KEY) ?? null;
  return SecureStore.getItemAsync(TOKEN_KEY);
}
export async function saveToken(t: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (t) globalThis.localStorage?.setItem(TOKEN_KEY, t);
    else globalThis.localStorage?.removeItem(TOKEN_KEY);
    return;
  }
  if (t) await SecureStore.setItemAsync(TOKEN_KEY, t);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** Paid tickets are kept on the phone so they open with no internet (an app-only advantage in the design).
 * Each saved ticket carries its owner's id: only the signed-in traveller's tickets are shown, and a new person signing in,
 * a lapsed session or a sign-out wipes them. Android backup is off for the app (app.json allowBackup false). */
const TICKETS_KEY = 'r2r.tickets.v2';
export type SavedTicket = { userId: string; orderId: string; ref: string; place: string; placeId: string; day: string; time: string | null; people: number; code: string; savedAt: string; seat?: string | null };

async function allTickets(): Promise<SavedTicket[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(TICKETS_KEY)) ?? '[]') as SavedTicket[];
  } catch {
    return [];
  }
}
export async function savedTickets(userId: string | null | undefined): Promise<SavedTicket[]> {
  if (!userId) return [];
  return (await allTickets()).filter((t) => t.userId === userId);
}
export async function saveTickets(list: SavedTicket[]): Promise<void> {
  const byId = new Map((await allTickets()).map((t) => [`${t.orderId}:${t.code}`, t]));
  for (const t of list) byId.set(`${t.orderId}:${t.code}`, t);
  // Keep only tickets from the last 30 days and later: personal data is kept to the minimum.
  const cutoff = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  await AsyncStorage.setItem(TICKETS_KEY, JSON.stringify([...byId.values()].filter((t) => t.day >= cutoff)));
}
/** A refunded, cancelled or ended order: its codes leave the phone. */
export async function forgetOrder(orderId: string): Promise<void> {
  await AsyncStorage.setItem(TICKETS_KEY, JSON.stringify((await allTickets()).filter((t) => t.orderId !== orderId)));
}

/** Who was signed in last, so saved tickets still open at a gate with no internet. Only the id and email. */
const ME_KEY = 'r2r.me.v1';
export type CachedMe = { id: string; email: string };
export async function loadMe(): Promise<CachedMe | null> {
  try {
    return JSON.parse((await AsyncStorage.getItem(ME_KEY)) ?? 'null') as CachedMe | null;
  } catch {
    return null;
  }
}
export async function saveMe(me: CachedMe | null): Promise<void> {
  if (me) await AsyncStorage.setItem(ME_KEY, JSON.stringify({ id: me.id, email: me.email }));
  else await AsyncStorage.removeItem(ME_KEY);
}

/** The last list of trips, so bookings still show with no internet (Offline screen). Tied to its owner like the tickets. */
const TRIPS_KEY = 'r2r.trips.v1';
export async function saveTripsCache(userId: string, trips: unknown): Promise<void> {
  await AsyncStorage.setItem(TRIPS_KEY, JSON.stringify({ userId, trips, savedAt: new Date().toISOString() }));
}
export async function loadTripsCache<T>(userId: string | null | undefined): Promise<{ trips: T; savedAt: string } | null> {
  if (!userId) return null;
  try {
    const x = JSON.parse((await AsyncStorage.getItem(TRIPS_KEY)) ?? 'null') as { userId: string; trips: T; savedAt: string } | null;
    return x && x.userId === userId ? { trips: x.trips, savedAt: x.savedAt } : null;
  } catch {
    return null;
  }
}

/** Small first-run choices that are not personal: welcome seen, our own location and notification notes shown. */
export type Flag = 'welcomed' | 'askedLocation' | 'askedPush';
export async function getFlag(f: Flag): Promise<boolean> {
  return (await AsyncStorage.getItem(`r2r.flag.${f}`)) === '1';
}
export async function setFlag(f: Flag): Promise<void> {
  await AsyncStorage.setItem(`r2r.flag.${f}`, '1');
}

/** On sign-out, a lapsed session or another person signing in, the phone forgets the traveller's tickets, trips and name. */
export async function forgetAll(): Promise<void> {
  await AsyncStorage.multiRemove([TICKETS_KEY, ME_KEY, TRIPS_KEY, 'r2r.tickets.v1', 'r2r.driver.online', 'r2r.driver.passed']);
}

/** The last "let hotels offer" request, so the hotel tab can open its prices again. Only its id: the server checks who may read it. */
const HOTEL_ASK_KEY = 'r2r.hotelAsk';
export async function lastHotelAsk(): Promise<string | null> {
  return AsyncStorage.getItem(HOTEL_ASK_KEY);
}
export async function saveHotelAsk(id: string | null): Promise<void> {
  if (id) await AsyncStorage.setItem(HOTEL_ASK_KEY, id);
  else await AsyncStorage.removeItem(HOTEL_ASK_KEY);
}
