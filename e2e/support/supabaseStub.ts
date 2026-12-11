import { randomUUID } from 'node:crypto';
import type { Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHandler, type Deps, type PhotoRow } from '../../supabase/functions/cloud/handler';
import { createAiHandler, type TargetStore } from '../../supabase/functions/ai/handler';
import { AiProviderError, type AiProvider } from '../../supabase/functions/ai/provider';

/** A real, decodable JPEG (a drawn test picture, NOT a photograph). Stands in for what the image model would return. */
export const FIXTURE_JPEG = readFileSync(join(import.meta.dirname, 'fixtures/target-512x768.jpg'));

/**
 * Stand-in for the Supabase HTTP API, so the REAL supabase-js client and the REAL Edge Function handler
 * (supabase/functions/cloud/handler.ts) run end to end. It is written from my understanding of the
 * Supabase API; it does NOT prove behaviour against a real project.
 */
export const HOST = 'https://stub.supabase.test';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const cors = (origin: string) => ({
  'access-control-allow-origin': origin || '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
});

function parseMultipartFile(body: Buffer, contentType: string): { data: Buffer; mime: string } | null {
  const m = /boundary=(.+)$/.exec(contentType);
  if (!m) return null;
  const boundary = Buffer.from(`--${m[1]}`);
  let pos = body.indexOf(boundary);
  while (pos !== -1) {
    const next = body.indexOf(boundary, pos + boundary.length);
    if (next === -1) break;
    const part = body.subarray(pos + boundary.length + 2, next - 2); // strip CRLF around the part
    const headEnd = part.indexOf('\r\n\r\n');
    const head = part.subarray(0, headEnd).toString();
    if (/name=""/.test(head)) {
      const mime = /content-type:\s*([^\r\n]+)/i.exec(head)?.[1] ?? '';
      return { data: Buffer.from(part.subarray(headEnd + 4)), mime };
    }
    pos = next;
  }
  return null;
}

export class SupabaseStub {
  users = new Map<string, { id: string; anonymous?: boolean; email?: string }>();
  tokens = new Map<string, string>();
  objects = new Map<string, { data: Buffer; mime: string }>();
  rows = new Map<string, PhotoRow>();
  profiles = new Map<string, { nickname: string | null; preferences: unknown }>();
  requests: { method: string; path: string }[] = [];
  /** Set to make the next N storage uploads fail at the network level. */
  failUploads = 0;
  signups = 0;
  /** What the pretend Google sign-in does when the browser is sent there. */
  oauthMode: 'ok' | 'identity-exists' | 'denied' | 'not-enabled' = 'ok';
  googleEmail = 'tester@example.com';
  /** The stubbed `ai` function refuses anonymous identities (AI_REQUIRE_SIGN_IN=true). */
  requireSignIn = false;
  private oauthCodes = new Map<string, { linkUid: string | null }>();
  /** What the stubbed `ai` function uses. null = "no OPENAI_API_KEY on the server". */
  aiProvider: AiProvider | null = null;
  /** Images the stubbed image model has "generated", by storage path. */
  targetObjects = new Map<string, Buffer>();
  targetRows = new Map<string, 'generating' | 'ready' | 'failed'>();
  aiRequests: { path: string; body: unknown }[] = [];

  count(re: RegExp, method?: string) {
    return this.requests.filter((r) => re.test(r.path) && (!method || r.method === method)).length;
  }
  userObjects(uid: string) {
    return [...this.objects.keys()].filter((k) => k.startsWith(`${uid}/`));
  }

  private userOf(auth: string | null): string | null {
    const t = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
    return (t && this.tokens.get(t)) || null;
  }

  private deps(): Deps {
    return {
      now: () => Date.now(),
      authenticate: async (h) => {
        const uid = this.userOf(h);
        return uid && this.users.has(uid) ? { userId: uid } : null;
      },
      user: {
        statObject: async (p) => {
          const o = this.objects.get(p);
          return o ? { size: o.data.length, mime: o.mime } : null;
        },
        removeObjects: async (ps) => ps.forEach((p) => this.objects.delete(p)),
        insertPhoto: async (r) => {
          if (this.rows.has(r.id)) return 'exists';
          if ([...this.rows.values()].filter((x) => x.user_id === r.user_id).length >= 500) return 'quota';
          this.rows.set(r.id, r);
          return 'created';
        },
        findPhotoPath: async (id) => this.rows.get(id)?.storage_path ?? null,
        deletePhotoRow: async (id) => void this.rows.delete(id),
      },
      admin: {
        listObjectPaths: async (uid) => this.userObjects(uid),
        removeObjects: async (ps) => ps.forEach((p) => this.objects.delete(p)),
        deleteUser: async (uid) => {
          this.users.delete(uid);
          for (const [id, r] of [...this.rows]) if (r.user_id === uid) this.rows.delete(id);
          this.profiles.delete(uid);
          for (const [t, u] of [...this.tokens]) if (u === uid) this.tokens.delete(t);
        },
      },
    };
  }

  private aiTargets(): TargetStore {
    return {
      claim: async (key) => {
        const st = this.targetRows.get(key);
        if (st === 'ready') return 'ready';
        if (st === 'generating') return 'in_progress';
        this.targetRows.set(key, 'generating');
        return 'claimed';
      },
      countClaimsSince: async () => this.targetRows.size,
      putImage: async (path, bytes) => void this.targetObjects.set(path, Buffer.from(bytes)),
      markReady: async (key) => void this.targetRows.set(key, 'ready'),
      markFailed: async (key) => void this.targetRows.set(key, 'failed'),
      publicUrl: (path) => `${HOST}/storage/v1/object/public/targets/${path}`,
    };
  }

  async install(page: Page) {
    const handler = createHandler(this.deps());
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the getter below must read the CURRENT provider of this stub
    const stub = this;
    const aiHandler = createAiHandler({
      now: () => Date.now(),
      authenticate: async (h) => {
        const uid = this.userOf(h);
        const u = uid ? this.users.get(uid) : undefined;
        return u ? { userId: u.id, anonymous: u.anonymous !== false } : null;
      },
      get requireSignedIn() { return stub.requireSignIn; },
      get provider() { return stub.aiProvider; },
      targets: this.aiTargets(),
      sleep: async () => {},
      limits: { visionPerMin: 1000, targetPerHour: 1000, targetDaily: 1000 },
    });
    await page.route(`${HOST}/**`, async (route: Route) => {
      const req = route.request();
      const url = new URL(req.url());
      const origin = req.headers()['origin'] ?? '*';
      const headers = cors(origin);
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      this.requests.push({ method: req.method(), path: url.pathname });
      const json = (status: number, body: unknown) => route.fulfill({ status, headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });

      // ── Auth: anonymous sign-up ──
      if (url.pathname === '/auth/v1/signup' && req.method() === 'POST') {
        this.signups++;
        const id = randomUUID();
        this.users.set(id, { id, anonymous: true });
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', aud: 'authenticated', is_anonymous: true, exp })}.stub-signature`;
        this.tokens.set(token, id);
        return json(200, {
          access_token: token,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: exp,
          refresh_token: `refresh-${id}`,
          user: { id, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
        });
      }

      // ── Auth: pretend Google sign-in (the real one lives on Google's and Supabase's servers) ──
      const redirectTo = url.searchParams.get('redirect_to') ?? `${HOST}/`;
      if (url.pathname === '/auth/v1/user/identities/authorize' && req.method() === 'GET') {
        if (this.oauthMode === 'not-enabled') return json(400, { code: 400, error_code: 'manual_linking_disabled', msg: 'Manual linking is disabled' });
        const uid = this.userOf(req.headers()['authorization'] ?? null);
        if (!uid) return json(401, { code: 401, error_code: 'no_authorization', msg: 'unauthorized' });
        return json(200, { url: `${HOST}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&link_uid=${uid}` });
      }
      if (url.pathname === '/auth/v1/authorize' && req.method() === 'GET') {
        const sep = redirectTo.includes('?') ? '&' : '?';
        let location: string;
        if (this.oauthMode === 'denied') location = `${redirectTo}${sep}error=access_denied&error_code=access_denied&error_description=denied`;
        else if (this.oauthMode === 'identity-exists' && url.searchParams.get('link_uid')) location = `${redirectTo}${sep}error=server_error&error_code=identity_already_exists&error_description=exists`;
        else if (this.oauthMode === 'not-enabled') return json(400, { code: 400, error_code: 'validation_failed', msg: 'Unsupported provider: provider is not enabled' });
        else {
          const code = `stub-code-${this.oauthCodes.size + 1}`;
          this.oauthCodes.set(code, { linkUid: url.searchParams.get('link_uid') });
          location = `${redirectTo}${sep}code=${code}`;
        }
        return route.fulfill({ status: 302, headers: { location, ...headers } });
      }
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce' && req.method() === 'POST') {
        const { auth_code } = JSON.parse(req.postData() ?? '{}') as { auth_code?: string };
        const entry = auth_code ? this.oauthCodes.get(auth_code) : undefined;
        if (!entry) return json(400, { code: 400, error_code: 'bad_code_verifier', msg: 'invalid flow state' });
        this.oauthCodes.delete(auth_code as string);
        const id = entry.linkUid && this.users.has(entry.linkUid) ? entry.linkUid : randomUUID();
        this.users.set(id, { id, anonymous: false, email: this.googleEmail });
        const exp = Math.floor(Date.now() / 1000) + 3600;
        const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', aud: 'authenticated', is_anonymous: false, email: this.googleEmail, exp })}.stub-signature`;
        this.tokens.set(token, id);
        return json(200, {
          access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: `refresh-${id}`,
          user: { id, aud: 'authenticated', role: 'authenticated', email: this.googleEmail, is_anonymous: false, app_metadata: { provider: 'google' }, user_metadata: {}, created_at: new Date().toISOString() },
        });
      }

      // ── Storage upload ──
      const up = /^\/storage\/v1\/object\/photos\/(.+)$/.exec(url.pathname);
      if (up && req.method() === 'POST') {
        const uid = this.userOf(req.headers()['authorization'] ?? null);
        const path = decodeURIComponent(up[1]);
        if (this.failUploads > 0) {
          this.failUploads--;
          return route.abort('failed');
        }
        if (!uid) return json(401, { statusCode: '401', error: 'Unauthorized', message: 'Invalid JWT' });
        if (!path.startsWith(`${uid}/`)) return json(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
        if (this.objects.has(path)) return json(409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
        const file = parseMultipartFile(req.postDataBuffer() ?? Buffer.alloc(0), req.headers()['content-type'] ?? '');
        if (!file) return json(400, { statusCode: '400', error: 'Bad Request', message: 'no file part' });
        this.objects.set(path, { data: file.data, mime: file.mime });
        return json(200, { Key: `photos/${path}`, Id: randomUUID() });
      }

      // ── Edge Function: the REAL handler ──
      if (url.pathname.startsWith('/functions/v1/cloud')) {
        const method = req.method();
        const r = await handler(
          new Request(`${HOST}${url.pathname.replace('/functions/v1', '/functions/v1')}`, {
            method,
            headers: req.headers(),
            body: method === 'GET' || method === 'HEAD' ? undefined : (req.postData() ?? undefined),
          }),
        );
        return route.fulfill({ status: r.status, headers: { ...Object.fromEntries(r.headers), ...headers }, body: await r.text() });
      }

      // ── Edge Function "ai": the REAL handler, with a stubbed model behind it ──
      if (url.pathname.startsWith('/functions/v1/ai')) {
        const method = req.method();
        const text = req.postData() ?? undefined;
        let parsed: unknown = null;
        try { parsed = text ? JSON.parse(text) : null; } catch { /* keep null */ }
        this.aiRequests.push({ path: url.pathname.replace('/functions/v1', ''), body: parsed });
        const r = await aiHandler(new Request(`${HOST}${url.pathname}`, { method, headers: req.headers(), body: method === 'GET' || method === 'HEAD' ? undefined : text }));
        return route.fulfill({ status: r.status, headers: { ...Object.fromEntries(r.headers), ...headers }, body: await r.text() });
      }

      // ── Public bucket "targets" (reference pictures) ──
      const pub = /^\/storage\/v1\/object\/public\/targets\/(.+)$/.exec(url.pathname);
      if (pub && req.method() === 'GET') {
        const bytes = this.targetObjects.get(decodeURIComponent(pub[1]));
        if (!bytes) return json(404, { message: 'Object not found' });
        return route.fulfill({ status: 200, headers: { ...headers, 'content-type': 'image/jpeg' }, body: bytes });
      }

      // ── PostgREST ──
      if (url.pathname === '/rest/v1/wife_profiles' && req.method() === 'POST') {
        const uid = this.userOf(req.headers()['authorization'] ?? null);
        if (!uid) return json(401, { message: 'JWT expired' });
        const body = JSON.parse(req.postData() ?? '{}') as { user_id?: string; nickname?: string | null; preferences?: unknown };
        if (body.user_id !== uid) return json(403, { code: '42501', message: 'new row violates row-level security policy for table "wife_profiles"' });
        this.profiles.set(uid, { nickname: body.nickname ?? null, preferences: body.preferences });
        return route.fulfill({ status: 201, headers, body: '' });
      }
      if (url.pathname === '/rest/v1/rpc/my_cloud_usage') {
        const uid = this.userOf(req.headers()['authorization'] ?? null);
        if (!uid) return json(401, { message: 'JWT expired' });
        const mine = [...this.rows.values()].filter((r) => r.user_id === uid);
        return json(200, [{ photo_count: mine.length, total_bytes: mine.reduce((a, r) => a + r.byte_size, 0) }]);
      }

      return json(404, { message: `stub: unhandled ${req.method()} ${url.pathname}` });
    });
  }
}

export interface StubAiOptions {
  /** Reported to the client. "mock" makes the app show its demo banner. */
  name?: 'openai' | 'mock';
  /** Make every image generation fail (as if the model refused). */
  failImage?: boolean;
  /** Delay (ms) before an image is returned, to observe the "preparing" state. */
  imageDelayMs?: number;
  /** After this many successful pictures every further one fails with "quota" (a used-up free allowance). */
  quotaAfter?: number;
  /** Confidence the stub reports for an environment analysis. */
  envConfidence?: number;
}

/**
 * A scripted test double standing behind the REAL `ai` handler. Its answers are fixed, valid model outputs; they are NOT
 * analyses of the pictures it receives. The tests use it to prove the app's plumbing (consent, requests, parsing, display).
 */
export function stubAiProvider(opts: StubAiOptions = {}): AiProvider & { imageCalls: number; visionCalls: { schemaName: string; images: number }[] } {
  const diff = { aspect: 'position', observation: '人物偏右', command: '老婆往左半步', target: 'wife', severity: 2, confidence: 0.8 } as const;
  const p = {
    name: opts.name ?? 'openai',
    visionModel: 'stub-vision',
    imageModel: 'stub-image',
    imageProviderName: 'cloudflare',
    visionNote: '測試用：圖片會送到測試供應商。',
    imageNote: '測試用：只送出姿勢代號。',
    imageCalls: 0,
    visionCalls: [] as { schemaName: string; images: number }[],
    async vision(call: { schemaName: string; images: unknown[] }) {
      p.visionCalls.push({ schemaName: call.schemaName, images: call.images.length });
      if (call.schemaName === 'environment') {
        return {
          sceneGuess: 'park', lightDirection: 'back', lightQuality: 'harsh', clutter: 'busy', recommendedShotType: 'full',
          backgroundNote: '後方有人群與招牌', suggestions: ['站在樹蔭下'], confidence: opts.envConfidence ?? 0.8,
        };
      }
      if (call.schemaName === 'live_compare') return { differences: [diff], summary: '再往左一點', confidence: 0.8 };
      return {
        differences: [diff], summary: '整體接近目標，人物略偏右', matchLevel: 'close', verdict: 'retouch', verdictReason: '構圖接近，亮度可再調整',
        retouchSuggestions: [{ kind: 'brightness', note: '臉部略暗，可以提亮一點' }], nextShotAdvice: '老婆往左半步再拍一張', confidence: 0.8,
      };
    },
    generateImage: async () => {
      if (opts.quotaAfter !== undefined && p.imageCalls >= opts.quotaAfter) throw new AiProviderError('quota', false, 429);
      p.imageCalls++;
      if (opts.imageDelayMs) await new Promise((r) => setTimeout(r, opts.imageDelayMs));
      if (opts.failImage) throw new AiProviderError('refused', false);
      return { bytes: new Uint8Array(FIXTURE_JPEG), mime: 'image/jpeg' as const };
    },
  };
  return p as unknown as AiProvider & { imageCalls: number; visionCalls: { schemaName: string; images: number }[] };
}
