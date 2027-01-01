import { DEFAULT_CITY } from './destinations';
/**
 * Tickets in Baku: SAMPLE DATA, the same places, opening hours, ticket types and prices the approved ticket page shows
 * (taken from the design's PLACES and COMBO). The page, the API and the markdown twin must always agree.
 * Hours are Baku time, Monday first; null = closed that day. Prices in AZN. The bay cruise is a sample, not a real boat.
 * When a ticket supplier joins, this catalogue moves behind the same functions (ADR 0011).
 */
export type TicketType = {
  id: string;
  name: string;
  who: string;
  price: number;
  minAge: number;
};
export type Place = {
  /** Its city (ADR 0053). Left out: the launch city, where every sample entry is today. */
  city?: string;
  id: string;
  name: string;
  kind: string;
  /** Monday first. [opens, closes] in Baku time, or null when closed. */
  hours: ([string, string] | null)[];
  minutes: string;
  where: string;
  /** Fixed start times (the boat); places without them are open-entry during opening hours. */
  slots?: string[];
  types: TicketType[];
  /**
   * This ticket's own cancellation rule, from its seller or venue (Del 2026-12-29: no single rule for all tickets).
   * freeDaysBefore: free to cancel until the end of that many days before the visit (1 = the day before);
   * null: this ticket cannot be cancelled for free. The sample places use the approved page's rule.
   */
  cancel: { freeDaysBefore: number } | null;
  /**
   * Who sells and issues this ticket (ADR 0034). "own": a company in our partner panel, with our door code (the boat).
   * "city-seller": the city's ticket seller, reached through server/tickets/sellers.ts; a stand-in until a contract is signed.
   */
  seller: SellerId;
};
export type SellerId = "own" | "city-seller";
export type Combo = {
  id: string;
  places: string[];
  name: string;
  price: number;
  save: number;
};

export const KINDS: Record<string, string> = {
  "old-city": "Old City",
  museum: "Museums",
  outside: "Fire and mud",
  water: "On the water",
};

export const PLACES: Place[] = [
  {
    id: "maiden-tower",
    name: "Maiden Tower",
    kind: "old-city",
    seller: "city-seller",
    hours: [
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
    ],
    minutes: "45 min",
    cancel: { freeDaysBefore: 1 },
    where: "Old City, by the sea gate",
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "18 and over",
        price: 19,
        minAge: 18,
      },
      {
        id: "child",
        name: "Child",
        who: "5 to 17 years",
        price: 9,
        minAge: 5,
      },
      {
        id: "baby",
        name: "Small child",
        who: "Under 5",
        price: 0,
        minAge: 0,
      },
    ],
  },
  {
    id: "shirvanshahs-palace",
    name: "Palace of the Shirvanshahs",
    kind: "old-city",
    seller: "city-seller",
    hours: [
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
    ],
    minutes: "1 h 30 min",
    cancel: { freeDaysBefore: 1 },
    where: "Old City, at the top of the hill",
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "18 and over",
        price: 24,
        minAge: 18,
      },
      {
        id: "child",
        name: "Child",
        who: "5 to 17 years",
        price: 12,
        minAge: 5,
      },
      {
        id: "baby",
        name: "Small child",
        who: "Under 5",
        price: 0,
        minAge: 0,
      },
    ],
  },
  {
    id: "aliyev-center",
    name: "Heydar Aliyev Center",
    kind: "museum",
    seller: "city-seller",
    hours: [
      null,
      ["11:00", "19:00"],
      ["11:00", "19:00"],
      ["11:00", "19:00"],
      ["11:00", "19:00"],
      ["11:00", "18:00"],
      ["11:00", "18:00"],
    ],
    minutes: "2 h 30 min",
    cancel: { freeDaysBefore: 1 },
    where: "Heydar Aliyev Avenue, 5 km from the Old City",
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "6 and over",
        price: 15,
        minAge: 6,
      },
      {
        id: "baby",
        name: "Small child",
        who: "Under 6",
        price: 0,
        minAge: 0,
      },
    ],
  },
  {
    id: "carpet-museum",
    name: "Azerbaijan Carpet Museum",
    kind: "museum",
    seller: "city-seller",
    hours: [
      null,
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["11:00", "19:00"],
      ["11:00", "19:00"],
    ],
    minutes: "1 h 15 min",
    cancel: { freeDaysBefore: 1 },
    where: "On the promenade, below the Old City",
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "18 and over",
        price: 10,
        minAge: 18,
      },
      {
        id: "child",
        name: "Pupil or student",
        who: "With a student card, or 6 to 17",
        price: 3,
        minAge: 6,
      },
      {
        id: "baby",
        name: "Small child",
        who: "Under 6",
        price: 0,
        minAge: 0,
      },
    ],
  },
  {
    id: "ateshgah",
    name: "Ateshgah Fire Temple",
    kind: "outside",
    seller: "city-seller",
    hours: [
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["10:00", "18:00"],
      ["10:00", "18:00"],
    ],
    minutes: "1 h",
    cancel: { freeDaysBefore: 1 },
    where: "Surakhani, 17 km from the centre",
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "12 and over",
        price: 15,
        minAge: 12,
      },
      {
        id: "baby",
        name: "Child",
        who: "Under 12",
        price: 0,
        minAge: 0,
      },
    ],
  },
  {
    id: "yanardag",
    name: "Yanardag, the burning hill",
    kind: "outside",
    seller: "city-seller",
    hours: [
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
    ],
    minutes: "1 h",
    cancel: { freeDaysBefore: 1 },
    where: "Mammadli, 25 km from the centre",
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "12 and over",
        price: 15,
        minAge: 12,
      },
      {
        id: "baby",
        name: "Child",
        who: "Under 12",
        price: 0,
        minAge: 0,
      },
    ],
  },
  {
    id: "mud-volcanoes",
    name: "Mud Volcanoes",
    kind: "outside",
    seller: "city-seller",
    hours: [
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
      ["10:00", "19:00"],
    ],
    minutes: "1 h 30 min",
    cancel: { freeDaysBefore: 1 },
    where: "On the Gobustan road, 80 km from the centre",
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "12 and over",
        price: 15,
        minAge: 12,
      },
      {
        id: "baby",
        name: "Child",
        who: "Under 12",
        price: 0,
        minAge: 0,
      },
    ],
  },
  {
    id: "bay-cruise",
    name: "Evening bay cruise",
    kind: "water",
    seller: "own",
    hours: [
      ["16:30", "20:30"],
      ["16:30", "20:30"],
      ["16:30", "20:30"],
      ["16:30", "20:30"],
      ["16:30", "20:30"],
      ["16:30", "20:30"],
      ["16:30", "20:30"],
    ],
    minutes: "1 h",
    cancel: { freeDaysBefore: 1 },
    where: "City pier, on the promenade",
    slots: ["16:30", "18:00", "19:30"],
    types: [
      {
        id: "adult",
        name: "Adult",
        who: "12 and over",
        price: 25,
        minAge: 12,
      },
      {
        id: "child",
        name: "Child",
        who: "4 to 11 years",
        price: 12,
        minAge: 4,
      },
      {
        id: "baby",
        name: "Small child",
        who: "Under 4",
        price: 0,
        minAge: 0,
      },
    ],
  },
];

/** One ticket for several places, a lower price a head for every paying ticket type. */
export const COMBOS: Combo[] = [
  {
    id: "two",
    places: ["ateshgah", "yanardag"],
    name: "Ateshgah and Yanardag",
    price: 25,
    save: 5,
  },
  {
    id: "three",
    places: ["ateshgah", "yanardag", "mud-volcanoes"],
    name: "Ateshgah, Yanardag and Mud Volcanoes",
    price: 35,
    save: 10,
  },
];

/** The city of a catalogue entry (ADR 0053). */
export const placeCity = (x: { city?: string }) => x.city ?? DEFAULT_CITY;
