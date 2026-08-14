import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { getConfig } from '@openbot/config';
import { getDb, users, sessions, accounts, verifications, organizations, memberships, auditLogs } from '@openbot/database';
import { createId } from '@openbot/shared';
import { eq } from 'drizzle-orm';

export function createAuth() {
  const cfg = getConfig();
  const socialProviders =
    cfg.GITHUB_CLIENT_ID && cfg.GITHUB_CLIENT_SECRET
      ? {
          github: {
            clientId: cfg.GITHUB_CLIENT_ID,
            clientSecret: cfg.GITHUB_CLIENT_SECRET,
          },
        }
      : undefined;

  return betterAuth({
    secret: cfg.OPENBOT_SECRET_KEY,
    baseURL: cfg.OPENBOT_API_URL,
    trustedOrigins: [cfg.OPENBOT_WEB_URL, cfg.OPENBOT_API_URL],
    database: drizzleAdapter(getDb(), {
      provider: 'pg',
      schema: {
        user: users,
        session: sessions,
        account: accounts,
        verification: verifications,
      },
    }),
    emailAndPassword: { enabled: true, minPasswordLength: 8 },
    socialProviders,
    advanced: {
      cookiePrefix: 'openbot',
      useSecureCookies: cfg.NODE_ENV === 'production' && !cfg.OPENBOT_DESKTOP,
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            const db = getDb();
            const orgId = createId('org');
            await db.insert(organizations).values({
              id: orgId,
              name: `${user.name}'s workspace`,
              slug: `org-${orgId.slice(-8)}`,
            });
            await db.insert(memberships).values({
              id: createId('mem'),
              organizationId: orgId,
              userId: user.id,
              role: 'Owner',
            });
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
            const db = getDb();
            const [membership] = await db.select().from(memberships).where(eq(memberships.userId, session.userId)).limit(1);
            if (!membership) return;
            await db.insert(auditLogs).values({
              id: createId('aud'),
              organizationId: membership.organizationId,
              actorUserId: session.userId,
              action: 'auth.login',
              resourceType: 'session',
              resourceId: session.id,
              result: 'success',
            });
          },
        },
      },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/** Fastify consumes req.raw before toNodeHandler can read it, so pass the parsed body ourselves. */
export async function handleAuthHttp(auth: Auth, req: FastifyRequest, reply: FastifyReply) {
  const host = req.headers.host ?? '127.0.0.1';
  const url = new URL(req.url, `http://${host}`);
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  const method = req.method.toUpperCase();
  const init: RequestInit & { duplex?: 'half' } = { method, headers };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = typeof req.body === 'string' ? req.body : req.body != null ? JSON.stringify(req.body) : undefined;
    if (init.body !== undefined) init.duplex = 'half';
  }
  const response = await auth.handler(new Request(url, init));
  reply.status(response.status);
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    reply.header(key, value);
  });
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length > 0) reply.header('set-cookie', cookies);
  const buf = Buffer.from(await response.arrayBuffer());
  return reply.send(buf);
}
