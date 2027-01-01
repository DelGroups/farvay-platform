import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Linking from 'expo-linking';
import { createContext, useContext } from 'react';
import { Platform } from 'react-native';
import { bakuTime, bagWords, carClass } from './format';

/** Shapes of the partner API (/api/v1/partner/*) that the driver app reads. Traveller names show only once paid. */
export type Luggage = { cabin: number; medium: number; large: number; xl: number; special: { kind: string }[] } | null;
export type PartnerRequest = {
  id: string; ref: string; mode: 'offers' | 'fixed' | 'now'; from: string; to: string | null; pickupAt: string; car: string; level: string;
  people: number; bags: number; luggage: Luggage; kind: 'transfer' | 'hourly'; hours: number | null; trip: string; offersCloseAt: string;
  km: number | null; minutes: number | null; fixedPrice: number | null; note: string | null; flight: string | null;
  myOffer: { id: string; total: number; status: string } | null; fromRules: { total: number } | null;
};
export type PartnerBooking = {
  id: string; ref: string; status: string; total: number; currency: string; car: { model: string; year: number };
  luggageToConfirm: boolean; luggageConfirmedAt: string | null; ride: PartnerRequest; passenger: { name: string | null; phone: string | null };
  driveBy: { step: 'assigned' | 'on_way' | 'arrived' | 'on_board' | 'done' | null; carId: string | null; driverId: string | null; leg: number | null };
  history: { text: string; by: string; at: string }[];
};
export type PartnerCar = { id: string; model: string; plate: string; year: number; car: string; level: string; seats: number; status: string };
export type PartnerDriver = { id: string; name: string; about: string };
export type PartnerMe = { company: { id: string; name: string; service: string; sample: boolean }; role: string; email: string; rules: Record<string, unknown> };

/** The car must meet the level asked for (approved classes: Economy 2018+, Comfort 2021+, Premium 2024+). */
export const LEVEL_YEAR: Record<string, number> = { economy: 2018, comfort: 2021, premium: 2024 };
export const carFits = (c: PartnerCar, r: PartnerRequest) => c.status === 'ready' && c.car === r.car && c.year >= (LEVEL_YEAR[r.level] ?? 2018);

export const rideLine = (r: PartnerRequest) => `${r.people} ${r.people === 1 ? 'person' : 'people'} · ${bagWords(r.luggage)}`;
export const askedFor = (r: PartnerRequest) => carClass(r.car, r.level);
export const whenLine = (r: PartnerRequest) => (r.mode === 'now' ? 'now' : bakuTime(r.pickupAt));

/** Hand the route to Google Maps or Waze (design DPickup). The place name is the traveller's text: it is only encoded into the link. */
export function openNav(app: 'google' | 'waze', place: string) {
  const q = encodeURIComponent(`${place}, Baku`);
  const url = app === 'waze' ? `https://waze.com/ul?q=${q}&navigate=yes` : Platform.OS === 'ios' ? `comgooglemaps://?daddr=${q}&directionsmode=driving` : `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`));
}

/** Online means ride requests are checked every few seconds and a new one alerts the driver. Kept on the phone only. */
const ONLINE = 'r2r.driver.online';
export async function getOnline(): Promise<boolean> {
  return (await AsyncStorage.getItem(ONLINE)) === '1';
}
export async function setOnline(on: boolean): Promise<void> {
  await AsyncStorage.setItem(ONLINE, on ? '1' : '0');
}
const PASSED = 'r2r.driver.passed';
export async function passedIds(): Promise<string[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(PASSED)) ?? '[]') as string[];
  } catch {
    return [];
  }
}
export async function pass(id: string): Promise<void> {
  const list = (await passedIds()).filter((x) => x !== id).slice(-200);
  await AsyncStorage.setItem(PASSED, JSON.stringify([...list, id]));
}

/** "1:40" until a time, or "2 h" when far off. */
export function left(iso: string, now: number): string {
  const s = Math.max(0, Math.round((new Date(iso).getTime() - now) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** When the ride was marked done, from the booking's own history (the event table). */
export function doneAt(b: PartnerBooking): string | null {
  return b.history.findLast((h) => h.text === 'Ride done')?.at ?? null;
}

/** One ride given to a driver's own sign-in (GET /api/v1/partner/driver/rides). First name only: no phone, email or code. */
export type DriverRide = {
  bookingId: string; ref: string; status: 'paid' | 'completed'; step: 'assigned' | 'on_way' | 'arrived' | 'on_board' | 'done'; leg: number;
  kind: string; from: string; to: string | null; stops: unknown; pickupAt: string; returnAt: string | null; hours: number | null;
  flight: string | null; people: number; childSeats: { baby: number; toddler: number; booster: number } | null; luggage: Luggage | null; note: string | null; traveller: string;
  car: { id: string; model: string; plate: string }; links: { step: string; position: string; messages: string };
};

/** True when this sign-in is a linked driver (own rides only); false for the owner and office. */
export const DriverRole = createContext(false);
export const useIsDriver = () => useContext(DriverRole);

/** "1 baby seat, 1 booster" from the request's child seats, or '' when none. */
export function seatWords(c: DriverRide['childSeats']): string {
  if (!c) return '';
  return ([['baby', 'baby seat'], ['toddler', 'toddler seat'], ['booster', 'booster']] as const)
    .filter(([k]) => c[k] > 0)
    .map(([k, w]) => `${c[k]} ${w}${c[k] > 1 ? 's' : ''}`)
    .join(', ');
}
