import { eq, and, or, isNull, lt } from 'drizzle-orm';
import { getDb, tasks } from '@openbot/database';

export function leaseIsAvailable(
  row: { leaseOwner: string | null; leaseExpiresAt: Date | null },
  owner: string,
  now: Date,
): boolean {
  if (!row.leaseOwner) return true;
  if (row.leaseOwner === owner) return true;
  if (!row.leaseExpiresAt) return true;
  return row.leaseExpiresAt.getTime() <= now.getTime();
}

/** Postgres row lock + WHERE is canonical. Redis is extra. */
export async function acquireLease(taskId: string, owner: string, ttlMs = 30_000): Promise<boolean> {
  const db = getDb();
  const now = new Date();
  const expires = new Date(now.getTime() + ttlMs);
  const rows = await db
    .update(tasks)
    .set({ leaseOwner: owner, leaseExpiresAt: expires, updatedAt: now })
    .where(
      and(
        eq(tasks.id, taskId),
        or(isNull(tasks.leaseOwner), eq(tasks.leaseOwner, owner), isNull(tasks.leaseExpiresAt), lt(tasks.leaseExpiresAt, now)),
      ),
    )
    .returning({ id: tasks.id });
  return rows.length > 0;
}

export async function releaseLease(taskId: string): Promise<void> {
  const db = getDb();
  await db.update(tasks).set({ leaseOwner: null, leaseExpiresAt: null, updatedAt: new Date() }).where(eq(tasks.id, taskId));
}
