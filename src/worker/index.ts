// Slancio: Cloudflare Worker.
// Every request is checked here before anything is served, so the app and the data are only
// reachable with a valid Cloudflare Access sign-in by an allowed email.
// If any setting is missing, the Worker refuses every request (it fails closed).
import { verifyAccess } from './access.ts';
import { handleApi, type Db } from './api.ts';
import { purgeRemind, type PushEnv, runReminders, sendFriendPush } from './push.ts';
import { handlePush } from './pushapi.ts';
import { handleLists } from './lists.ts';
import { handleRecipes } from './recipes.ts';
import { handleSocial } from './social.ts';
import { schemaCurrent } from './schemacheck.ts';
import { purgeSocial } from './socialdb.ts';
import { text, withHeaders } from './headers.ts';

export interface Env extends PushEnv {
  TEAM_DOMAIN: string;
  POLICY_AUD: string;
  ALLOWED_EMAILS: string;
  DB?: Db;
  ASSETS?: { fetch(req: Request): Promise<Response> };
}

const TEAM_RE = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/;

function configured(env: Env): env is Env & Required<Pick<Env, 'DB' | 'ASSETS'>> {
  return (
    TEAM_RE.test(env.TEAM_DOMAIN || '') &&
    /^[a-f0-9]{64}$/.test(env.POLICY_AUD || '') &&
    String(env.ALLOWED_EMAILS || '').includes('@') &&
    !!env.DB &&
    !!env.ASSETS
  );
}

/** A short, one-way tag for an email, so logs can tell people apart without holding their address. */
async function tag(email: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email)));
  return [...h.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** The kind of address, never the full path or anything sent in the request. */
const route = (path: string): string =>
  path === '/api/docs'
    ? '/api/docs'
    : path.startsWith('/api/docs/')
      ? '/api/docs/:name'
      : path === '/api/forget'
        ? '/api/forget'
        : path === '/api/push' || path.startsWith('/api/push/')
          ? '/api/push'
          : path === '/api/social' || path.startsWith('/api/social/')
            ? '/api/social'
            : // Recipes: never the recipe's code or anything searched for (the search is in the body, never logged).
              path === '/api/recipes' || path.startsWith('/api/recipes/')
              ? '/api/recipes'
              : // Shopping lists: never a list's id.
                path === '/api/lists' || path.startsWith('/api/lists/')
                ? '/api/lists'
                : path.startsWith('/api/')
                  ? '/api/other'
                  : 'app';

/** One line per refused, failed or deleting request: what, how it ended, and why. Never bodies or emails. */
async function log(request: Request, status: number, reason: string, user: string | null): Promise<void> {
  try {
    console.log(
      JSON.stringify({
        at: 'slancio',
        method: request.method,
        route: route(new URL(request.url).pathname),
        status,
        reason,
        who: user ? await tag(user) : null,
        ray: request.headers.get('cf-ray') ?? undefined,
      }),
    );
  } catch {
    /* logging never breaks a request */
  }
}

export default {
  async fetch(request: Request, env: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    let user: string | null = null;
    try {
      if (!configured(env)) {
        await log(request, 503, 'not configured', null);
        return text(503, 'This site is not set up yet.');
      }
      user = await verifyAccess(request, env);
      if (!user) {
        await log(request, 403, 'no valid sign-in', null);
        return text(403, 'You do not have access to this site.');
      }
      const url = new URL(request.url);
      // A database from before #166 that was not wiped (security A-7): served as if not set up. Not for deleting
      // everything, which only erases (safe on any schema) and is the route nearest D1's 50 statements a request.
      const deleteAll = request.method === 'DELETE' && url.pathname === '/api/docs';
      if (!deleteAll && !(await schemaCurrent(env.DB))) {
        await log(request, 503, 'old schema', user);
        return text(503, 'This site is not set up yet.');
      }
      if (url.pathname.startsWith('/api/')) {
        const r =
          url.pathname === '/api/push' || url.pathname.startsWith('/api/push/')
            ? await handlePush(request, env, url, user)
            : url.pathname === '/api/social' || url.pathname.startsWith('/api/social/')
              ? await handleSocial(request, env.DB, url, user)
              : url.pathname === '/api/recipes' || url.pathname.startsWith('/api/recipes/')
                ? await handleRecipes(request, env.DB, url, user)
                : url.pathname === '/api/lists' || url.pathname.startsWith('/api/lists/')
                  ? await handleLists(request, env.DB, url, user)
                  : await handleApi(request, env.DB, url, user);
        if (r.reason) await log(request, r.res.status, r.reason, user);
        // A Friends notification (stage 4): sent once the answer has gone, so the person acting never waits for it.
        // (Without a context to wait on, as in the tests, it is sent before answering.)
        // A shopping list's change tells each other member who switched it on (31 Dec).
        const notes = r.notify ? (Array.isArray(r.notify) ? r.notify : [r.notify]) : [];
        if (notes.length) {
          const sending = Promise.all(notes.map((n) => sendFriendPush(env, n).catch(() => 0)));
          if (ctx) ctx.waitUntil(sending);
          else await sending;
        }
        return r.res;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        await log(request, 405, 'method', user);
        return text(405, 'Method not allowed');
      }
      return withHeaders(await env.ASSETS.fetch(request), url.pathname);
    } catch (e) {
      await log(request, 500, `error: ${e instanceof Error ? e.name : 'unknown'}`, user);
      return text(500, 'Something went wrong. Please try again.');
    }
  },
  /** Every minute (16 Dec: a reminder before a workout can't wait 15): send the reminders that are due. Every 15
   *  minutes: erase old posts and handle holds (socialdb.ts) and days gone from the plan schedules. Needs no sign-in: it
   *  reads only the reminders tables, and erases only by date. */
  async scheduled(
    event: { scheduledTime?: number } | undefined,
    env: Env,
    ctx: { waitUntil(p: Promise<unknown>): void },
  ): Promise<void> {
    const failed = (job: string) => (e: unknown) =>
      console.log(JSON.stringify({ at: 'slancio', job, error: e instanceof Error ? e.name : 'unknown' }));
    ctx.waitUntil(runReminders(env).catch(failed('reminders')));
    // Called without a time (as the tests do), the 15-minute jobs run too.
    const t = event?.scheduledTime;
    if (env.DB && (typeof t !== 'number' || new Date(t).getUTCMinutes() % 15 === 0)) {
      ctx.waitUntil(purgeSocial(env.DB, Date.now()).catch(failed('social')));
      ctx.waitUntil(purgeRemind(env.DB, new Date(t ?? Date.now())).catch(failed('remind')));
    }
  },
};
