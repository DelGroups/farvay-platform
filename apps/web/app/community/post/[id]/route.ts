import { redirect } from 'next/navigation';

// A stable address for one post, to share or link: it opens the post's screen on the community page (ADR 0041).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/community#post-${encodeURIComponent(id.slice(0, 64))}`);
}
