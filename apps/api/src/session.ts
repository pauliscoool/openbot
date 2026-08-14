import type { FastifyRequest } from 'fastify';
import { fromNodeHeaders } from 'better-auth/node';
import { eq } from 'drizzle-orm';
import { getDb, memberships } from '@openbot/database';
import { ErrorCode, OpenBotError } from '@openbot/shared';
import type { Auth } from './auth.js';

export async function requireSession(auth: Auth, req: FastifyRequest) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session?.user) throw new OpenBotError(ErrorCode.UNAUTHORIZED, 'Sign in required');
  const db = getDb();
  const [membership] = await db.select().from(memberships).where(eq(memberships.userId, session.user.id)).limit(1);
  if (!membership) throw new OpenBotError(ErrorCode.FORBIDDEN, 'No organization membership');
  return { user: session.user, organizationId: membership.organizationId, role: membership.role };
}
