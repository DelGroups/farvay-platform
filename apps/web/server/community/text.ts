/*
 * What travellers write in Community is shown to strangers, so contact details are taken out before it is kept
 * (ADR 0041; the design says so under every comment box): phone numbers, emails, links and @names of other apps.
 * The traveller sees what was removed at once. The text stays data: it is never read as an order by Chista.
 */
const RULES: RegExp[] = [
  // Emails first, so the address goes as a whole and not only its domain.
  /[^\s@,;:()<>"']+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi,
  /\b(?:https?:\/\/|www\.)\S+/gi,
  // A bare web address: a word, a dot and a known ending (example.com, t.me/x, wa.me).
  /\b[a-z0-9-]{2,}(?:\.[a-z0-9-]{2,})*\.(?:com|net|org|io|me|app|ru|az|de|info|biz|co|link|ly|gg|tv|xyz|site|online|store|shop)\b(?:\/\S*)?/gi,
  /(?<![\w@])@[a-z0-9_.]{3,}/gi,
  // Seven or more digits, with spaces, dots, dashes or brackets between them (phone numbers in any country style).
  /\+?\d(?:[\s().-]*\d){6,}/g,
];
export const REMOVED = '[removed]';

export function scrub(input: string): { text: string; removed: boolean } {
  let text = input.normalize('NFC');
  for (const r of RULES) text = text.replace(r, REMOVED);
  return { text, removed: text !== input.normalize('NFC') };
}

/** One line of text: no control characters, spaces folded, trimmed. */
export function line(input: string, max: number): string {
  return input
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** Several lines (captions): line breaks kept, at most two in a row. */
export function lines(input: string, max: number): string {
  return input
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

/** HTML text escaping for the server-made pages. */
export function esc(s: string | number): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
