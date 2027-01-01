import { router } from 'expo-router';
import { ApiError } from '@/lib/api';

/** Lobby makes your profile on first use from your account name. With no name yet, the server asks for one: open that step. */
export function askName(e: unknown): boolean {
  if (e instanceof ApiError && e.code === 'name_required') {
    router.push({ pathname: '/lobby/me', params: { first: '1' } });
    return true;
  }
  return false;
}
