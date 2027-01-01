# ADR 0029: The Baku map on the website is a guide, not live navigation

Status: accepted (2026-12-31)

## Context

Del approved the city companion map design (web frames W1 to W4) and said the website needs no route finding of its
own: it shows the places and draws the way, and does not navigate live. Maps and routes come from Google Maps Platform
(chosen 2026-12-25), but the key and billing are not set up yet. Google's terms forbid showing its routes on another
map.

## Decision

- `/baku/map` is a server-rendered page (`app/baku/map/route.ts`) from `content/baku-map.json`: 28 places in five
  groups (sights, eat, metro and bus, essentials, shopping), each with its own address `/baku/map#place-<id>`, its
  facts, its main action and its walk as written steps. `/baku/map.md` holds the same as text, and the page carries
  JSON-LD (`ItemList` of `TouristAttraction`, `Restaurant`, `Store` with coordinates and ticket offers).
- The page never asks where the visitor is. A walk starts at Fountains Square, or for sights also at Icherisheher
  metro. There is no live navigation and no "open in the app" button, since there is no app yet; the page says spoken
  turn-by-turn comes with the app.
- `/live/map.js` adds the map: pins, layers, pan and zoom, choosing a place by its address, the walk drawn as a line.
- Without a key the map is the stand-in drawn from OpenStreetMap data with walks by OSRM, credited on the map and in
  the footer. With `GOOGLE_MAPS_BROWSER_KEY` set at build time, the map is Google's (its logo and terms stay as Google
  draws them), places sit at their real coordinates and the line is Google's own walking route. A Google route is never
  drawn on the stand-in. The written steps stay the OSRM ones in both cases.
- "Get tickets" opens the ticket page for Maiden Tower, the Palace of the Shirvanshahs and the Carpet Museum (the only
  places with checked hours and prices); every other place offers "Get a car there", which opens the transfer page.
  Hours and prices of the other places are marked as samples.
- The page is linked from the Baku page (a second line under the services) and listed in `llms.txt`, the sitemap
  and the Home and Baku text twins, not in the top menu (Del wants a lean menu).
- Photos reuse the ticket page's photos with the same credit line.

## Consequences

- The browser key is public by nature: restrict it to the site's addresses and the Maps JavaScript API in Google
  Cloud before setting it.
- The stand-in map is a picture of central Baku only; places outside it need a new picture or the Google map.
- Real hours and prices for the sample places, more places and other cities come later.

## Change, 2027-01-01 (Del)

A place shows only its pin and short facts. The way on foot (steps and the line on the map, or Google's walking route when the key is set) appears only after the visitor presses **Directions**, a native disclosure; closing it takes the line away. The steps stay in the page's HTML, so agents still read them.

## Change, 2027-01-01 (Del): the way starts where the visitor is

Del: pressing Directions should find where the visitor is and show the way from there, with no start to choose.

- The browser is asked for the position only when Directions is pressed, once per press (`getCurrentPosition`, never `watchPosition`). Nothing follows the visitor and nothing navigates live.
- The position stays in the page. It is never sent to Ride2Room, stored or logged. With the Google key set, the browser sends it to Google's directions service to draw the walking route.
- The OpenStreetMap stand-in has no street router for an arbitrary start, so it draws a dashed straight line from "You" to the place, with the straight distance and a walking time estimate (distance × 1.3 at 80 m a minute), and says to follow the streets. Google, once its key is set, draws the real walking route from the visitor's position.
- Refused, unavailable, or more than 25 km from the old city: the way from Fountains Square, as before, with one line saying why.
- The "Start from" choice (Fountains Square or Icherisheher metro) is gone from the page. Both walks stay in the page text and in `/baku/map.md` for agents and readers without scripts.
- Del, the same morning: the start can also be searched, "like Google Maps, a field where typing finds the place". Directions now has a "Start from" box: typing lists matching places on the map (names first, then descriptions; arrows, Enter and Escape work), and "Where I am" asks for the position again. Fountains Square and Icherisheher metro keep their worked-out walks and steps; any other start gets the dashed line. With the Google key, the box becomes Google's own place search, limited to Baku, and Google draws the walking route; the page then also says that the browser sends the start to Google Maps.
- Privacy notice, before the Google key goes on: add that Google Maps (Google LLC) receives the start (the visitor's position, or the place they search for or type as their start, keystroke by keystroke) only when Directions is used, to draw the route, and that loading Google's map sends Google the visitor's IP address. The account page's privacy text is a design draft for the lawyer, so this goes with the other pending lines (driver position, Chista, public reviews).
- No error logging (Sentry) is in the site yet. When it comes, it must not record the start position: no coordinates in error messages, and no Google request URLs in breadcrumbs.
- Switch-on check for the Google key: Google closed the old `places.Autocomplete` widget to new customers in March 2025. If the key can't use it, switch the box to `PlaceAutocompleteElement` (Places API (New)) with the same Baku bounds. Until then, if Google's search fails to load, the page keeps its own place list, so the field never goes dead.

## Change, 2027-01-01: a real walking route from any start on the stand-in map

Del found the straight dashed line from their own position "not working". The stand-in map now works out a street-by-street
walk in the browser: `public/live/walk.js` loads `public/assets/map/walk.json` (the walking network of a 10 km square of
central Baku: streets, pavements, footpaths, steps and underpasses from OpenStreetMap, ODbL; built by
`scripts/map/walk-graph.py` from an Overpass query) only when Directions is pressed, and finds the shortest walk (A*).
The visitor's position still never leaves the device. Turns and street names come from the same data. Trunk roads count
as 40% longer so the walk prefers quieter streets. A start in Baku but off this network (more than 350 m from any way it
knows) gets the way from Fountains Square, with the reason. The map itself now also covers that 10 km square
(`outer.webp`, drawn from OpenFreeMap tiles in the same style, under the sharper centre). Google remains the final map
once its key is set.
