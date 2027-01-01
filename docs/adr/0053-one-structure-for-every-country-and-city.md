# ADR 0053: One structure for every country and city

Status: accepted (2027-01-01)

## Context

Del (2027-01-01, marked very important): the site and apps must follow one uniform structure from now, so new
countries and cities can be added without anything breaking.

An audit the same day found everything built around Baku, not around "a city":

- Addresses: every page is its own route file under `/baku/...`.
- Approved designs (`apps/web/designs/*.html`) carry about 1,300 literal mentions of Baku; they cannot be reused for
  another city as they are.
- Catalogues (`lib/hotels.ts`, `lib/ticket-data.ts`, `lib/tours.ts`, `lib/event-data.ts`, transfer roads in
  `lib/transfers.ts`) have no city field.
- Database: transfer requests, offers, bookings, hotel and ticket bookings, companies and community posts have no city
  or country column, so requests cannot be sent only to the companies of one city.
- The Baku time zone was written as `Asia/Baku` or `+04:00` in 17 places, the currency `AZN` in about 40.
- The mobile app hard-codes Baku (`apps/mobile/src/lib/places.ts` and others).

## Decision

1. **One list.** `apps/web/lib/destinations.ts` holds every country (id, currency, calling code) and city (id, name,
   country, IANA time zone, centre, airports, services, live). Pages, the API, Chista, the partner and admin panels
   and the apps take a city's facts from it. `GET /api/v1/destinations` publishes the live ones for the apps and AI
   agents.
2. **Time and money come from the city.** Wall-clock times are turned into moments with `cityIso` / `cityMoment`,
   shown with `inCity`, and today is `cityDay`; prices use the currency of the city's country (`currencyOf`). A record
   made before this ADR carries no city and means the launch city (`DEFAULT_CITY`, Baku).
3. **Addresses:** every city page is `/{city}` and every service `/{city}/{service}` (transfers, hotels, tickets,
   events, tours, map, rent). Today's `/baku/...` addresses are exactly this pattern and keep working; new services
   (rent a car) start at `/baku/rent`.
4. **Every record knows its city.** New tables and new catalogue entries carry a city id from the start. Existing
   tables get a `city` column (default `baku`) in one migration; companies get the cities they work in, and requests go
   only to companies of that city.
5. **Rule for new code:** no literal `Baku`, `GYD`, `Asia/Baku`, `+04:00` or `AZN` outside `lib/destinations.ts`,
   catalogue data and approved design files.

## Steps

1. This ADR, the list, the public endpoint, and the 17 time-zone literals moved to the city helpers (no behaviour
   change for Baku, no migration). Then the 12 manual "+4 h" day and clock shifts (hotels, tickets, tours, admin
   Today, Lobby, my trips, price rules, auto prices, demo) moved to `cityDay` / `cityClock`.
2. `city` column on requests, bookings, companies and posts (migration, default `baku`); matching and company routing
   by city; currency from the city instead of literal `AZN`.
3. Routes `app/[city]/...`: an unknown or not-live city, or a service the city does not offer, is a 404; sitemap,
   `llms.txt` and the page list come from the destinations.
4. The apps read `/api/v1/destinations` and keep the chosen city id.
5. The city page becomes one template fed by the list (approved Baku look unchanged); each new city needs its own
   photos in the approved city image style and its own catalogue data.

## Consequences

- Adding a city is: its entry in the list, its catalogue data and photos, its companies; then `live: true`.
- Cities with summer time are handled by the helpers (the offset is read for that day at 12:00 UTC). A wall time inside the night the clocks change can be one hour off; compute the offset for the wall time itself before a city with summer time goes live.
- Until step 2 every helper call passes no city (`null`) and means the launch city; step 2 replaces those with the record's city. A test refuses hard-coded Baku clock code (`Asia/Baku`, `+04:00`, `+ 4 * 36…`) outside `lib/destinations.ts`.
- The approved design files stay Baku-specific until step 5; a design thread making a page for a second city makes it
  from the same template, not a copy.

## Step 2, first part (2027-01-01)

- Migration `0052_city`: a `city` column (default the launch city) on `transfer_request`, `hotel_booking`,
  `price_request`, `ticket_order`, `tour_booking`, `trip`, `community_post`, `share_intent` and `share_group`, and
  `provider.cities` (the cities a company works in, default the launch city). Existing rows become Baku, which they are.
- A ride request may name its `city` (`POST /api/v1/transfers/requests`); left out it is the launch city, and a city
  that is not live or has no transfers is refused with `422 city_not_served`. The request and the partner view show it.
- A company sees, answers and auto-prices only requests of its own cities: the open-request list, `sendOffer` (another
  city's request is a 404, as if it did not exist) and automatic offers. Sample companies work in the launch city.
- Still to do in step 2: hotels, tickets, tours and events take the city from their catalogue entry; the planner, Lobby
  and trip sharing set the city on their rows and match by it; the currency of new records comes from the city.

## Step 2, second part (2027-01-01)

- Catalogue entries (hotels, ticket places, tours, events) may carry `city`; left out it is the launch city
  (`hotelCity`, `placeCity`, `tourCity`, `eventCity`).
- Hotel bookings, hotel price requests, ticket and event orders and tour bookings store the city of what was booked,
  and their currency (booking, payment, events and the prices shown) is the currency of that city's country.
- A hotel price request asks hotels of one city only (the city of the first hotel chosen); a ticket order with places
  of two cities is refused (`422 mixed_cities`).
- Transfer offers (company, automatic and sample) are in the currency of the request's city.
- Still literal `AZN` to move: the whole-way trip offers, the airport car with a hotel stay, partner money, demo
  activity, Lobby estimates, the cancel answers and the column defaults; trips from the planner stay in the launch
  country until the planner takes other countries.

## Step 3: one address pattern for every city

There are no route files named after a city any more. Three routes serve every city in the registry:

- `app/[city]/route.ts`: `/{city}` and its text twin `/{city}.md`;
- `app/[city]/[service]/route.ts`: `/{city}/{service}` and `/{city}/{service}.md`;
- `app/[city]/[service]/[item]/route.ts`: plain item links (`/{city}/tickets/<place>`, `/{city}/events/<event>`) that send the visitor to the item's step.

What each page serves is defined once, for all cities, in `lib/pages/services.ts`; canonicals and links are built from the city id. Pages are built ahead for each live city and each service it has; any other city or service is a 404. A page needs the city's own content: its design in `designs/<city>/` (the files directly in `designs/` are the launch city's). The map's places are the launch city's only, so far.

A city can list a service under `soon` (car rental in Baku today): the page is up and says it is not open yet, but it stays out of search, the sitemap and llms.txt, and the API still refuses the service there. The sitemap, llms.txt and the `Accept: text/markdown` switch take their page list from the registry (`lib/site.ts`), and the switch now runs on every page address rather than a list naming Baku. Every Baku address answers exactly as before (checked byte for byte against the live site).

## Step 5: one city page template

The city page (`/{city}` and `/{city}.md`) is one template for every city, in `lib/city-page/template.ts`. Its frame is the approved city design as it is (`designs/baku.html`: style, header, menu, footer and the moving scene's code, ADR 0004). Each city's words, prices and pictures are one content file (`lib/city-page/<city>.ts`, typed by `CityContent`): the lead sentence, the search panel's sample trip, fixed-price roads, ticket places with their photos and measuring lines, hotel areas with the map, weather by month and events, questions and answers, photo credits, the point for the scene's sun and the guide currency rates. Addresses, the clock (time zone) and the currency come from the registry. The page's structured data and the text twin are built from the same content.

A city has a city page when it is live and has a content file. The moving scene (photo layers, pins and roads) is each city's own art, made with the city image recipe; only the launch city may use the approved design's own scene.

The template applied to Baku's content gives the approved page and text twin byte for byte (`tests/city-page.spec.ts`). When the design thread brings a new version of the city design, that test fails until the template follows it, so the look can never drift silently. To add a city: add it to the registry, write its content file and scene, import its photos, switch it live.
