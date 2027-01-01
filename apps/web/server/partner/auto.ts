import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  capacityOf,
  CARS,
  findRoad,
  LEVELS,
  overCapacity,
  type CapacityTable,
  type CarType,
  type Level,
} from "@/lib/transfers";
import type { Db } from "../db";
import {
  autoPrice,
  offer,
  provider,
  transferRequest,
  type AutoCar,
} from "../db/schema";
import { ApiError } from "../errors";
import { record } from "../events";
import { getSetting } from "../settings";
import { readyAutoCars } from "./fleet";
import { autoFromRules, loadRules, readyCars } from "./rules";
import { insertOffer, LEVEL_YEAR, type Partner } from "./service";
import { inArea, loadArea } from "./prefs";
import { plainTrip } from "@/lib/trip";

/*
 * A transfer company's automatic prices (the partner panel's "Automatic prices", ADR 0012).
 * The company sets its own rules; for a new request that fits them, its offer goes out at once.
 *
 * Luggage (working default chosen by the coordinator, Del to confirm): an automatic price goes out only when the stated
 * luggage is within the published limit of the car the company would send, and has no item the driver must judge
 * ("something else big"). Nobody has looked at the bags yet, so after booking the company confirms that they fit.
 * Before launch: a company that Ride2Room suspends (no-show rules) must be skipped here too.
 */

const LEVEL_RANK: Record<Level, number> = {
  economy: 1,
  comfort: 2,
  premium: 3,
};

const Car = z
  .object({
    car: z.enum(["sedan", "suv", "van"]),
    level: z.enum(["economy", "comfort", "premium"]),
    model: z.string().trim().min(2).max(60),
    year: z.number().int().min(2000).max(2100),
  })
  .strict();

export const AutoInput = z
  .object({
    on: z.boolean(),
    /** Never below, AZN for a whole ride, by car type. */
    low: z
      .object({
        sedan: z.number().int().min(1).max(10000),
        suv: z.number().int().min(1).max(10000),
        van: z.number().int().min(1).max(10000),
      })
      .strict(),
    /** AZN for a kilometre. */
    perKm: z.number().min(0.1).max(100),
    hours: z.enum(["all", "day", "night"]),
    cars: z.array(Car).max(100), // the same as the most cars a company can list
  })
  .strict();
export type AutoInput = z.infer<typeof AutoInput>;

const DEFAULT: AutoInput = {
  on: false,
  low: { sedan: 20, suv: 30, van: 38 },
  perKm: 1,
  hours: "all",
  cars: [],
};

function view(
  row: typeof autoPrice.$inferSelect | undefined,
): AutoInput & { updatedAt: string | null } {
  if (!row) return { ...DEFAULT, updatedAt: null };
  return {
    on: row.on,
    low: {
      sedan: row.lowSedanMinor / 100,
      suv: row.lowSuvMinor / 100,
      van: row.lowVanMinor / 100,
    },
    perKm: row.perKmMinor / 100,
    hours: row.hours as AutoInput["hours"],
    cars: row.cars,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function onlyTransferOffice(p: Partner) {
  if (p.company.service !== "transfer")
    throw new ApiError(
      422,
      "not_for_this_service",
      "Automatic prices are for transfer companies.",
    );
  if (p.role !== "owner" && p.role !== "staff")
    throw new ApiError(
      403,
      "role_cannot_offer",
      "Only the owner or office staff can set prices.",
    );
}

export async function getAutoRules(db: Db, p: Partner) {
  onlyTransferOffice(p);
  const [row] = await db
    .select()
    .from(autoPrice)
    .where(eq(autoPrice.providerId, p.company.id));
  return view(row);
}

export async function saveAutoRules(
  db: Db,
  p: Partner,
  input: AutoInput,
  now = new Date(),
) {
  onlyTransferOffice(p);
  // A real company sends only its ready cars on Ride2Room; the panel cannot send others. Only a sample company with no
  // cars listed yet may still name its cars with the rules.
  const fleet = await readyAutoCars(db, p.company.id);
  if (fleet.any || !p.company.sample) input = { ...input, cars: fleet.cars };
  if (input.on && !input.cars.length)
    throw new ApiError(
      422,
      "no_cars",
      "Add the cars you send before prices go out automatically.",
    );
  for (const c of input.cars)
    if (c.year < (LEVEL_YEAR[c.level] ?? 2018))
      throw new ApiError(
        422,
        "car_too_old",
        `A ${c.level} car must be from ${LEVEL_YEAR[c.level]} or newer.`,
      );
  const values = {
    on: input.on,
    lowSedanMinor: input.low.sedan * 100,
    lowSuvMinor: input.low.suv * 100,
    lowVanMinor: input.low.van * 100,
    perKmMinor: Math.round(input.perKm * 100),
    hours: input.hours,
    cars: input.cars,
    updatedAt: now,
  };
  const [row] = await db
    .insert(autoPrice)
    .values({ providerId: p.company.id, ...values })
    .onConflictDoUpdate({ target: autoPrice.providerId, set: values })
    .returning();
  await record(
    db,
    "auto_price",
    p.company.id,
    "auto_price.changed",
    `user:${p.userId}`,
    { ...input },
  );
  return view(row);
}

/** The price the rules give for a road: the kilometres at the company's price (5% less above 100 km), never below its lowest. */
export function ruledPrice(
  rules: Pick<AutoInput, "low" | "perKm">,
  car: CarType,
  km: number,
) {
  return Math.max(
    rules.low[car],
    Math.round(km * rules.perKm * (km > 100 ? 0.95 : 1)),
  );
}

/** Whether the rules are working at this moment (Baku time). */
export function inHours(hours: AutoInput["hours"], now = new Date()) {
  const h = new Date(now.getTime() + 4 * 3600e3).getUTCHours();
  const day = h >= 7 && h < 23;
  return hours === "all" || (hours === "day" ? day : !day);
}

/** Why this request gets no automatic price from these rules, or the car and price it gets. */
export function autoDecision(
  rules: AutoInput,
  r: Pick<
    typeof transferRequest.$inferSelect,
    | "fromPlace"
    | "toPlace"
    | "car"
    | "level"
    | "people"
    | "luggage"
    | "needs"
    | "childSeats"
  > &
    Partial<
      Pick<typeof transferRequest.$inferSelect, "kind" | "returnAt" | "stops">
    >,
  cap: CapacityTable,
  now = new Date(),
): { skip: string } | { car: AutoCar; total: number; km: number } {
  if (!rules.on) return { skip: "off" };
  if (!inHours(rules.hours, now)) return { skip: "outside_hours" };
  // The rules price a one-way road by its kilometres; stops, a return trip and hours are priced by a person (ADR 0024).
  if (
    !plainTrip({
      kind: r.kind ?? "transfer",
      returnAt: r.returnAt ?? null,
      stops: r.stops ?? [],
    })
  )
    return { skip: "trip_needs_a_person" };
  const road = findRoad(r.fromPlace, r.toPlace);
  if (!road) return { skip: "unknown_road" };
  // What the company has not said it can do is left to a person: special needs and child seats.
  if (r.needs.length) return { skip: "needs" };
  const seats = r.childSeats as {
    baby: number;
    toddler: number;
    booster: number;
  };
  if (seats.baby + seats.toddler + seats.booster > 0)
    return { skip: "child_seats" };
  if (r.luggage?.special.some((i) => i.kind === "other"))
    return { skip: "luggage_needs_a_look" };
  const want = r.level as Level;
  const car = rules.cars
    .filter(
      (c) =>
        c.car === r.car &&
        LEVEL_RANK[c.level] >= LEVEL_RANK[want] &&
        c.year >= (LEVEL_YEAR[want] ?? 2018),
    )
    .filter((c) => {
      const limit = capacityOf(cap, c.car, c.level);
      return (
        limit &&
        !overCapacity(
          limit,
          c.car,
          `${LEVELS[c.level].name} ${CARS[c.car].name}`,
          r.people,
          r.luggage ?? null,
        )
      );
    })
    .sort(
      (a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || b.year - a.year,
    )[0];
  if (!car) return { skip: "no_car_that_fits" };
  return {
    car,
    total: ruledPrice(rules, r.car as CarType, road.km),
    km: road.km,
  };
}

/** Sends the automatic offers for a new request. Runs inside the request's own transaction. */
export async function sendAutoOffers(
  db: Db,
  r: typeof transferRequest.$inferSelect,
  now = new Date(),
) {
  // Ride2Room's own switch (a database setting): off, only sample companies (until Del decides), or on.
  const mode = await getSetting<"off" | "sample_only" | "on">(
    db,
    "transfer.auto_price",
  );
  if (mode !== "on" && mode !== "sample_only") return 0;
  const rows = await db
    .select({ a: autoPrice, p: provider })
    .from(autoPrice)
    .innerJoin(provider, eq(provider.id, autoPrice.providerId))
    .where(
      and(
        eq(autoPrice.on, true),
        eq(provider.service, "transfer"),
        ...(mode === "sample_only" ? [eq(provider.sample, true)] : []),
      ),
    );
  if (!rows.length) return 0;
  const cap = await getSetting<CapacityTable>(db, "transfer.capacity").catch(
    () => null,
  );
  if (!cap) return 0;
  const taken = await db
    .select({ providerId: offer.providerId })
    .from(offer)
    .where(
      and(
        eq(offer.requestId, r.id),
        inArray(offer.status, ["active", "held", "taken"]),
      ),
    );
  let sent = 0;
  for (const { a, p } of rows) {
    if (taken.some((t) => t.providerId === p.id)) continue;
    // One company's rules can never stop the traveller's request: each runs in its own savepoint, and a failure is skipped.
    try {
      // Outside the company's work area, no automatic price goes out (ADR 0038).
      if (!inArea(await loadArea(db, p.id), r)) continue;
      // A company that wrote price rules (ADR 0035) is priced by them; the switch stays this row's "on".
      const set = await loadRules(db, p.id);
      const d = set.rules.length
        ? autoFromRules(set, await readyCars(db, p.id), r, cap, now)
        : autoDecision(view(a), r, cap, now);
      if ("skip" in d) continue;
      await db.transaction(async (sp) =>
        insertOffer(
          sp as unknown as Db,
          r,
          p.id,
          {
            total: d.total,
            carModel: d.car.model,
            carYear: d.car.year,
            payOnSite: false,
          },
          `auto:${p.id}`,
          now,
          { km: d.km, carLevel: d.car.level, luggageToConfirm: !!r.luggage },
          true,
        ),
      );
      sent++;
    } catch (e) {
      console.error(
        "auto price skipped",
        p.id,
        e instanceof Error ? e.message : e,
      );
    }
  }
  return sent;
}
