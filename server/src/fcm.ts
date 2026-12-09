// Wakes a shop's other phones after a push: one data-only FCM message each, carrying no ledger data.
import { importPKCS8, SignJWT } from 'jose';
import type { Deps, Env } from './index';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const REFRESH_MARGIN_MS = 5 * 60_000;
/** FCM answers these for a token that will never work again. */
const DEAD_TOKEN_CODES = new Set(['UNREGISTERED', 'INVALID_ARGUMENT']);

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cached: { token: string; expiresAt: number; account: string } | null = null;

export function resetFcmCache() {
  cached = null;
}

function parseAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const a = JSON.parse(raw) as Partial<ServiceAccount>;
    return a.project_id && a.client_email && a.private_key ? (a as ServiceAccount) : null;
  } catch {
    return null;
  }
}

async function accessToken(a: ServiceAccount, deps: Deps): Promise<string> {
  const now = deps.now();
  if (cached && cached.account === a.client_email && cached.expiresAt - REFRESH_MARGIN_MS > now) return cached.token;
  const key = await importPKCS8(a.private_key, 'RS256');
  const iat = Math.floor(now / 1000);
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(a.client_email)
    .setSubject(a.client_email)
    .setAudience(TOKEN_URL)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 3600)
    .sign(key);
  const r = await deps.fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
  });
  if (!r.ok) throw new Error(`FCM token endpoint answered ${r.status}`);
  const b = (await r.json()) as { access_token?: string; expires_in?: number };
  if (!b.access_token) throw new Error('FCM token endpoint sent no access token');
  cached = { token: b.access_token, expiresAt: now + (b.expires_in ?? 3600) * 1000, account: a.client_email };
  return b.access_token;
}

/** True when FCM says this token is gone for good. */
async function isDeadToken(r: Response): Promise<boolean> {
  if (r.status !== 404 && r.status !== 400) return false;
  try {
    const b = (await r.json()) as { error?: { details?: { errorCode?: string }[] } };
    return (b.error?.details ?? []).some((d) => DEAD_TOKEN_CODES.has(d.errorCode ?? ''));
  } catch {
    return false;
  }
}

/** Never rejects: a lost wake-up only means the other phones find the change on their next poll. */
export async function notifyShop(env: Env, deps: Deps, shopId: string, exceptDeviceId: string): Promise<void> {
  try {
    const account = parseAccount(env.FCM_SERVICE_ACCOUNT);
    if (!account) return;
    const { results } = await env.DB.prepare(
      'SELECT id, push_token FROM devices WHERE shop_id = ? AND id != ? AND revoked_at IS NULL AND push_token IS NOT NULL',
    )
      .bind(shopId, exceptDeviceId)
      .all<{ id: string; push_token: string }>();
    if (results.length === 0) return;
    const bearer = await accessToken(account, deps);
    const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`;
    const outcomes = await Promise.allSettled(
      results.map(async (d) => {
        const r = await deps.fetch(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: { token: d.push_token, data: { t: 'sync' }, android: { priority: 'HIGH', collapse_key: 'sync', ttl: '600s' } },
          }),
        });
        if (r.ok) return null;
        if (await isDeadToken(r)) return d.id;
        throw new Error(`FCM send answered ${r.status}`);
      }),
    );
    const dead = outcomes.flatMap((o) => (o.status === 'fulfilled' && o.value ? [o.value] : []));
    const failed = outcomes.filter((o) => o.status === 'rejected').length;
    if (failed > 0) console.error(`FCM: ${failed} of ${results.length} wake-ups failed for one shop`);
    if (dead.length > 0) {
      await env.DB.batch(dead.map((id) => env.DB.prepare('UPDATE devices SET push_token = NULL WHERE id = ?').bind(id)));
    }
  } catch (err) {
    console.error('FCM wake-up failed:', err);
  }
}
