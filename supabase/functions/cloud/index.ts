// Supabase Edge Function entry (Deno). All decisions live in handler.ts (unit-tested in Node);
// this file only connects it to real Supabase clients.
//
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected by the platform.
// The service-role key is used ONLY by the `admin` group (whole-account deletion) and never leaves the server.
import { createClient } from '@supabase/supabase-js';
import { createHandler, type Deps, type PhotoRow } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const BUCKET = 'photos';

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

function splitPath(path: string): { dir: string; name: string } {
  const i = path.lastIndexOf('/');
  return { dir: path.slice(0, i), name: path.slice(i + 1) };
}

function depsFor(authorization: string | null): Deps {
  // Client acting AS THE CALLER: RLS and Storage policies apply to everything it does.
  const asUser = createClient(url, anonKey, {
    global: { headers: authorization ? { Authorization: authorization } : {} },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return {
    now: () => Date.now(),
    authenticate: async (header) => {
      const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) return null;
      const { data, error } = await admin.auth.getUser(token);
      return error || !data.user ? null : { userId: data.user.id };
    },
    user: {
      statObject: async (path) => {
        const { dir, name } = splitPath(path);
        const { data, error } = await asUser.storage.from(BUCKET).list(dir, { search: name, limit: 5 });
        if (error) throw error;
        const hit = data?.find((o) => o.name === name);
        if (!hit) return null;
        const meta = (hit.metadata ?? {}) as { size?: number; mimetype?: string };
        return { size: Number(meta.size ?? 0), mime: String(meta.mimetype ?? '') };
      },
      removeObjects: async (paths) => {
        const { error } = await asUser.storage.from(BUCKET).remove(paths);
        if (error) throw error;
      },
      insertPhoto: async (row: PhotoRow) => {
        const { error } = await asUser.from('photos').insert(row);
        if (!error) return 'created';
        if (error.code === '23505') return 'exists'; // unique_violation: already registered
        if (error.code === '23514' && /quota/i.test(error.message)) return 'quota'; // per-user photo cap trigger
        throw error;
      },
      findPhotoPath: async (photoId) => {
        const { data, error } = await asUser.from('photos').select('storage_path').eq('id', photoId).maybeSingle();
        if (error) throw error;
        return data?.storage_path ?? null;
      },
      deletePhotoRow: async (photoId) => {
        const { error } = await asUser.from('photos').delete().eq('id', photoId);
        if (error) throw error;
      },
    },
    admin: {
      listObjectPaths: async (userId) => {
        const out: string[] = [];
        for (let offset = 0; ; offset += 100) {
          const { data, error } = await admin.storage.from(BUCKET).list(userId, { limit: 100, offset });
          if (error) throw error;
          if (!data?.length) break;
          out.push(...data.filter((o) => o.id).map((o) => `${userId}/${o.name}`));
          if (data.length < 100) break;
        }
        return out;
      },
      removeObjects: async (paths) => {
        const { error } = await admin.storage.from(BUCKET).remove(paths);
        if (error) throw error;
      },
      deleteUser: async (userId) => {
        const { error } = await admin.auth.admin.deleteUser(userId);
        if (error) throw error;
      },
    },
  };
}

Deno.serve((req) => createHandler(depsFor(req.headers.get('authorization')))(req));
