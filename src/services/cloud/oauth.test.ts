import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CloudError } from '@/types/cloud';
import { OAUTH_PENDING_KEY, classifyOAuthError, oauthPending, readOAuthParams } from './config';

const sb = vi.hoisted(() => ({
  created: 0,
  session: null as null | { user: { id: string; email?: string; is_anonymous?: boolean } },
  calls: [] as string[],
  linkArgs: null as unknown,
  oauthArgs: null as unknown,
  exchangeCode: null as string | null,
  linkError: null as unknown,
  exchangeError: null as unknown,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: (_u: string, _k: string, opts: unknown) => {
    sb.created++;
    (sb as unknown as { opts: unknown }).opts = opts;
    return {
      auth: {
        getSession: async () => ({ data: { session: sb.session } }),
        linkIdentity: async (a: unknown) => { sb.calls.push('link'); sb.linkArgs = a; return { error: sb.linkError }; },
        signInWithOAuth: async (a: unknown) => { sb.calls.push('oauth'); sb.oauthArgs = a; return { error: null }; },
        signOut: async (a: unknown) => { sb.calls.push(`signOut:${JSON.stringify(a)}`); sb.session = null; return { error: null }; },
        exchangeCodeForSession: async (code: string) => {
          sb.calls.push('exchange'); sb.exchangeCode = code;
          if (sb.exchangeError) return { data: { session: null }, error: sb.exchangeError };
          sb.session = { user: { id: 'g-1', email: 'me@gmail.com', is_anonymous: false } };
          return { data: { session: sb.session }, error: null };
        },
      },
    };
  },
}));

import { createSupabaseApi } from './supabaseApi';

const api = () => createSupabaseApi({ url: 'https://p.supabase.co', anonKey: 'k' });
const setUrl = (path: string) => window.history.replaceState(null, '', path);

beforeEach(() => {
  Object.assign(sb, { created: 0, session: null, calls: [], linkArgs: null, oauthArgs: null, exchangeCode: null, linkError: null, exchangeError: null });
  localStorage.clear();
  setUrl('/privacy');
});

describe('OAuth address parsing', () => {
  it('reads code from the query and errors from query or hash', () => {
    expect(readOAuthParams('https://a.test/privacy?code=abc')).toEqual({ code: 'abc', errorCode: null, error: null });
    expect(readOAuthParams('https://a.test/privacy#error=access_denied&error_code=x')).toEqual({ code: null, errorCode: 'x', error: 'access_denied' });
    expect(readOAuthParams('https://a.test/privacy')).toEqual({ code: null, errorCode: null, error: null });
  });
  it('classifies errors', () => {
    expect(classifyOAuthError({ errorCode: 'identity_already_exists', error: 'server_error' })).toBe('identity-exists');
    expect(classifyOAuthError({ errorCode: null, error: 'access_denied' })).toBe('denied');
    expect(classifyOAuthError({ errorCode: 'bad', error: 'server_error' })).toBe('failed');
  });
  it('the pending marker expires', () => {
    oauthPending.set();
    expect(oauthPending.isSet()).toBe(true);
    expect(oauthPending.isSet(Date.now() + 16 * 60_000)).toBe(false);
    oauthPending.clear();
    expect(oauthPending.isSet()).toBe(false);
    localStorage.setItem(OAUTH_PENDING_KEY, 'junk');
    expect(oauthPending.isSet()).toBe(false);
  });
});

describe('starting Google sign-in', () => {
  it('upgrades an anonymous identity in place (same user, backups stay) and returns to /privacy', async () => {
    sb.session = { user: { id: 'anon-1', is_anonymous: true } };
    await api().startGoogleSignIn();
    expect(sb.calls).toEqual(['link']);
    expect(sb.linkArgs).toEqual({ provider: 'google', options: { redirectTo: `${window.location.origin}/privacy` } });
    expect(oauthPending.isSet()).toBe(true);
  });
  it('signs in normally when there is no session', async () => {
    await api().startGoogleSignIn();
    expect(sb.calls).toEqual(['oauth']);
    expect((sb.oauthArgs as { provider: string }).provider).toBe('google');
  });
  it('"replace" drops the guest session locally first, then signs in', async () => {
    sb.session = { user: { id: 'anon-1', is_anonymous: true } };
    await api().startGoogleSignIn({ replaceAnonymous: true });
    expect(sb.calls).toEqual(['signOut:{"scope":"local"}', 'oauth']);
  });
  it('uses the PKCE flow and never lets the library read the address by itself', async () => {
    await api().startGoogleSignIn();
    expect((sb as unknown as { opts: Record<string, unknown> }).opts).toMatchObject({ auth: { flowType: 'pkce', detectSessionInUrl: false } });
  });
  it('says so when Google sign-in is not switched on in the project, and leaves no pending marker', async () => {
    sb.session = { user: { id: 'anon-1', is_anonymous: true } };
    sb.linkError = Object.assign(new Error('Manual linking is disabled'), { code: 'manual_linking_disabled' });
    await expect(api().startGoogleSignIn()).rejects.toMatchObject({ kind: 'sign-in-setup' });
    expect(oauthPending.isSet()).toBe(false);
  });
  it('is refused when the build has no cloud configuration', async () => {
    await expect(createSupabaseApi(null).startGoogleSignIn()).rejects.toBeInstanceOf(CloudError);
  });
});

describe('coming back from Google', () => {
  it('an ordinary page load does nothing and does not even load the cloud library', async () => {
    setUrl('/privacy?code=stray');
    expect(await api().completeOAuthReturn()).toEqual({ status: 'none' });
    expect(sb.created).toBe(0);
    expect(window.location.search).toBe('?code=stray'); // not ours: left alone
  });
  it('exchanges the code once, removes it from the address bar, and reports the account', async () => {
    oauthPending.set();
    setUrl('/privacy?code=the-code');
    const r = await api().completeOAuthReturn();
    expect(sb.exchangeCode).toBe('the-code');
    expect(r).toEqual({ status: 'signed-in', account: { userId: 'g-1', anonymous: false, email: 'me@gmail.com' } });
    expect(window.location.search).toBe('');
    expect(oauthPending.isSet()).toBe(false);
    expect(await api().completeOAuthReturn()).toEqual({ status: 'none' }); // a reload does not exchange again
    expect(sb.calls.filter((c) => c === 'exchange')).toHaveLength(1);
  });
  it('turns "this Google account is already linked elsewhere" into its own result, without exchanging anything', async () => {
    oauthPending.set();
    setUrl('/privacy?error=server_error&error_code=identity_already_exists');
    expect(await api().completeOAuthReturn()).toEqual({ status: 'error', kind: 'identity-exists' });
    expect(sb.calls).toEqual([]);
    expect(window.location.search).toBe('');
  });
  it('reports a refusal at Google and a failed exchange', async () => {
    oauthPending.set();
    setUrl('/privacy#error=access_denied');
    expect(await api().completeOAuthReturn()).toEqual({ status: 'error', kind: 'denied' });
    oauthPending.set();
    setUrl('/privacy?code=x');
    sb.exchangeError = new Error('bad verifier');
    expect(await api().completeOAuthReturn()).toEqual({ status: 'error', kind: 'failed' });
  });
  it('a stale marker without any return parameters changes nothing', async () => {
    oauthPending.set();
    expect(await api().completeOAuthReturn()).toEqual({ status: 'none' });
    expect(oauthPending.isSet()).toBe(true);
  });
});

describe('account', () => {
  it('reports anonymous vs Google accounts, and nothing for a guest who never signed in (no library load)', async () => {
    expect(await api().getAccount()).toBeNull();
    expect(sb.created).toBe(0);
    localStorage.setItem('wifeshot-auth', '{}');
    sb.session = { user: { id: 'a', is_anonymous: true } };
    expect(await api().getAccount()).toEqual({ userId: 'a', anonymous: true, email: null });
    sb.session = { user: { id: 'g', email: 'me@gmail.com', is_anonymous: false } };
    expect(await api().getAccount()).toEqual({ userId: 'g', anonymous: false, email: 'me@gmail.com' });
  });
  it('signing out only drops the local session', async () => {
    await api().signOutAccount();
    expect(sb.calls).toEqual(['signOut:{"scope":"local"}']);
  });
});
