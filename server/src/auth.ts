import { jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { Env } from './index';

export interface GoogleUser {
  sub: string;
  email: string;
  name: string;
}

export interface DeviceCtx {
  deviceId: string;
  shopId: string;
  sub: string;
}

export function newSecret(bytes: number): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function verifyGoogleToken(
  token: string,
  audience: string,
  jwks: JWTVerifyGetKey,
): Promise<GoogleUser | null> {
  try {
    const { payload } = await jwtVerify(token, jwks, {
      audience,
      issuer: ['accounts.google.com', 'https://accounts.google.com'],
    });
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    return {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      name: typeof payload.name === 'string' ? payload.name : '',
    };
  } catch {
    return null;
  }
}

export async function authDevice(req: Request, env: Env, now: number): Promise<DeviceCtx | null> {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '');
  if (!m) return null;
  const hash = await sha256Hex(m[1]!);
  const row = await env.DB.prepare(
    'SELECT id, shop_id, google_sub FROM devices WHERE token_hash = ? AND revoked_at IS NULL',
  )
    .bind(hash)
    .first<{ id: string; shop_id: string; google_sub: string }>();
  if (!row) return null;
  await env.DB.prepare('UPDATE devices SET last_seen = ? WHERE id = ? AND last_seen < ?').bind(now, row.id, now - 600_000).run();
  return { deviceId: row.id, shopId: row.shop_id, sub: row.google_sub };
}
