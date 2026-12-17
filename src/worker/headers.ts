// Security headers sent with every response.
// The app is built as separate files, so the policy only allows this site's own scripts and styles:
// no inline code, no other websites, no eval.
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'none'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "require-trusted-types-for 'script'",
  // One named policy, which approves only the service worker's address (src/app/lib/swreg.ts): without it, the
  // browser refuses to install the service worker, and reminders can't start.
  'trusted-types slancio-sw',
].join('; ');

const BASE: Record<string, string> = {
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

// Files under /assets/ have a content hash in their name, so they never change and can be kept.
// Everything else (the page, the offline helper, the data) is never stored by the browser cache.
export function cacheFor(pathname: string): string {
  return pathname.startsWith('/assets/') ? 'private, max-age=31536000, immutable' : 'no-store';
}

export function withHeaders(res: Response, pathname = ''): Response {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(BASE)) r.headers.set(k, v);
  r.headers.set('Cache-Control', cacheFor(pathname));
  return r;
}

export const text = (status: number, msg: string): Response =>
  withHeaders(new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));

export const json = (status: number, obj: unknown): Response =>
  withHeaders(
    new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } }),
  );
