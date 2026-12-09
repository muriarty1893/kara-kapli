import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import { fail } from './http';
import { pull, push } from './sync';
import { createInvite, createShop, deleteShop, joinShop, listDevices, recoverShop, removeDevice, setPushToken } from './shops';

export interface Env {
  DB: D1Database;
  GOOGLE_CLIENT_ID: string;
  MIN_APP_BUILD: string;
  /** Firebase service-account JSON (a Worker secret). Unset: no FCM wake-ups, everything else works. */
  FCM_SERVICE_ACCOUNT?: string;
}

export interface Deps {
  jwks: JWTVerifyGetKey;
  now(): number;
  /** Outgoing requests (Google's token endpoint, FCM); faked in tests. */
  fetch: typeof fetch;
}

export type Handler = (
  req: Request,
  env: Env,
  deps: Deps,
  params: Record<string, string>,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
) => Promise<Response>;

// 'METHOD /path' -> handler. A ':name' segment matches one path segment and arrives in params.
export const routes: Record<string, Handler> = {
  'POST /v1/shops': createShop,
  'POST /v1/invites': createInvite,
  'POST /v1/join': joinShop,
  'POST /v1/recover': recoverShop,
  'GET /v1/devices': listDevices,
  'DELETE /v1/devices/:id': removeDevice,
  'PUT /v1/devices/me/push': setPushToken,
  'DELETE /v1/shop': deleteShop,
  'POST /v1/sync/push': push,
  'GET /v1/sync/pull': pull,
};

function matchRoute(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
  const exact = routes[`${method} ${path}`];
  if (exact) return { handler: exact, params: {} };
  const parts = path.split('/');
  for (const [key, handler] of Object.entries(routes)) {
    if (!key.includes(':')) continue;
    const [m, pattern] = key.split(' ') as [string, string];
    const pp = pattern.split('/');
    if (m !== method || pp.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const ok = pp.every((seg, i) => {
      if (!seg.startsWith(':')) return seg === parts[i];
      if (!parts[i]) return false;
      params[seg.slice(1)] = decodeURIComponent(parts[i]!);
      return true;
    });
    if (ok) return { handler, params };
  }
  return null;
}

// Without a ctx (some tests), work handed to waitUntil still runs, just unawaited.
const detached: Pick<ExecutionContext, 'waitUntil'> = { waitUntil: (p) => void p.catch(() => undefined) };

export function makeHandler(
  deps: Deps,
): (req: Request, env: Env, ctx?: Pick<ExecutionContext, 'waitUntil'>) => Promise<Response> {
  return async (req, env, ctx = detached) => {
    const build = Number(req.headers.get('X-App-Build') ?? 0) || 0;
    if (build < Number(env.MIN_APP_BUILD)) return fail(426, 'update_required');
    const path = new URL(req.url).pathname;
    const route = matchRoute(req.method, path);
    if (!route) return fail(404, 'not_found');
    try {
      return await route.handler(req, env, deps, route.params, ctx);
    } catch (err) {
      // Method, path and the error only: never the body or the Authorization header.
      console.error(`${req.method} ${path} failed:`, err);
      return fail(500, 'server_error');
    }
  };
}

const handler = makeHandler({
  jwks: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  now: Date.now,
  fetch: (input, init) => fetch(input, init),
});

export default { fetch: handler } satisfies ExportedHandler<Env>;
