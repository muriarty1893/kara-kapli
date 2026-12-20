import { authDevice, newSecret, sha256Hex, verifyGoogleToken, type GoogleUser } from './auth';
import { fail, json } from './http';
import type { Env, Handler } from './index';

const INVITE_TTL_MS = 600_000;
const JOIN_WINDOW_MS = 3_600_000;
const JOIN_MAX_FAILURES = 10;

async function readBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await req.json();
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function cleanLabel(v: unknown): string | null {
  return typeof v === 'string' ? v.trim().slice(0, 60) : null;
}

async function googleUser(req: Request, env: Env, jwks: Parameters<typeof verifyGoogleToken>[2]): Promise<GoogleUser | null> {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') ?? '');
  return m ? verifyGoogleToken(m[1]!, env.GOOGLE_CLIENT_ID, jwks) : null;
}

function addDevice(env: Env, shopId: string, user: GoogleUser, label: string, now: number) {
  const deviceId = crypto.randomUUID();
  const token = newSecret(32);
  const stmt = sha256Hex(token).then((hash) =>
    env.DB.prepare(
      'INSERT INTO devices (id, shop_id, google_sub, token_hash, label, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).bind(deviceId, shopId, user.sub, hash, label, now, now),
  );
  return { deviceId, token, stmt };
}

async function memberShops(env: Env, googleSub: string) {
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.created_at AS createdAt,
            (SELECT count(*) FROM devices d WHERE d.shop_id = s.id AND d.revoked_at IS NULL) AS devices
       FROM members m JOIN shops s ON s.id = m.shop_id
      WHERE m.google_sub = ?
      ORDER BY s.created_at DESC, s.id`,
  )
    .bind(googleSub)
    .all<{ id: string; createdAt: number; devices: number }>();
  return results;
}

export const createShop: Handler = async (req, env, deps) => {
  const user = await googleUser(req, env, deps.jwks);
  if (!user) return fail(401, 'unauthorized');
  const label = cleanLabel((await readBody(req))?.label);
  if (label === null) return fail(400, 'bad_request');
  const existing = await memberShops(env, user.sub);
  if (existing.length > 0) return json({ error: 'already_member', shops: existing }, 409);
  const now = deps.now();
  const shopId = crypto.randomUUID();
  const dev = addDevice(env, shopId, user, label, now);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO shops (id, created_at) VALUES (?, ?)').bind(shopId, now),
    env.DB.prepare('INSERT INTO members (shop_id, google_sub, email, name, joined_at) VALUES (?, ?, ?, ?, ?)').bind(
      shopId,
      user.sub,
      user.email,
      user.name,
      now,
    ),
    await dev.stmt,
  ]);
  return json({ shopId, deviceId: dev.deviceId, token: dev.token }, 201);
};

export const createInvite: Handler = async (req, env, deps) => {
  const ctx = await authDevice(req, env, deps.now());
  if (!ctx) return fail(401, 'unauthorized');
  const code = newSecret(16);
  const expiresAt = deps.now() + INVITE_TTL_MS;
  await env.DB.prepare('INSERT INTO invites (code_hash, shop_id, created_by_device, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(code), ctx.shopId, ctx.deviceId, expiresAt)
    .run();
  return json({ code, expiresAt }, 201);
};

export const joinShop: Handler = async (req, env, deps) => {
  const user = await googleUser(req, env, deps.jwks);
  if (!user) return fail(401, 'unauthorized');
  const body = await readBody(req);
  const label = cleanLabel(body?.label);
  if (typeof body?.code !== 'string' || label === null) return fail(400, 'bad_request');
  const now = deps.now();

  const failures = await env.DB.prepare('SELECT count(*) AS n FROM join_attempts WHERE sub = ? AND at > ?')
    .bind(user.sub, now - JOIN_WINDOW_MS)
    .first<{ n: number }>();
  if ((failures?.n ?? 0) >= JOIN_MAX_FAILURES) return fail(429, 'rate_limited');

  // Single statement claims the code, so two phones cannot both use it.
  const claimed = await env.DB.prepare(
    'UPDATE invites SET used_at = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at >= ? RETURNING shop_id',
  )
    .bind(now, await sha256Hex(body.code.trim()), now)
    .first<{ shop_id: string }>();
  if (!claimed) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM join_attempts WHERE at <= ?').bind(now - JOIN_WINDOW_MS),
      env.DB.prepare('INSERT INTO join_attempts (sub, at) VALUES (?, ?)').bind(user.sub, now),
    ]);
    return fail(404, 'invite_invalid');
  }

  const dev = addDevice(env, claimed.shop_id, user, label, now);
  await env.DB.batch([
    env.DB.prepare(
      'INSERT OR IGNORE INTO members (shop_id, google_sub, email, name, joined_at) VALUES (?, ?, ?, ?, ?)',
    ).bind(claimed.shop_id, user.sub, user.email, user.name, now),
    await dev.stmt,
  ]);
  return json({ shopId: claimed.shop_id, deviceId: dev.deviceId, token: dev.token }, 201);
};

export const listDevices: Handler = async (req, env, deps) => {
  const ctx = await authDevice(req, env, deps.now());
  if (!ctx) return fail(401, 'unauthorized');
  const { results } = await env.DB.prepare(
    `SELECT d.id, d.label, d.last_seen, m.name, m.email
       FROM devices d LEFT JOIN members m ON m.shop_id = d.shop_id AND m.google_sub = d.google_sub
      WHERE d.shop_id = ? AND d.revoked_at IS NULL
      ORDER BY d.created_at, d.id`,
  )
    .bind(ctx.shopId)
    .all<{ id: string; label: string; last_seen: number; name: string | null; email: string | null }>();
  return json({
    devices: results.map((r) => ({
      id: r.id,
      label: r.label,
      name: r.name ?? '',
      email: r.email ?? '',
      lastSeen: r.last_seen,
      self: r.id === ctx.deviceId,
    })),
  });
};

export const removeDevice: Handler = async (req, env, deps, params) => {
  const ctx = await authDevice(req, env, deps.now());
  if (!ctx) return fail(401, 'unauthorized');
  const now = deps.now();
  const id = params.id ?? '';
  // Removing someone else's last phone also takes away their membership, so they cannot "Defterimi geri getir"
  // back in; only a fresh invite does that. Removing your own phone (leave, "Unuttum") keeps it, so you can.
  // One batch (one transaction); the delete only follows a revoke made by this very request (revoked_at = now).
  const [res] = await env.DB.batch([
    env.DB.prepare('UPDATE devices SET revoked_at = ?1 WHERE id = ?2 AND shop_id = ?3 AND revoked_at IS NULL').bind(now, id, ctx.shopId),
    env.DB.prepare(
      `DELETE FROM members
        WHERE shop_id = ?3
          AND google_sub = (SELECT google_sub FROM devices WHERE id = ?2 AND shop_id = ?3 AND revoked_at = ?1)
          AND google_sub <> ?4
          AND NOT EXISTS (SELECT 1 FROM devices d
                           WHERE d.shop_id = ?3 AND d.google_sub = members.google_sub AND d.revoked_at IS NULL)`,
    ).bind(now, id, ctx.shopId, ctx.sub),
  ]);
  if (res!.meta.changes === 0) return fail(404, 'not_found');
  return new Response(null, { status: 204 });
};

export const deleteShop: Handler = async (req, env, deps) => {
  const ctx = await authDevice(req, env, deps.now());
  if (!ctx) return fail(401, 'unauthorized');
  // Child rows go with it through ON DELETE CASCADE (D1 enforces foreign keys).
  await env.DB.prepare('DELETE FROM shops WHERE id = ?').bind(ctx.shopId).run();
  return new Response(null, { status: 204 });
};

// A Google account that is a member of a shop gets a new device in it without an invite: the way back after a
// lost phone, "Unuttum", leaving from the last phone or a lost token. Several shops and no shopId: 409 with the list.
export const recoverShop: Handler = async (req, env, deps) => {
  const user = await googleUser(req, env, deps.jwks);
  if (!user) return fail(401, 'unauthorized');
  const body = await readBody(req);
  const label = cleanLabel(body?.label);
  const wanted = body?.shopId ?? null;
  if (label === null || (wanted !== null && typeof wanted !== 'string')) return fail(400, 'bad_request');

  const results = await memberShops(env, user.sub);
  if (wanted === null && results.length > 1) return json({ error: 'choose_shop', shops: results }, 409);
  const shop = wanted === null ? results[0] : results.find((r) => r.id === wanted);
  if (!shop) return fail(404, 'not_found');

  const dev = addDevice(env, shop.id, user, label, deps.now());
  await (await dev.stmt).run();
  return json({ shopId: shop.id, deviceId: dev.deviceId, token: dev.token }, 201);
};

const MAX_PUSH_TOKEN = 4096;

// This phone's FCM token (or null to forget it). A token another row holds moves here: a phone that joined
// again under a new device row must be woken once, not twice.
export const setPushToken: Handler = async (req, env, deps) => {
  const ctx = await authDevice(req, env, deps.now());
  if (!ctx) return fail(401, 'unauthorized');
  const body = await readBody(req);
  const token = body?.token;
  if (!(token === null || (typeof token === 'string' && token.length > 0 && token.length <= MAX_PUSH_TOKEN))) {
    return fail(400, 'bad_request');
  }
  const stmts = [env.DB.prepare('UPDATE devices SET push_token = ? WHERE id = ?').bind(token, ctx.deviceId)];
  if (token !== null) {
    stmts.unshift(env.DB.prepare('UPDATE devices SET push_token = NULL WHERE push_token = ? AND id != ?').bind(token, ctx.deviceId));
  }
  await env.DB.batch(stmts);
  return new Response(null, { status: 204 });
};
