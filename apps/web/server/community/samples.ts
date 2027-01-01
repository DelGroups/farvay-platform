import path from 'node:path';
import { and, eq, like, lt, sql } from 'drizzle-orm';
import sharp from 'sharp';
import type { Db } from '../db';
import { communityComment, communityFollow, communityLike, communityPhoto, communityPost, communityProfile, user } from '../db/schema';
import { SAMPLE_PEOPLE, SAMPLE_POSTS, SAMPLE_STORIES } from './sample-data';

/*
 * Sample people and posts so Community is not empty for the investor preview (coordinator, 2027-01-01): the approved
 * design's own samples, labelled "Sample" wherever they show. Their accounts use a reserved address (.invalid), so
 * nobody can sign in as them. Added once, never overwritten; COMMUNITY_SAMPLES=0 leaves them out, and removeSamples()
 * takes them all away in one step before real launch.
 */
const uid = (k: string) => `sample-community-${k}`;
const DOMAIN = 'community-sample.invalid';

/** The design's photo sizes, read from the files themselves (an app needs them to keep space for the picture). */
async function size(k: string): Promise<{ width: number; height: number }> {
  try {
    const m = await sharp(path.join(process.cwd(), 'public/assets/community/p', `${k}.webp`)).metadata();
    return { width: m.width ?? 4, height: m.height ?? 3 };
  } catch {
    return { width: 4, height: 3 };
  }
}

export async function seedCommunitySamples(db: Db, now = new Date()) {
  if (process.env.COMMUNITY_SAMPLES === '0') return;
  const [have] = await db.select({ id: user.id }).from(user).where(eq(user.id, uid('leyla')));
  if (!have) {
    for (const [k, p] of Object.entries(SAMPLE_PEOPLE)) {
      await db.insert(user).values({ id: uid(k), name: p.name, email: `${k}@${DOMAIN}`, emailVerified: false }).onConflictDoNothing();
      await db
        .insert(communityProfile)
        .values({ userId: uid(k), handle: k, name: p.name, home: p.home, languages: p.languages, about: p.about, colour: p.colour, sample: true, idCheckedAt: p.ok ? now : null })
        .onConflictDoNothing();
    }
    const people = Object.keys(SAMPLE_PEOPLE);
    for (const p of SAMPLE_POSTS) {
      const at = new Date(now.getTime() - p.hours * 3600_000);
      await db
        .insert(communityPost)
        // "Booked with Ride2Room" only where a real booking was paid: a sample person has none.
        .values({ id: p.id, authorId: uid(p.by), kind: 'post', caption: p.caption, place: p.place, audience: 'everyone', attach: p.attach, booked: false, shownAt: at, sample: true, createdAt: at })
        .onConflictDoNothing();
      for (const [i, [k, alt]] of p.photos.entries())
        await db.insert(communityPhoto).values({ id: `${p.id}-${i}`, postId: p.id, position: i, src: `/assets/community/p/${k}`, alt: alt!, ...(await size(k!)) }).onConflictDoNothing();
      for (const [i, [w, t]] of p.comments.entries())
        await db
          .insert(communityComment)
          .values({ id: `${p.id}-c${i}`, postId: p.id, authorId: uid(w!), text: t!, sample: true, createdAt: new Date(at.getTime() + (i + 1) * 1800_000) })
          .onConflictDoNothing();
      // A few likes from the other sample people (real rows, so counts stay honest).
      const likers = people.filter((x) => x !== p.by).slice(0, 2 + (p.id.length % 4));
      for (const l of likers) await db.insert(communityLike).values({ postId: p.id, userId: uid(l) }).onConflictDoNothing();
    }
    for (const s of SAMPLE_STORIES) {
      const id = `story-${s.by}`;
      const at = new Date(now.getTime() - s.hours * 3600_000);
      await db
        .insert(communityPost)
        .values({ id, authorId: uid(s.by), kind: 'story', caption: '', place: '', audience: 'everyone', attach: s.attach, shownAt: at, sample: true, createdAt: at })
        .onConflictDoNothing();
      for (const [i, [k, , , alt]] of s.slides.entries())
        await db.insert(communityPhoto).values({ id: `${id}-${i}`, postId: id, position: i, src: `/assets/community/p/${k}`, alt: alt!, ...(await size(k!)) }).onConflictDoNothing();
    }
    // Sample people follow each other a little.
    for (const [i, a] of people.entries())
      for (const j of [1, 2, 3]) await db.insert(communityFollow).values({ followerId: uid(a), followeeId: uid(people[(i + j) % people.length]!) }).onConflictDoNothing();
  }
  // Sample stories would be gone after a day; for the preview they show again as if shared a few hours ago.
  for (const s of SAMPLE_STORIES)
    await db
      .update(communityPost)
      .set({ shownAt: new Date(now.getTime() - s.hours * 3600_000), createdAt: new Date(now.getTime() - s.hours * 3600_000) })
      .where(and(eq(communityPost.id, `story-${s.by}`), eq(communityPost.sample, true), lt(communityPost.shownAt, new Date(now.getTime() - 20 * 3600_000))));
}

/** Before real launch: every sample person, post, story, comment, like and follow, in one step. */
export async function removeCommunitySamples(db: Db) {
  await db.delete(user).where(and(like(user.email, `%@${DOMAIN}`), sql`${user.id} like 'sample-community-%'`));
}
