/**
 * Sample words for the sample companies' offer pages, labelled "Sample" and never counted in a rating (ADR 0045). The
 * car companies' words are the approved transfer page's own (designs/transfers.html); the tour companies' are new.
 * A real company shows only what real travellers wrote.
 */
export type SampleReview = { stars: number; tags: string[]; text: string; month: string };

const r = (stars: number, text: string, month: string, tags: string[] = []): SampleReview => ({ stars, tags, text, month });

export const SAMPLE_REVIEWS: Record<string, SampleReview[]> = {
  caspian: [
    r(5, 'Elvin was at the door with a sign when we came out. Clean car, calm driving.', 'November 2026', ['Clean car', 'Calm driving']),
    r(5, 'The flight was two hours late and the price did not change.', 'October 2026', ['On time']),
    r(4, 'Quick answer, easy pickup. The boot was just big enough for two large bags.', 'October 2026'),
  ],
  comfort: [r(5, 'Good price and a friendly driver. We waited about five minutes.', 'November 2026', ['Friendly']), r(4, 'Exactly as agreed.', 'September 2026')],
  abseron: [
    r(5, 'Lots of space for skis and bags.', 'February 2026', ['Helped with bags']),
    r(5, 'Murad helped with the pram and knew the hotel.', 'October 2026', ['Helped with bags', 'Friendly']),
  ],
  nizami: [r(5, 'Seven of us with bags, no problem.', 'August 2026'), r(5, 'Leyla sent a message before landing. Very easy.', 'June 2026', ['On time'])],
  'silk-gate': [
    r(5, 'Our guide knew every village on the way and where to stop for the best tea.', 'November 2026', ['Good guide', 'Good stops']),
    r(5, 'Picked us up at the hotel on the minute. Clean car, calm driving in the mountains.', 'October 2026', ['On time', 'Comfortable car']),
    r(4, 'A long day, but worth it. Tickets were already paid, so no queues.', 'September 2026', ['Worth the price']),
  ],
  'old-road': [
    r(5, 'Good price for a private day. Happy to start an hour later for us.', 'November 2026', ['Worth the price', 'Good English']),
    r(4, 'Fine day out. The car was older but comfortable enough.', 'October 2026', ['Good stops']),
    r(5, 'Friendly guide with lots of stories about the old road.', 'August 2026', ['Good guide']),
  ],
  highland: [
    r(5, 'New car, lunch in a village house, and time for photos at every view.', 'November 2026', ['Comfortable car', 'Good stops']),
    r(5, 'The guide spoke very good English and knew the history well.', 'October 2026', ['Good guide', 'Good English']),
    r(4, 'On time both ways. A bit expensive, but lunch was in the price.', 'September 2026', ['On time']),
  ],
};
