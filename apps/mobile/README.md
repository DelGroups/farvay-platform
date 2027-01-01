# Ride2Room app (Android and iOS)

The traveller app, built with Expo (SDK 58, React Native 0.88) from the design Del approved on 2027-01-01
(canvas https://claude.ai/artifact/9GUByu7htoWPCqNK8XLPKT). It uses the **same public API as the site**
(`/api/v1`, sign-in at `/api/auth` with the email code, session sent as `Authorization: Bearer`).

This folder is its own npm project with its own lockfile, so the site's install and checks stay as they are.

## Run it

```sh
cd apps/mobile
npm ci
npx expo start          # scan the QR code with Expo Go (iPhone camera or the Expo Go app on Android)
npx expo start --web    # a quick look in the browser (developer tool only; maps show the stand-in picture)
```

The app talks to `extra.apiBase` in `app.json` (https://ride2room.com). Everything runs inside the free Expo Go app:
no native code of our own yet.

## Checks

`npm run typecheck`, `npm run lint`, `npm test` (pure helpers: money, Baku time, luggage points). CI runs them in the "Mobile app" job.

## Rules the code keeps (HANDOFF.md of the design thread)

- Look: Onest, white + navy `#0B1B3F`, gold only for the way, one navy main button per screen, soft shadow, no outlines.
- Bags are asked by number AND size; a car class over its published limit is blocked with a reason; the app never picks a car.
- Payments open the payment provider's hosted page (`expo-web-browser`); card data never touches the app.
- Chista only reads a sentence into a draft; she never books or pays. Company and traveller text is shown as plain text.
- Rules (cancel times, prices, limits) are read from the API, not written into the app.
- The session token lives in the phone's keychain (`expo-secure-store`); paid ticket codes are kept on the phone for offline use and
  forgotten on sign-out.

## Not yet

Push notifications (needs a small server part), our own store builds (need Apple and Google developer accounts), Google Maps keys
(Expo Go shows Apple Maps on iPhone), in-app walking directions (Navigation SDK), the screens of design round 2 (pay, hotel, tour and
day detail, chat), the driver app, and Community (design not approved). Hotels, tours and the planner open the site's approved pages
inside the app until their own screens are designed.
