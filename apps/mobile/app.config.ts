import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Two apps from one code base (Expo "app variants"): the traveller app (default) and the simple driver app
 * (APP_VARIANT=driver). Each has its own name, store id and permission text; screens share the same look and API.
 */
const DRIVER_LOCATION = 'Ride2Room Driver shares where your car is with your passenger between "on the way" and pickup, and shows your pickups on the map.';

export default ({ config }: ConfigContext): ExpoConfig => {
  const base = config as ExpoConfig;
  if (process.env.APP_VARIANT !== 'driver') return { ...base, extra: { ...base.extra, variant: 'traveller' } };
  return {
    ...base,
    name: 'Ride2Room Driver',
    slug: 'ride2room-driver',
    scheme: 'ride2room-driver',
    ios: { ...base.ios, bundleIdentifier: 'com.ride2room.driver', infoPlist: { ...base.ios?.infoPlist, NSLocationWhenInUseUsageDescription: DRIVER_LOCATION } },
    android: { ...base.android, package: 'com.ride2room.driver' },
    plugins: (base.plugins ?? []).map((p) => (Array.isArray(p) && p[0] === 'expo-location' ? ['expo-location', { locationWhenInUsePermission: DRIVER_LOCATION }] : p)),
    extra: { ...base.extra, variant: 'driver' },
  };
};
