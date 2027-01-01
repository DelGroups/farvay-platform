/**
 * One city's words, prices and pictures for the shared city page (ADR 0053 step 5). Prices are in the city's currency.
 * `scene`, `places[].svg` and `stay.map.svg` are raw HTML put into the page as they are: they must only ever come from
 * this repository, never from the database, an upload or the admin panel (that would let stored script onto the page).
 */
export type CityContent = {
  country: string;
  /** The currency's name in words, for the text twin ("Azerbaijani manat"). */
  currencyName: string;
  /** The first sentence of the page: the one fact a visitor or an agent needs most. */
  lead: string;
  /** The city's point for search engines. */
  geo: { lat: number; lng: number };
  /** Where the scene's sun and light are worked out, as written into the page script. */
  sun: { lat: string; lng: string };
  /** Guide rates from the city's currency to others, as a script object literal. */
  rates: string;
  /** The moving scene's layers, pins and roads for this city (its own art); null only for the launch city, whose scene is in the approved design. */
  scene: string | null;
  panel: {
    from: string;
    to: string;
    pickup: string;
    area: string;
    checkIn: string;
    guests: string;
    /** The ticket shown in the search panel: one of `places`. */
    ticket: { id: string; when: string; what: string; leaves: string };
  };
  roads: {
    fromId: string;
    fromName: string;
    fromLabel: string;
    toId: string;
    to: string;
    km: number;
    time: string;
    sedan: number;
    van: number;
  }[];
  places: {
    id: string;
    /** Picture path without the ending; -m.avif is the phone size. */
    img: string;
    alt: string;
    /** The measuring line drawn over the photo. */
    svg: string;
    caption: { cls: string; style: string; text: string };
    name: string;
    about: string;
    hours: string;
    price: number;
    /** A trip with a time (a cruise) rather than a place to visit. */
    product?: boolean;
  }[];
  stay: {
    heading: string;
    map: { img: string; width: number; height: number; alt: string; svg: string; airport: { style: string; label: string } };
    areas: { id: string; name: string; about: string; minutes: number; price: number; pin: string }[];
  };
  weather: {
    heading: string;
    /** January to December. */
    months: { lo: number; hi: number; sea: number; rain: number; best?: boolean }[];
    events: { month: number; name: string; text: string; md: string }[];
  };
  planExample: string;
  faq: { q: string; a: string }[];
  credits: string;
};
