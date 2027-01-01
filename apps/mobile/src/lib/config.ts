import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * The public API the site uses too (same API for site, apps and AI agents). Set in app.json extra.apiBase.
 * The web preview (a developer tool only) calls its own origin, which forwards /api to the site.
 */
const configured = String((Constants.expoConfig?.extra as { apiBase?: string } | undefined)?.apiBase ?? 'https://ride2room.com').replace(/\/$/, '');
export const API_BASE: string = Platform.OS === 'web' ? '' : configured;

/** Which of the two apps this build is (app.config.ts): the traveller app or the driver app. */
export const IS_DRIVER = (Constants.expoConfig?.extra as { variant?: string } | undefined)?.variant === 'driver';
