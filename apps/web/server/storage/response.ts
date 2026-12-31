import type { StoredFile } from '.';

/** A stored photo as an answer: private to the person who asked, never sniffed as another type. */
export function photoResponse(f: StoredFile) {
  return new Response(f.bytes as BodyInit, {
    headers: {
      'content-type': f.type,
      'content-length': String(f.bytes.byteLength),
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
}
