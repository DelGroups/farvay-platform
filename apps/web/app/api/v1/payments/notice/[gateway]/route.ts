import { getDb } from '@/server/db';
import { json, publicApi } from '@/server/http';
import { noticeReader, takeNotice } from '@/server/payments/notice';

// Where a payment gateway tells us how a payment ended (ADR 0023). Only a signed, fresh notice with the right amount counts;
// repeats get the same answer. No sign-in: the signature is the proof.
export async function POST(request: Request, { params }: { params: Promise<{ gateway: string }> }) {
  return publicApi(async () => {
    const { gateway } = await params;
    const reader = noticeReader(gateway);
    if (!reader) return json({ error: { code: 'not_found', message: 'Not found.' } }, 404);
    if (Number(request.headers.get('content-length') ?? 0) > 16_384) return json({ error: { code: 'too_large', message: 'The notice is too large.' } }, 413);
    const body = await request.text();
    if (body.length > 16_384) return json({ error: { code: 'too_large', message: 'The notice is too large.' } }, 413);
    const notice = reader.read(request.headers, body);
    const out = await takeNotice(await getDb(), reader.name, notice);
    return json({ ok: true, repeat: out.repeat });
  });
}
