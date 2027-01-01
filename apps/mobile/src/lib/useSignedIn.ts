import { router, usePathname } from 'expo-router';
import { useAuth } from './auth';

/** Returns a function that runs `fn` when signed in, or opens sign-in first and comes back. */
export function useSignedIn() {
  const { me } = useAuth();
  const here = usePathname();
  return (fn: () => void) => {
    if (me && !me.guest) fn();
    else router.push({ pathname: '/sign-in', params: { next: here } });
  };
}
