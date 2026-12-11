import { z } from 'zod';
import { CORS, fail, json, createRateLimiter } from '../_shared/http.ts';

export { createRateLimiter };

/**
 * Pure request handler for the "cloud" Edge Function (no Deno or Supabase imports),
 * so it can be unit-tested in Node. All I/O goes through `Deps`.
 *
 * Routes (the platform prefixes the function name):
 *   POST   /cloud/backup           register an already-uploaded photo (verifies the object really exists)
 *   DELETE /cloud/photos/:id       delete one photo's file and row
 *   DELETE /cloud/me               delete ALL of the caller's cloud data and the anonymous identity
 */

export const MAX_BODY_BYTES = 16 * 1024;
export const MIME_TO_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
export type Mime = keyof typeof MIME_TO_EXT;

export interface StoredObject {
  size: number;
  mime: string;
}

export interface Deps {
  now(): number;
  /** Validates the bearer token and returns the user id, or null. */
  authenticate(authorizationHeader: string | null): Promise<{ userId: string } | null>;
  /** Everything below the "user" group runs with the caller's own permissions (RLS and Storage policies apply). */
  user: {
    statObject(path: string): Promise<StoredObject | null>;
    removeObjects(paths: string[]): Promise<void>;
    insertPhoto(row: PhotoRow): Promise<'created' | 'exists' | 'quota'>;
    findPhotoPath(photoId: string): Promise<string | null>;
    deletePhotoRow(photoId: string): Promise<void>;
  };
  /** Service-role operations, used only for whole-account deletion. */
  admin: {
    listObjectPaths(userId: string): Promise<string[]>;
    removeObjects(paths: string[]): Promise<void>;
    deleteUser(userId: string): Promise<void>;
  };
}

export interface PhotoRow {
  id: string;
  user_id: string;
  storage_path: string;
  mime: Mime;
  width: number;
  height: number;
  byte_size: number;
  taken_at: string | null;
  metadata: Record<string, string>;
}

const id = z.string().uuid();
const slug = z.string().regex(/^[A-Za-z0-9_-]{1,60}$/);

export const backupBody = z
  .object({
    photoId: id,
    mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    width: z.number().int().min(1).max(20000),
    height: z.number().int().min(1).max(20000),
    takenAt: z.string().datetime().optional(),
    sceneId: slug.optional(),
    styleId: slug.optional(),
    poseId: slug.optional(),
    taskKey: slug.optional(),
  })
  .strict();

export function createHandler(deps: Deps, limiter = createRateLimiter(60, 60_000)) {
  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    const auth = await deps.authenticate(req.headers.get('authorization')).catch(() => null);
    if (!auth) return fail(401, 'unauthenticated', 'Sign-in required.');
    const { userId } = auth;

    const rl = limiter(userId, deps.now());
    if (!rl.ok) return fail(429, 'rate_limited', 'Too many requests.', { 'retry-after': String(rl.retryAfterSec) });

    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    const route = path.replace(/^.*?\/cloud(?=\/|$)/, '') || '/';

    try {
      if (req.method === 'POST' && route === '/backup') return await backup(req, userId);
      const del = req.method === 'DELETE' && /^\/photos\/([^/]+)$/.exec(route);
      if (del) return await deletePhoto(userId, del[1]);
      if (req.method === 'DELETE' && route === '/me') return await deleteMe(userId);
      return fail(404, 'not_found', 'Unknown route.');
    } catch {
      // Never leak internals (stack traces, SQL, bucket details).
      return fail(500, 'internal', 'Something went wrong. Please try again.');
    }
  };

  async function backup(req: Request, userId: string): Promise<Response> {
    const len = Number(req.headers.get('content-length') ?? 0);
    if (len > MAX_BODY_BYTES) return fail(413, 'too_large', 'Request body too large.');
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return fail(413, 'too_large', 'Request body too large.');
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return fail(400, 'bad_json', 'Body must be JSON.');
    }
    const parsed = backupBody.safeParse(raw);
    if (!parsed.success) return fail(400, 'invalid_body', 'Invalid request.');
    const b = parsed.data;

    // The path is derived here from the authenticated user: the client cannot choose it.
    const storagePath = `${userId}/${b.photoId}.${MIME_TO_EXT[b.mime]}`;
    const obj = await deps.user.statObject(storagePath);
    if (!obj) return fail(409, 'object_missing', 'Upload the file first.');
    if (obj.mime !== b.mime) return fail(422, 'mime_mismatch', 'Stored file type does not match.');
    if (obj.size < 1 || obj.size > 10 * 1024 * 1024) return fail(422, 'bad_size', 'Stored file size is not allowed.');

    const metadata: Record<string, string> = {};
    for (const k of ['sceneId', 'styleId', 'poseId', 'taskKey'] as const) if (b[k]) metadata[k] = b[k]!;

    const result = await deps.user.insertPhoto({
      id: b.photoId,
      user_id: userId,
      storage_path: storagePath,
      mime: b.mime,
      width: b.width,
      height: b.height,
      byte_size: obj.size, // taken from the stored object, not from the client
      taken_at: b.takenAt ?? null,
      metadata,
    });
    if (result === 'quota') return fail(403, 'quota_exceeded', 'Cloud photo limit reached.');
    return json(result === 'created' ? 201 : 200, { status: result, photoId: b.photoId, byteSize: obj.size });
  }

  async function deletePhoto(userId: string, photoId: string): Promise<Response> {
    if (!id.safeParse(photoId).success) return fail(400, 'invalid_id', 'Invalid photo id.');
    const path = await deps.user.findPhotoPath(photoId); // RLS: only the caller's own photo is visible
    if (!path) return fail(404, 'not_found', 'Photo not found.');
    if (!path.startsWith(`${userId}/`)) return fail(404, 'not_found', 'Photo not found.'); // defence in depth
    // File first: if this fails the row stays, so a retry still knows what to delete.
    await deps.user.removeObjects([path]);
    await deps.user.deletePhotoRow(photoId);
    return json(200, { status: 'deleted', photoId });
  }

  async function deleteMe(userId: string): Promise<Response> {
    const paths = await deps.admin.listObjectPaths(userId);
    // Only ever remove objects inside the caller's own folder.
    const own = paths.filter((p) => p.startsWith(`${userId}/`));
    if (own.length !== paths.length) return fail(500, 'internal', 'Something went wrong. Please try again.');
    if (own.length) await deps.admin.removeObjects(own);
    await deps.admin.deleteUser(userId); // cascades every cloud row
    return json(200, { status: 'deleted' });
  }
}
