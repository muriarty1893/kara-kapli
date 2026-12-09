import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { sha256Hex } from '../src/auth';
import type { Deps, Env } from '../src/index';

const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), alg: 'RS256', kid: 'test-key' };

export const TEST_AUD = 'test-client-id';
export const TEST_NOW = 1_800_000_000_000;

export const testDeps: Deps = {
  jwks: createLocalJWKSet({ keys: [jwk] }),
  now: () => TEST_NOW,
  fetch: () => Promise.reject(new Error('no network in tests')),
};

export async function googleToken(
  claims: Partial<{ sub: string; email: string; name: string; aud: string; iss: string; exp: number }> = {},
): Promise<string> {
  const c = {
    sub: 'g1',
    email: 'a@b.c',
    name: 'Ali',
    aud: TEST_AUD,
    iss: 'https://accounts.google.com',
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...claims,
  };
  return new SignJWT({ email: c.email, name: c.name })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject(c.sub)
    .setAudience(c.aud)
    .setIssuer(c.iss)
    .setIssuedAt()
    .setExpirationTime(c.exp)
    .sign(privateKey);
}

export async function seedDevice(env: Env, opts: { token: string; shopId?: string; deviceId?: string; sub?: string; revoked?: boolean }) {
  const shopId = opts.shopId ?? 's1';
  await env.DB.prepare('INSERT OR IGNORE INTO shops (id, created_at) VALUES (?, 0)').bind(shopId).run();
  await env.DB
    .prepare(
      'INSERT INTO devices (id, shop_id, google_sub, token_hash, label, created_at, last_seen, revoked_at) VALUES (?, ?, ?, ?, ?, 0, 0, ?)',
    )
    .bind(opts.deviceId ?? 'd1', shopId, opts.sub ?? 'g1', await sha256Hex(opts.token), 'tel', opts.revoked ? 1 : null)
    .run();
}
