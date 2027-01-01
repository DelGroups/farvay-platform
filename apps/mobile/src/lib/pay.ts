import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';

/** Only our own site's pay pages (and, once chosen, the payment provider's host) may open in the pay sheet. */
const SITE = String((Constants.expoConfig?.extra as { apiBase?: string } | undefined)?.apiBase ?? 'https://ride2room.com');
const ALLOWED_HOSTS = new Set([new URL(SITE).host]);
export function payUrlOk(u: string): boolean {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && ALLOWED_HOSTS.has(x.host);
  } catch {
    return false;
  }
}

/**
 * Payment goes through the payment provider's hosted page (ADR 0002): card data never touches the app or our servers.
 * The page opens in the phone's secure browser sheet; when it closes, the caller reads the booking again.
 */
export async function openPayment(continueUrl: string): Promise<void> {
  if (!payUrlOk(continueUrl)) throw new Error('The payment link is not valid. Nothing was charged.');
  await WebBrowser.openAuthSessionAsync(continueUrl, 'ride2room://paid');
}
