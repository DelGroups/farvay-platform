/** "Something is wrong" (site ADR 0016). Reasons: fallback copy of the site's list until GET /api/v1/support/reasons exists. */
export type Kind = 'transfer' | 'hotel' | 'ticket';
export type Reason = { id: string; text: string };
export type Reasons = Record<Kind, Reason[]> & { wishes: Reason[] };
export const FALLBACK_REASONS: Reasons = {
  transfer: [
    { id: 'driver', text: 'I can’t find my driver' },
    { id: 'late', text: 'The driver is late' },
    { id: 'car', text: 'The car was not as shown' },
    { id: 'more', text: 'I had to pay more' },
    { id: 'lost', text: 'I left something behind' },
    { id: 'drive', text: 'I did not feel safe' },
  ],
  hotel: [
    { id: 'noroom', text: 'There is no room for me' },
    { id: 'room', text: 'The room is not as shown' },
    { id: 'more', text: 'I had to pay more' },
    { id: 'noise', text: 'Noise or dirt' },
    { id: 'lost', text: 'I left something behind' },
  ],
  ticket: [
    { id: 'closed', text: 'It was closed' },
    { id: 'code', text: 'The code did not work' },
    { id: 'more', text: 'I had to pay more' },
  ],
  wishes: [
    { id: 'fix', text: 'Fix it' },
    { id: 'refund', text: 'Money back' },
    { id: 'know', text: 'I only want you to know' },
  ],
};
export type Case = {
  id: string;
  ref: string;
  about: { kind: Kind; id: string };
  why: string;
  wish: string;
  status: string;
  createdAt: string;
  messages: { from: 'you' | 'support'; text: string; at: string }[];
};
export function whyText(r: Reasons, kind: Kind, why: string) {
  return r[kind]?.find((x) => x.id === why)?.text ?? why;
}
