/**
 * Ride now (ADR 0032), as the approved page says: the nearest car comes in these minutes (sample times until real
 * cars report where they are), companies have 2 minutes to take the ride, and it is free to cancel for a short time.
 */
export const NOW_ETA_MINUTES: Record<string, Record<string, number>> = {
  sedan: { economy: 4, comfort: 6, premium: 11 },
  suv: { comfort: 7, premium: 13 },
  van: { economy: 9, comfort: 12, premium: 16 },
};
export const NOW_ASK_MS = 2 * 60_000;
/** Free to cancel: the 2 minutes of asking plus 3 to pay. After that the driver is on the way. */
export const NOW_FREE_CANCEL_MS = 5 * 60_000;
