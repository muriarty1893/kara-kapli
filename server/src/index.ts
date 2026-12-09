import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import { fail } from './http';

export interface Env {
  DB: D1Database;
  GOOGLE_CLIENT_ID: string;
  MIN_APP_BUILD: string;
}

export interface Deps {
  jwks: JWTVerifyGetKey;
  now(): number;
}

export type Handler = (req: Request, env: Env, deps: Deps) => Promise<Response>;

// Later tasks add entries: 'METHOD /path' -> handler.
export const routes: Record<string, Handler> = {};

export function makeHandler(deps: Deps): (req: Request, env: Env) => Promise<Response> {
  return async (req, env) => {
    const build = Number(req.headers.get('X-App-Build') ?? 0) || 0;
    if (build < Number(env.MIN_APP_BUILD)) return fail(426, 'update_required');
    const route = routes[`${req.method} ${new URL(req.url).pathname}`];
    if (!route) return fail(404, 'not_found');
    return route(req, env, deps);
  };
}

const handler = makeHandler({
  jwks: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  now: Date.now,
});

export default { fetch: handler } satisfies ExportedHandler<Env>;
