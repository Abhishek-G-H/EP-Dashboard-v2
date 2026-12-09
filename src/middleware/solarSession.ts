import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Server-issued session token for the app's userid/password login (`POST /api/login`).
 * Format: base64url(payload).base64url(HMAC-SHA256). The secret comes from SOLAR_SESSION_SECRET;
 * if unset a random per-process secret is used, so tokens simply expire on server restart
 * (nothing is hardcoded and nothing is persisted).
 */
const TTL_SECONDS = 12 * 60 * 60;
const secret = process.env.SOLAR_SESSION_SECRET || randomBytes(32).toString('hex');

export interface SessionClaims { uid: string; role: string; exp: number }

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const sign = (payload: string) => createHmac('sha256', secret).update(payload).digest();

export function issueSessionToken(uid: string, role: string, now = Date.now()): string {
  const payload = b64(JSON.stringify({ uid, role, exp: Math.floor(now / 1000) + TTL_SECONDS } satisfies SessionClaims));
  return `${payload}.${b64(sign(payload))}`;
}

export function verifySessionToken(token: string, now = Date.now()): SessionClaims | null {
  const [payload, sig, extra] = token.split('.');
  if (!payload || !sig || extra !== undefined) return null;
  const expected = sign(payload);
  let given: Buffer;
  try { given = Buffer.from(sig, 'base64url'); } catch { return null; }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const c = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionClaims;
    if (typeof c.uid !== 'string' || typeof c.role !== 'string' || typeof c.exp !== 'number') return null;
    return c.exp * 1000 > now ? c : null;
  } catch { return null; }
}

/** Rejects (401) any request without a valid, unexpired server-issued session token. Any signed-in role may read. */
export function requireSolarSession(req: Request, res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  const claims = h?.startsWith('Bearer ') ? verifySessionToken(h.slice(7)) : null;
  if (!claims) return res.status(401).json({ error: 'Unauthorized: sign in to view solar data' });
  (req as any).solarUser = claims;
  next();
}
