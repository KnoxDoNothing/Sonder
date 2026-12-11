export interface CloudConfig {
  url: string;
  anonKey: string;
}

/** Reads build-time config. The anon/publishable key is public by design; AI provider secrets never live here. */
export function readCloudConfig(env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>): CloudConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return null;
  } catch {
    return null;
  }
  return { url: url.replace(/\/+$/, ''), anonKey };
}

export const AUTH_STORAGE_KEY = 'wifeshot-auth';

/** True if a Supabase session was saved earlier. Lets us avoid loading the cloud library for guests. */
export function hasStoredSession(): boolean {
  try {
    return localStorage.getItem(AUTH_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

/** Set just before leaving for Google, so that coming back is recognised and ordinary guests never load the cloud library. */
export const OAUTH_PENDING_KEY = 'wifeshot-oauth-pending';
export const oauthPending = {
  set() { try { localStorage.setItem(OAUTH_PENDING_KEY, String(Date.now())); } catch { /* storage blocked */ } },
  clear() { try { localStorage.removeItem(OAUTH_PENDING_KEY); } catch { /* storage blocked */ } },
  /** A marker older than 15 minutes is a sign-in that was abandoned. */
  isSet(now = Date.now()): boolean {
    try {
      const v = Number(localStorage.getItem(OAUTH_PENDING_KEY));
      return Number.isFinite(v) && v > 0 && now - v < 15 * 60_000;
    } catch { return false; }
  },
};

/** Reads what Google/Supabase put in the address after redirecting back (query for PKCE, hash for errors). */
export function readOAuthParams(href: string): { code: string | null; errorCode: string | null; error: string | null } {
  const u = new URL(href);
  const h = new URLSearchParams(u.hash.replace(/^#/, ''));
  const get = (k: string) => u.searchParams.get(k) ?? h.get(k);
  return { code: get('code'), errorCode: get('error_code'), error: get('error') };
}

export function classifyOAuthError(p: { errorCode: string | null; error: string | null }): 'identity-exists' | 'denied' | 'failed' {
  if (p.errorCode === 'identity_already_exists') return 'identity-exists';
  if (p.error === 'access_denied') return 'denied';
  return 'failed';
}
