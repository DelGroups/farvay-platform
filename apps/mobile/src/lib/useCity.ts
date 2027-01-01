import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { pickCity, type Destinations } from './destinations';
import { useApi } from './useApi';

const KEY = 'r2r.city';

export async function chooseCity(id: string) {
  await AsyncStorage.setItem(KEY, id);
}

/** The traveller's city (ADR 0053): the one they chose, kept on the phone, from the site's list of live cities. */
export function useCity() {
  const { data } = useApi<Destinations>('/api/v1/destinations');
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(KEY).then(setChosen).catch(() => {});
  }, []);
  return { city: pickCity(data?.cities, chosen), cities: data?.cities ?? [] };
}
