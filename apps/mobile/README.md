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

### The driver app

The same code also builds **Ride2Room Driver**, a separate simple app for transfer companies' drivers (design round 2, approved by Del
on 2027-01-01). `app.config.ts` switches name, icon scheme and bundle id when `APP_VARIANT=driver`:

```sh
npm run start:driver      # Expo Go, driver app
npm run export:driver     # web build in dist-driver/
```

It signs in with the company's work email (partner team) and uses the partner API: new requests with a countdown, price with the
bags confirmed first, booked rides, give a ride to a driver and car, the ride steps with the traveller's 4-digit code, money (owner only).
A team member with the **driver** role, once the office links their sign-in to their driver name, sees only "Your rides"
(`/api/v1/partner/driver/rides`) and moves only those rides. Traveller and driver chat about a paid ride
(`/api/v1/bookings/{id}/messages`); phone numbers stay hidden.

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

Push from the server (needs `POST /api/v1/me/devices` and the Expo account; reminders are local notifications for now), our own
store builds (need Apple and Google developer accounts), Google Maps keys (Expo Go shows Apple Maps on iPhone), in-app walking
directions (Navigation SDK), chat translation and push for new messages, a linking control for drivers in the partner panel (design), Apple and Google sign-in (keys), and Community (waits for the social API). Pay in the car and Apple Pay show
as "comes with the payment provider".
