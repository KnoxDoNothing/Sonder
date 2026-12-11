// Small helpers shared by Edge Functions (pure: no Deno or Supabase imports, so Node tests can load them).

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
};

export function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS, ...extra } });
}

export const fail = (status: number, code: string, message: string, extra?: Record<string, string>) =>
  json(status, { error: { code, message } }, extra);

/** Best-effort per-instance limiter. Serverless instances do not share memory, so this is a speed bump, not a guarantee. */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { start: number; n: number }>();
  return (key: string, now: number): { ok: boolean; retryAfterSec: number } => {
    const h = hits.get(key);
    if (!h || now - h.start >= windowMs) {
      hits.set(key, { start: now, n: 1 });
      return { ok: true, retryAfterSec: 0 };
    }
    h.n++;
    return h.n <= limit ? { ok: true, retryAfterSec: 0 } : { ok: false, retryAfterSec: Math.ceil((h.start + windowMs - now) / 1000) };
  };
}
