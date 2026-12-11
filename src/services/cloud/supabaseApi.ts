import type { SupabaseClient } from '@supabase/supabase-js';
import { CloudError, FunctionHttpError, type BackupInput, type CloudApi, type InvokeOptions, type ProfileBackup } from '@/types/cloud';
import { AUTH_STORAGE_KEY, hasStoredSession, readCloudConfig } from './config';

const BUCKET = 'photos';
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Maps whatever supabase-js (or fetch) throws into a CloudError. Uses error names, not classes, because the library is lazy-loaded. */
export async function toCloudError(e: unknown): Promise<CloudError> {
  if (e instanceof CloudError) return e;
  const err = e as { name?: string; message?: string; status?: number; statusCode?: string | number; context?: Response };
  const name = err?.name ?? '';
  if (name === 'FunctionsHttpError' && err.context) {
    const status = err.context.status;
    let code = '';
    try {
      code = ((await err.context.clone().json()) as { error?: { code?: string } })?.error?.code ?? '';
    } catch {
      /* body was not JSON */
    }
    if (code === 'quota_exceeded') return new CloudError('quota');
    if (code === 'rate_limited' || status === 429) return new CloudError('rate');
    if (status === 401 || status === 403) return new CloudError('auth');
    return new CloudError('server');
  }
  if (name === 'FunctionsFetchError' || name === 'AuthRetryableFetchError' || err?.message === 'Failed to fetch' || name === 'TypeError') return new CloudError('network');
  if (name === 'AuthApiError' || name === 'AuthSessionMissingError' || name === 'AuthInvalidJwtError') return new CloudError('auth');
  const status = Number(err?.status ?? err?.statusCode);
  if (status === 401 || status === 403) return new CloudError('auth');
  if (status === 429) return new CloudError('rate');
  if (name.startsWith('Storage') && /fetch/i.test(err?.message ?? '')) return new CloudError('network');
  return new CloudError('server');
}

const isDuplicate = (e: { statusCode?: string | number; message?: string }) =>
  String(e.statusCode) === '409' || /already exists|duplicate/i.test(e.message ?? '');

export function createSupabaseApi(config = readCloudConfig()): CloudApi {
  let clientP: Promise<SupabaseClient> | null = null;

  // The Supabase library is only downloaded and initialised when a cloud feature is actually used.
  const client = (): Promise<SupabaseClient> => {
    if (!config) throw new CloudError('not-configured');
    return (clientP ??= import('@supabase/supabase-js').then((m) =>
      m.createClient(config.url, config.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_STORAGE_KEY, detectSessionInUrl: false },
      }),
    ));
  };

  const api: CloudApi = {
    configured: !!config,

    async getIdentity() {
      if (!config || !hasStoredSession()) return null;
      try {
        const { data } = await (await client()).auth.getSession();
        return data.session ? { userId: data.session.user.id } : null;
      } catch (e) {
        throw await toCloudError(e);
      }
    },

    async ensureIdentity() {
      try {
        const sb = await client();
        const existing = await sb.auth.getSession();
        if (existing.data.session) return { userId: existing.data.session.user.id };
        const { data, error } = await sb.auth.signInAnonymously();
        if (error || !data.user) throw error ?? new Error('no user');
        return { userId: data.user.id };
      } catch (e) {
        throw await toCloudError(e);
      }
    },

    async uploadAndRegister(input: BackupInput) {
      try {
        const sb = await client();
        const { userId } = await api.ensureIdentity();
        const ext = EXT[input.mime];
        if (!ext) throw new CloudError('server', 'unsupported mime');
        const path = `${userId}/${input.photoId}.${ext}`;

        const up = await sb.storage.from(BUCKET).upload(path, new Blob([input.data], { type: input.mime }), { contentType: input.mime, upsert: false });
        if (up.error && !isDuplicate(up.error as { statusCode?: string; message?: string })) throw up.error;

        const res = await sb.functions.invoke('cloud/backup', {
          method: 'POST',
          body: {
            photoId: input.photoId,
            mime: input.mime,
            width: input.width,
            height: input.height,
            ...(input.takenAt ? { takenAt: new Date(input.takenAt).toISOString() } : {}),
            ...(input.sceneId ? { sceneId: input.sceneId } : {}),
            ...(input.styleId ? { styleId: input.styleId } : {}),
            ...(input.poseId ? { poseId: input.poseId } : {}),
            ...(input.taskKey ? { taskKey: input.taskKey } : {}),
          },
        });
        if (res.error) throw res.error;
      } catch (e) {
        throw await toCloudError(e);
      }
    },

    async deletePhoto(photoId) {
      try {
        const sb = await client();
        const res = await sb.functions.invoke(`cloud/photos/${photoId}`, { method: 'DELETE' });
        if (res.error) {
          const mapped = await toCloudError(res.error);
          // 404 means it is already gone, which is the outcome the user wanted.
          const status = (res.error as { context?: Response }).context?.status;
          if (status === 404) return;
          throw mapped;
        }
      } catch (e) {
        throw await toCloudError(e);
      }
    },

    async deleteAllData() {
      try {
        const sb = await client();
        const res = await sb.functions.invoke('cloud/me', { method: 'DELETE' });
        if (res.error) throw res.error;
        // The identity no longer exists server-side; drop the local session without calling the server.
        await sb.auth.signOut({ scope: 'local' });
      } catch (e) {
        throw await toCloudError(e);
      }
    },

    async backupProfile(profile: ProfileBackup) {
      try {
        const sb = await client();
        const { userId } = await api.ensureIdentity();
        const { error } = await sb
          .from('wife_profiles')
          .upsert({ user_id: userId, nickname: profile.nickname.slice(0, 40) || null, preferences: profile.preferences }, { onConflict: 'user_id' });
        if (error) throw error;
      } catch (e) {
        throw await toCloudError(e);
      }
    },

    async invoke(path: string, opts: InvokeOptions = {}) {
      try {
        const sb = await client();
        if (!opts.anonymous) await api.ensureIdentity();
        const res = await sb.functions.invoke(path, {
          method: opts.method ?? 'POST',
          ...(opts.body !== undefined ? { body: opts.body as Record<string, unknown> } : {}),
          ...(opts.timeoutMs ? { timeout: opts.timeoutMs } : {}),
          ...(opts.signal ? { signal: opts.signal } : {}),
        });
        if (res.error) {
          const err = res.error as { name?: string; context?: Response };
          if (err.name === 'FunctionsHttpError' && err.context) {
            let code = '';
            try {
              code = ((await err.context.clone().json()) as { error?: { code?: string } })?.error?.code ?? '';
            } catch {
              /* not JSON */
            }
            throw new FunctionHttpError(err.context.status, code);
          }
          throw res.error;
        }
        return { status: res.response?.status ?? 200, data: res.data as unknown };
      } catch (e) {
        if (e instanceof FunctionHttpError) throw e;
        const name = (e as { name?: string })?.name;
        if (name === 'AbortError' || name === 'TimeoutError') throw new CloudError('network', 'timeout');
        throw await toCloudError(e);
      }
    },

    async usage() {
      try {
        const sb = await client();
        const { data, error } = await sb.rpc('my_cloud_usage');
        if (error) throw error;
        const row = (Array.isArray(data) ? data[0] : data) as { photo_count?: number | string; total_bytes?: number | string } | undefined;
        return { photoCount: Number(row?.photo_count ?? 0), totalBytes: Number(row?.total_bytes ?? 0) };
      } catch (e) {
        throw await toCloudError(e);
      }
    },
  };
  return api;
}
