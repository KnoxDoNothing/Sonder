// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createHandler, createRateLimiter, type Deps, type PhotoRow } from './handler';

const U = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const P = '33333333-3333-4333-8333-333333333333';

function makeDeps(over: Partial<{ objects: Record<string, { size: number; mime: string }>; rows: Map<string, PhotoRow>; user: string | null }> = {}) {
  const objects = { ...(over.objects ?? {}) };
  const rows = over.rows ?? new Map<string, PhotoRow>();
  const calls: string[] = [];
  const deps: Deps = {
    now: () => 1_000_000,
    authenticate: async (h) => (h === 'Bearer good' && over.user !== null ? { userId: over.user ?? U } : null),
    user: {
      statObject: async (p) => objects[p] ?? null,
      removeObjects: async (ps) => { calls.push(`user.remove:${ps.join(',')}`); ps.forEach((p) => delete objects[p]); },
      insertPhoto: async (r) => { if (rows.has(r.id)) return 'exists'; rows.set(r.id, r); return 'created'; },
      findPhotoPath: async (id) => rows.get(id)?.storage_path ?? null,
      deletePhotoRow: async (id) => { calls.push(`row.delete:${id}`); rows.delete(id); },
    },
    admin: {
      listObjectPaths: async (uid) => Object.keys(objects).filter((p) => p.startsWith(`${uid}/`)),
      removeObjects: async (ps) => { calls.push(`admin.remove:${ps.length}`); ps.forEach((p) => delete objects[p]); },
      deleteUser: async (uid) => { calls.push(`admin.deleteUser:${uid}`); },
    },
  };
  return { deps, objects, rows, calls };
}

const call = (h: ReturnType<typeof createHandler>, method: string, path: string, body?: unknown, auth: string | null = 'Bearer good') =>
  h(new Request(`https://x.supabase.co/functions/v1/cloud${path}`, {
    method,
    headers: { ...(auth ? { authorization: auth } : {}), 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  }));
const backupBody = (over = {}) => ({ photoId: P, mime: 'image/jpeg', width: 1080, height: 1920, ...over });

describe('auth and routing', () => {
  it('answers CORS preflight without auth', async () => {
    const r = await createHandler(makeDeps().deps)(new Request('https://x/cloud/backup', { method: 'OPTIONS' }));
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-headers')).toContain('authorization');
  });
  it.each([null, 'Bearer bad', 'garbage'])('rejects missing/invalid credentials (%s)', async (a) => {
    const r = await call(createHandler(makeDeps().deps), 'POST', '/backup', backupBody(), a);
    expect(r.status).toBe(401);
  });
  it('treats an auth backend failure as unauthenticated, not a 500', async () => {
    const { deps } = makeDeps();
    deps.authenticate = async () => { throw new Error('boom'); };
    expect((await call(createHandler(deps), 'POST', '/backup', backupBody())).status).toBe(401);
  });
  it('404s unknown routes and wrong methods', async () => {
    const h = createHandler(makeDeps().deps);
    expect((await call(h, 'GET', '/backup')).status).toBe(404);
    expect((await call(h, 'POST', '/nope')).status).toBe(404);
    expect((await call(h, 'DELETE', '/photos')).status).toBe(404);
  });
});

describe('POST /cloud/backup', () => {
  it('registers an uploaded photo using size and type read from the stored object', async () => {
    const { deps, rows } = makeDeps({ objects: { [`${U}/${P}.jpg`]: { size: 54321, mime: 'image/jpeg' } } });
    const r = await call(createHandler(deps), 'POST', '/backup', backupBody({ sceneId: 'cafe', poseId: 'sit-cup-both', taskKey: 'cafe-01' }));
    expect(r.status).toBe(201);
    expect(await r.json()).toMatchObject({ status: 'created', byteSize: 54321 });
    expect(rows.get(P)).toMatchObject({ user_id: U, storage_path: `${U}/${P}.jpg`, byte_size: 54321, metadata: { sceneId: 'cafe', poseId: 'sit-cup-both', taskKey: 'cafe-01' } });
  });

  it('ignores any size the client claims (extra fields are rejected outright)', async () => {
    const { deps } = makeDeps({ objects: { [`${U}/${P}.jpg`]: { size: 10, mime: 'image/jpeg' } } });
    const r = await call(createHandler(deps), 'POST', '/backup', backupBody({ byteSize: 1, userId: OTHER, storagePath: `${OTHER}/x.jpg` }));
    expect(r.status).toBe(400);
  });

  it('is idempotent: registering twice returns 200 and does not duplicate', async () => {
    const { deps, rows } = makeDeps({ objects: { [`${U}/${P}.jpg`]: { size: 10, mime: 'image/jpeg' } } });
    const h = createHandler(deps);
    expect((await call(h, 'POST', '/backup', backupBody())).status).toBe(201);
    expect((await call(h, 'POST', '/backup', backupBody())).status).toBe(200);
    expect(rows.size).toBe(1);
  });

  it('refuses when the file was never uploaded', async () => {
    const r = await call(createHandler(makeDeps().deps), 'POST', '/backup', backupBody());
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe('object_missing');
  });

  it("only looks for objects in the caller's own folder (cannot register someone else's upload)", async () => {
    const { deps, rows } = makeDeps({ objects: { [`${OTHER}/${P}.jpg`]: { size: 10, mime: 'image/jpeg' } } });
    expect((await call(createHandler(deps), 'POST', '/backup', backupBody())).status).toBe(409);
    expect(rows.size).toBe(0);
  });

  it('rejects a stored type that differs from the declared one', async () => {
    const { deps } = makeDeps({ objects: { [`${U}/${P}.jpg`]: { size: 10, mime: 'text/html' } } });
    expect((await call(createHandler(deps), 'POST', '/backup', backupBody())).status).toBe(422);
  });

  it('rejects an oversized stored file', async () => {
    const { deps } = makeDeps({ objects: { [`${U}/${P}.jpg`]: { size: 11 * 1024 * 1024, mime: 'image/jpeg' } } });
    expect((await call(createHandler(deps), 'POST', '/backup', backupBody())).status).toBe(422);
  });

  it.each([
    ['not a uuid', { photoId: '../../etc/passwd' }],
    ['bad mime', { mime: 'application/pdf' }],
    ['zero width', { width: 0 }],
    ['float height', { height: 10.5 }],
    ['bad slug', { sceneId: '../x' }],
    ['bad date', { takenAt: 'yesterday' }],
  ])('validates input: %s', async (_n, over) => {
    expect((await call(createHandler(makeDeps().deps), 'POST', '/backup', backupBody(over))).status).toBe(400);
  });

  it('rejects non-JSON and oversized bodies', async () => {
    const h = createHandler(makeDeps().deps);
    expect((await call(h, 'POST', '/backup', 'not json')).status).toBe(400);
    expect((await call(h, 'POST', '/backup', JSON.stringify({ photoId: P, pad: 'x'.repeat(20000) }))).status).toBe(413);
  });

  it('reports the per-user photo cap distinctly (not as a generic error)', async () => {
    const { deps } = makeDeps({ objects: { [`${U}/${P}.jpg`]: { size: 10, mime: 'image/jpeg' } } });
    deps.user.insertPhoto = async () => 'quota';
    const r = await call(createHandler(deps), 'POST', '/backup', backupBody());
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe('quota_exceeded');
  });

  it('hides internal errors behind a generic 500', async () => {
    const { deps } = makeDeps({ objects: { [`${U}/${P}.jpg`]: { size: 10, mime: 'image/jpeg' } } });
    deps.user.insertPhoto = async () => { throw new Error('relation "photos" violates secret_internal_detail'); };
    const r = await call(createHandler(deps), 'POST', '/backup', backupBody());
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain('secret_internal_detail');
  });
});

describe('DELETE /cloud/photos/:id', () => {
  const seeded = () => {
    const path = `${U}/${P}.jpg`;
    const rows = new Map<string, PhotoRow>([[P, { id: P, user_id: U, storage_path: path, mime: 'image/jpeg', width: 1, height: 1, byte_size: 1, taken_at: null, metadata: {} }]]);
    return makeDeps({ objects: { [path]: { size: 1, mime: 'image/jpeg' } }, rows });
  };

  it('removes the file first, then the row', async () => {
    const { deps, calls, objects, rows } = seeded();
    const r = await call(createHandler(deps), 'DELETE', `/photos/${P}`);
    expect(r.status).toBe(200);
    expect(calls).toEqual([`user.remove:${U}/${P}.jpg`, `row.delete:${P}`]);
    expect(Object.keys(objects)).toHaveLength(0);
    expect(rows.size).toBe(0);
  });

  it('keeps the row when file removal fails, so a retry can finish the job', async () => {
    const { deps, rows } = seeded();
    deps.user.removeObjects = async () => { throw new Error('storage down'); };
    const r = await call(createHandler(deps), 'DELETE', `/photos/${P}`);
    expect(r.status).toBe(500);
    expect(rows.has(P)).toBe(true);
  });

  it("404s for another user's photo (invisible under RLS) without touching anything", async () => {
    const { deps, calls } = seeded();
    deps.user.findPhotoPath = async () => null;
    const r = await call(createHandler(deps), 'DELETE', `/photos/${P}`);
    expect(r.status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('refuses a row whose path is outside the caller’s folder even if it was somehow returned', async () => {
    const { deps, calls } = seeded();
    deps.user.findPhotoPath = async () => `${OTHER}/${P}.jpg`;
    expect((await call(createHandler(deps), 'DELETE', `/photos/${P}`)).status).toBe(404);
    expect(calls).toEqual([]);
  });

  it('rejects malformed ids', async () => {
    expect((await call(createHandler(makeDeps().deps), 'DELETE', '/photos/not-a-uuid')).status).toBe(400);
  });
});

describe('DELETE /cloud/me', () => {
  it('removes every file in the caller’s folder, then the identity (which cascades the rows)', async () => {
    const { deps, calls, objects } = makeDeps({ objects: { [`${U}/a.jpg`]: { size: 1, mime: 'image/jpeg' }, [`${U}/b.jpg`]: { size: 1, mime: 'image/jpeg' }, [`${OTHER}/c.jpg`]: { size: 1, mime: 'image/jpeg' } } });
    const r = await call(createHandler(deps), 'DELETE', '/me');
    expect(r.status).toBe(200);
    expect(calls).toEqual(['admin.remove:2', `admin.deleteUser:${U}`]);
    expect(Object.keys(objects)).toEqual([`${OTHER}/c.jpg`]); // other users untouched
  });

  it('does NOT delete the identity if file removal failed (so the user can retry)', async () => {
    const { deps, calls } = makeDeps({ objects: { [`${U}/a.jpg`]: { size: 1, mime: 'image/jpeg' } } });
    deps.admin.removeObjects = async () => { throw new Error('nope'); };
    const r = await call(createHandler(deps), 'DELETE', '/me');
    expect(r.status).toBe(500);
    expect(calls.some((c) => c.startsWith('admin.deleteUser'))).toBe(false);
  });

  it('aborts if the listing ever returns a path outside the caller’s folder', async () => {
    const { deps, calls } = makeDeps();
    deps.admin.listObjectPaths = async () => [`${U}/a.jpg`, `${OTHER}/b.jpg`];
    const r = await call(createHandler(deps), 'DELETE', '/me');
    expect(r.status).toBe(500);
    expect(calls).toEqual([]);
  });

  it('works for an account with no files', async () => {
    const { deps, calls } = makeDeps();
    expect((await call(createHandler(deps), 'DELETE', '/me')).status).toBe(200);
    expect(calls).toEqual([`admin.deleteUser:${U}`]);
  });
});

describe('rate limiting', () => {
  it('limits per user within a window and recovers after it', () => {
    const rl = createRateLimiter(3, 1000);
    expect([1, 2, 3].map(() => rl('u', 0).ok)).toEqual([true, true, true]);
    const blocked = rl('u', 100);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfterSec).toBe(1);
    expect(rl('other', 100).ok).toBe(true);
    expect(rl('u', 1000).ok).toBe(true);
  });

  it('returns 429 with Retry-After through the handler', async () => {
    const h = createHandler(makeDeps().deps, createRateLimiter(1, 60_000));
    await call(h, 'POST', '/backup', backupBody());
    const r = await call(h, 'POST', '/backup', backupBody());
    expect(r.status).toBe(429);
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});


