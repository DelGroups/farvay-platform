import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';

const SITE = String((Constants.expoConfig?.extra as { apiBase?: string } | undefined)?.apiBase ?? 'https://ride2room.com').replace(/\/$/, '');

/** Opens a page of ride2room.com inside the app, for steps the app has no own screen for yet (same account, same API). */
export function openSite(path: string) {
  return WebBrowser.openBrowserAsync(SITE + (path.startsWith('/') ? path : `/${path}`));
}

/** An address on ride2room.com, for pictures the site serves. */
export const siteUrl = (path: string) => SITE + path;
