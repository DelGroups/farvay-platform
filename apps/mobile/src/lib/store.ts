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

/** Paid tickets are kept on the phone so they open with no internet (an app-only advantage in the design). */
const TICKETS_KEY = 'r2r.tickets.v1';
export type SavedTicket = { orderId: string; ref: string; place: string; placeId: string; day: string; time: string | null; people: number; code: string; savedAt: string };

export async function savedTickets(): Promise<SavedTicket[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(TICKETS_KEY)) ?? '[]') as SavedTicket[];
  } catch {
    return [];
  }
}
export async function saveTickets(list: SavedTicket[]): Promise<void> {
  const old = await savedTickets();
  const byId = new Map(old.map((t) => [`${t.orderId}:${t.code}`, t]));
  for (const t of list) byId.set(`${t.orderId}:${t.code}`, t);
  // Keep only tickets from the last 30 days and later: personal data is kept to the minimum.
  const cutoff = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  await AsyncStorage.setItem(TICKETS_KEY, JSON.stringify([...byId.values()].filter((t) => t.day >= cutoff)));
}
/** On sign-out the phone forgets the traveller's tickets too. */
export async function forgetAll(): Promise<void> {
  await AsyncStorage.removeItem(TICKETS_KEY);
}
