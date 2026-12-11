import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN_URL, TestDb, insertPhoto, photoRow } from './db-helpers';

const db = new TestDb();
describe.skipIf(!ADMIN_URL)('Supabase schema, RLS and Storage policies (real Postgres, stubbed auth/storage)', () => {
  beforeAll(() => db.setup());
  afterAll(() => db.teardown());

  describe('structure', () => {
    it('every public table has RLS enabled', async () => {
      const r = await db.admin.query(`select tablename from pg_tables where schemaname='public' and not rowsecurity`);
      expect(r.rows).toEqual([]);
    });

    it('all six required tables exist with uuid primary keys', async () => {
      const r = await db.admin.query(`
        select c.table_name, c.data_type from information_schema.columns c
        where c.table_schema='public' and c.column_name='id' order by 1`);
      expect(r.rows.map((x) => x.table_name)).toEqual(['environment_analyses', 'photo_analyses', 'photos', 'shooting_sessions', 'shooting_tasks', 'wife_profiles']);
      expect(r.rows.every((x) => x.data_type === 'uuid')).toBe(true);
    });

    it('no policy applies to the unauthenticated "anon" role or to PUBLIC', async () => {
      const r = await db.admin.query(`select tablename, policyname, roles from pg_policies where 'anon' = any(roles) or 'public' = any(roles)`);
      expect(r.rows).toEqual([]);
    });

    it('the photos bucket is private, size-limited, and image-only', async () => {
      const r = await db.admin.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='photos'`);
      expect(r.rows[0]).toMatchObject({ public: false, file_size_limit: '10485760', allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] });
    });
  });

  describe('unauthenticated (anon role)', () => {
    it.each(['wife_profiles', 'shooting_sessions', 'shooting_tasks', 'photos', 'photo_analyses', 'environment_analyses'])('cannot read %s', async (t) => {
      await expect(db.as(null, (q) => q(`select * from public.${t}`), 'anon')).rejects.toThrow(/permission denied/);
    });
    it('cannot read storage objects', async () => {
      const u = await db.mkUser();
      await db.admin.query(`insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)`, [`${u}/x.jpg`, u]);
      const r = await db.as(null, (q) => q(`select * from storage.objects`), 'anon');
      expect(r.rowCount).toBe(0);
    });
    it('cannot call the usage function', async () => {
      await expect(db.as(null, (q) => q(`select * from public.my_cloud_usage()`), 'anon')).rejects.toThrow(/permission denied/);
    });
  });

  describe('row isolation between users', () => {
    it('a user can create and read their own session, and user_id defaults to auth.uid()', async () => {
      const a = await db.mkUser();
      const r = await db.as(a, (q) => q(`insert into public.shooting_sessions (scene_id, style_id) values ('cafe','korean') returning user_id`));
      expect(r.rows[0].user_id).toBe(a);
    });

    it('cannot insert a row owned by someone else', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      await expect(db.as(a, (q) => q(`insert into public.shooting_sessions (user_id, scene_id, style_id) values ($1,'cafe','korean')`, [b]))).rejects.toThrow(/row-level security/);
    });

    it("cannot see, update or delete another user's session (0 rows affected, no error)", async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const sid = randomUUID();
      await db.as(b, (q) => q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'beach','natural')`, [sid]));
      await db.as(a, async (q) => {
        expect((await q(`select * from public.shooting_sessions where id=$1`, [sid])).rowCount).toBe(0);
        expect((await q(`update public.shooting_sessions set scene_id='hacked' where id=$1`, [sid])).rowCount).toBe(0);
        expect((await q(`delete from public.shooting_sessions where id=$1`, [sid])).rowCount).toBe(0);
      });
      const still = await db.admin.query(`select scene_id from public.shooting_sessions where id=$1`, [sid]);
      expect(still.rows[0].scene_id).toBe('beach');
    });

    describe.each([
      ['wife_profiles', `update public.wife_profiles set nickname='hacked'`],
      ['shooting_sessions', `update public.shooting_sessions set goal='hacked'`],
      ['shooting_tasks', `update public.shooting_tasks set status='skipped'`],
      ['photos', `update public.photos set metadata='{"hacked":true}'`],
      ['photo_analyses', null],
      ['environment_analyses', null],
    ] as const)('table %s', (table, updateSql) => {
      it("another user's rows are invisible, and cannot be updated or deleted", async () => {
        const [a, b] = [await db.mkUser(), await db.mkUser()];
        const sid = randomUUID();
        const photoId = randomUUID();
        // Victim B owns one row in every table.
        await db.as(b, async (q) => {
          await q(`insert into public.wife_profiles (nickname) values ('B')`);
          await q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [sid]);
          await q(`insert into public.shooting_tasks (session_id, task_key, position) values ($1,'cafe-01',0)`, [sid]);
          await insertPhoto(q, b, { id: photoId });
        });
        await db.as(null, async (q) => {
          await q(`insert into public.photo_analyses (user_id, photo_id, result) values ($1,$2,'{}')`, [b, photoId]);
          await q(`insert into public.environment_analyses (user_id, session_id, result) values ($1,$2,'{}')`, [b, sid]);
        }, 'service_role');
        const before = (await db.admin.query(`select count(*)::int as n from public.${table} where user_id=$1`, [b])).rows[0].n;
        expect(before).toBeGreaterThanOrEqual(1);

        await db.as(a, async (q) => {
          expect((await q(`select * from public.${table}`)).rowCount, 'select').toBe(0);
          if (updateSql) expect((await q(updateSql)).rowCount, 'update').toBe(0);
          expect((await q(`delete from public.${table}`)).rowCount, 'delete').toBe(0);
        });
        const after = (await db.admin.query(`select count(*)::int as n from public.${table} where user_id=$1`, [b])).rows[0].n;
        expect(after).toBe(before);
      });

      it('the owner does see their own rows', async () => {
        const b = await db.mkUser();
        const sid = randomUUID();
        const photoId = randomUUID();
        await db.as(b, async (q) => {
          await q(`insert into public.wife_profiles (nickname) values ('B')`);
          await q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [sid]);
          await q(`insert into public.shooting_tasks (session_id, task_key, position) values ($1,'cafe-01',0)`, [sid]);
          await insertPhoto(q, b, { id: photoId });
        });
        await db.as(null, async (q) => {
          await q(`insert into public.photo_analyses (user_id, photo_id, result) values ($1,$2,'{}')`, [b, photoId]);
          await q(`insert into public.environment_analyses (user_id, session_id, result) values ($1,$2,'{}')`, [b, sid]);
        }, 'service_role');
        const r = await db.as(b, (q) => q(`select * from public.${table}`));
        expect(r.rowCount).toBe(1);
      });
    });

    it('cannot reassign a row to another user (user_id is effectively immutable)', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const sid = randomUUID();
      await db.as(a, (q) => q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [sid]));
      await expect(db.as(a, (q) => q(`update public.shooting_sessions set user_id=$2 where id=$1`, [sid, b]))).rejects.toThrow(/row-level security/);
    });

    it('wife_profiles allows only one profile per user, and isolates them', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      await db.as(a, (q) => q(`insert into public.wife_profiles (nickname, preferences) values ('A', '{"x":1}')`));
      await expect(db.as(a, (q) => q(`insert into public.wife_profiles (nickname) values ('A2')`))).rejects.toThrow(/unique/);
      const seenByB = await db.as(b, (q) => q(`select * from public.wife_profiles`));
      expect(seenByB.rowCount).toBe(0);
    });

    it('rejects non-object or oversized JSONB', async () => {
      const a = await db.mkUser();
      await expect(db.as(a, (q) => q(`insert into public.wife_profiles (preferences) values ('[1,2]')`))).rejects.toThrow(/check/);
      const big = JSON.stringify({ s: 'x'.repeat(20000) });
      await expect(db.as(a, (q) => q(`insert into public.shooting_sessions (scene_id, style_id, metadata) values ('cafe','korean',$1)`, [big]))).rejects.toThrow(/check/);
    });
  });

  describe('foreign keys cannot cross users', () => {
    it("a photo cannot reference another user's session", async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const bSession = randomUUID();
      await db.as(b, (q) => q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [bSession]));
      const p = photoRow(a);
      await expect(
        db.as(a, (q) => q(`insert into public.photos (id, session_id, storage_path, mime, width, height, byte_size) values ($1,$2,$3,'image/jpeg',10,10,10)`, [p.id, bSession, p.path])),
      ).rejects.toThrow(/foreign key/);
    });

    it("a task cannot attach to another user's session", async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const bSession = randomUUID();
      await db.as(b, (q) => q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [bSession]));
      await expect(db.as(a, (q) => q(`insert into public.shooting_tasks (session_id, task_key, position) values ($1,'cafe-01',0)`, [bSession]))).rejects.toThrow(/foreign key/);
    });

    it('deleting a session cascades to its tasks but only detaches its photos', async () => {
      const a = await db.mkUser();
      const sid = randomUUID();
      const p = photoRow(a);
      await db.as(a, async (q) => {
        await q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [sid]);
        await q(`insert into public.shooting_tasks (session_id, task_key, position) values ($1,'cafe-01',0)`, [sid]);
        await q(`insert into public.photos (id, session_id, storage_path, mime, width, height, byte_size) values ($1,$2,$3,'image/jpeg',10,10,10)`, [p.id, sid, p.path]);
        await q(`delete from public.shooting_sessions where id=$1`, [sid]);
      });
      expect((await db.admin.query(`select 1 from public.shooting_tasks where session_id=$1`, [sid])).rowCount).toBe(0);
      const photo = await db.admin.query(`select session_id, user_id from public.photos where id=$1`, [p.id]);
      expect(photo.rows[0].session_id).toBeNull();
      expect(photo.rows[0].user_id).toBe(a); // owner is kept when the session is detached
    });
  });

  describe('photos table', () => {
    it('accepts a valid row', async () => {
      const a = await db.mkUser();
      const r = await db.as(a, (q) => insertPhoto(q, a));
      expect(r.rows[0].user_id).toBe(a);
    });

    it("rejects a storage_path that points into another user's folder", async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const id = randomUUID();
      await expect(db.as(a, (q) => insertPhoto(q, a, { id, path: `${b}/${id}.jpg` }))).rejects.toThrow(/photos_storage_path_owner/);
    });

    it("rejects a storage_path whose file name is not the row's own id", async () => {
      const a = await db.mkUser();
      await expect(db.as(a, (q) => insertPhoto(q, a, { path: `${a}/${randomUUID()}.jpg` }))).rejects.toThrow(/photos_storage_path_owner/);
    });

    it('rejects path traversal and unexpected extensions', async () => {
      const a = await db.mkUser();
      const id = randomUUID();
      await expect(db.as(a, (q) => insertPhoto(q, a, { id, path: `${a}/../${id}.jpg` }))).rejects.toThrow(/photos_storage_path_owner/);
      await expect(db.as(a, (q) => insertPhoto(q, a, { id, path: `${a}/${id}.exe` }))).rejects.toThrow(/photos_storage_path_owner/);
    });

    it('rejects non-image types, zero and oversized files, absurd dimensions', async () => {
      const a = await db.mkUser();
      await expect(db.as(a, (q) => insertPhoto(q, a, { mime: 'application/pdf' }))).rejects.toThrow(/check/);
      await expect(db.as(a, (q) => insertPhoto(q, a, { bytes: 0 }))).rejects.toThrow(/check/);
      await expect(db.as(a, (q) => insertPhoto(q, a, { bytes: 10485761 }))).rejects.toThrow(/check/);
      await expect(db.as(a, (q) => insertPhoto(q, a, { w: 0 }))).rejects.toThrow(/check/);
    });

    it('enforces the per-user quota of 500 photos (and other users are unaffected)', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      await db.admin.query(
        `insert into public.photos (id, user_id, storage_path, mime, width, height, byte_size)
         select g.id, $1::uuid, $1::text || '/' || g.id::text || '.jpg', 'image/jpeg', 10, 10, 10
         from (select gen_random_uuid() as id from generate_series(1, 500)) g`,
        [a],
      );
      await expect(db.as(a, (q) => insertPhoto(q, a))).rejects.toThrow(/quota/);
      await expect(db.as(b, (q) => insertPhoto(q, b))).resolves.toBeDefined();
    });

    it('my_cloud_usage counts only the caller’s photos', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      await db.as(a, async (q) => {
        await insertPhoto(q, a, { bytes: 1000 });
        await insertPhoto(q, a, { bytes: 2000 });
      });
      await db.as(b, (q) => insertPhoto(q, b, { bytes: 99999 }));
      const ra = await db.as(a, (q) => q(`select * from public.my_cloud_usage()`));
      expect(ra.rows[0]).toEqual({ photo_count: '2', total_bytes: '3000' });
      const rb = await db.as(b, (q) => q(`select * from public.my_cloud_usage()`));
      expect(rb.rows[0]).toEqual({ photo_count: '1', total_bytes: '99999' });
    });

    it('updated_at moves on update for tables that have it', async () => {
      const a = await db.mkUser();
      const sid = randomUUID();
      await db.as(a, (q) => q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [sid]));
      const before = (await db.admin.query(`select updated_at from public.shooting_sessions where id=$1`, [sid])).rows[0].updated_at as Date;
      await new Promise((r) => setTimeout(r, 15));
      await db.as(a, (q) => q(`update public.shooting_sessions set goal='travel' where id=$1`, [sid]));
      const after = (await db.admin.query(`select updated_at from public.shooting_sessions where id=$1`, [sid])).rows[0].updated_at as Date;
      expect(after.getTime()).toBeGreaterThan(before.getTime());
    });
  });

  describe('AI result tables are server-written', () => {
    it('clients cannot insert analyses (forged AI results)', async () => {
      const a = await db.mkUser();
      const p = (await db.as(a, (q) => insertPhoto(q, a))).rows[0].id;
      await expect(db.as(a, (q) => q(`insert into public.photo_analyses (photo_id, result) values ($1,'{"score":100}')`, [p]))).rejects.toThrow(/permission denied/);
      await expect(db.as(a, (q) => q(`insert into public.environment_analyses (result) values ('{}')`))).rejects.toThrow(/permission denied/);
    });

    it('the service role can write them; the owner can read and delete them; others cannot see them', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const pid = (await db.as(a, (q) => insertPhoto(q, a))).rows[0].id;
      await db.as(null, (q) => q(`insert into public.photo_analyses (user_id, photo_id, result, model) values ($1,$2,'{"overall":null}','m')`, [a, pid]), 'service_role');
      expect((await db.as(a, (q) => q(`select * from public.photo_analyses`))).rowCount).toBe(1);
      expect((await db.as(b, (q) => q(`select * from public.photo_analyses`))).rowCount).toBe(0);
      expect((await db.as(a, (q) => q(`delete from public.photo_analyses`))).rowCount).toBe(1);
    });

    it('an analysis cannot be attached to a photo owned by someone else, even by the service role', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const pid = (await db.as(a, (q) => insertPhoto(q, a))).rows[0].id;
      await expect(
        db.as(null, (q) => q(`insert into public.photo_analyses (user_id, photo_id, result) values ($1,$2,'{}')`, [b, pid]), 'service_role'),
      ).rejects.toThrow(/foreign key/);
    });

    it('deleting a photo deletes its analyses', async () => {
      const a = await db.mkUser();
      const pid = (await db.as(a, (q) => insertPhoto(q, a))).rows[0].id;
      await db.as(null, (q) => q(`insert into public.photo_analyses (user_id, photo_id, result) values ($1,$2,'{}')`, [a, pid]), 'service_role');
      await db.as(a, (q) => q(`delete from public.photos where id=$1`, [pid]));
      expect((await db.admin.query(`select 1 from public.photo_analyses where photo_id=$1`, [pid])).rowCount).toBe(0);
    });
  });

  describe('Storage policies on bucket "photos"', () => {
    it('a user can store and read an object under their own folder', async () => {
      const a = await db.mkUser();
      await db.as(a, (q) => q(`insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)`, [`${a}/one.jpg`, a]));
      const r = await db.as(a, (q) => q(`select name from storage.objects`));
      expect(r.rows.map((x) => x.name)).toEqual([`${a}/one.jpg`]);
    });

    it("cannot write into another user's folder", async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      await expect(db.as(a, (q) => q(`insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)`, [`${b}/evil.jpg`, a]))).rejects.toThrow(/row-level security/);
    });

    it('cannot write at the bucket root or with a lookalike folder', async () => {
      const a = await db.mkUser();
      await expect(db.as(a, (q) => q(`insert into storage.objects (bucket_id, name, owner) values ('photos', 'root.jpg', $1)`, [a]))).rejects.toThrow(/row-level security/);
      await expect(db.as(a, (q) => q(`insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)`, [`${a}x/y.jpg`, a]))).rejects.toThrow(/row-level security/);
    });

    it("cannot read, overwrite, move or delete another user's object", async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      await db.admin.query(`insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)`, [`${b}/secret.jpg`, b]);
      await db.as(a, async (q) => {
        expect((await q(`select * from storage.objects where name=$1`, [`${b}/secret.jpg`])).rowCount).toBe(0);
        expect((await q(`update storage.objects set metadata='{"x":1}' where name=$1`, [`${b}/secret.jpg`])).rowCount).toBe(0);
        expect((await q(`delete from storage.objects where name=$1`, [`${b}/secret.jpg`])).rowCount).toBe(0);
      });
      // Moving someone's object into your own folder is also impossible (the old row is invisible to you).
      await db.as(a, async (q) => {
        expect((await q(`update storage.objects set name=$2 where name=$1`, [`${b}/secret.jpg`, `${a}/stolen.jpg`])).rowCount).toBe(0);
      });
      expect((await db.admin.query(`select 1 from storage.objects where name=$1`, [`${b}/secret.jpg`])).rowCount).toBe(1);
    });

    it('cannot move your own object into another user’s folder', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      await db.admin.query(`insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)`, [`${a}/mine.jpg`, a]);
      await expect(db.as(a, (q) => q(`update storage.objects set name=$2 where name=$1`, [`${a}/mine.jpg`, `${b}/mine.jpg`]))).rejects.toThrow(/row-level security/);
    });

    it('policies do not leak to other buckets', async () => {
      const a = await db.mkUser();
      await db.admin.query(`insert into storage.buckets (id, name) values ('other','other')`);
      await expect(db.as(a, (q) => q(`insert into storage.objects (bucket_id, name, owner) values ('other', $1, $2)`, [`${a}/x.jpg`, a]))).rejects.toThrow(/row-level security/);
    });
  });

  describe('target_images (AI reference-photo cache, server-written only)', () => {
    const claim = (key: string) => db.as(null, (q) => q(`select public.claim_target_image($1,'cafe','korean') as r`, [key]), 'service_role').then((r) => r.rows[0].r as string);

    it('is invisible and immutable for anon and authenticated users', async () => {
      const u = await db.mkUser();
      await db.admin.query(`insert into public.target_images (key, scene_id, style_id, status) values ('v1.seen','cafe','korean','generating')`);
      await expect(db.as(null, (q) => q(`select * from public.target_images`), 'anon')).rejects.toThrow(/permission denied/);
      await expect(db.as(u, (q) => q(`select * from public.target_images`))).rejects.toThrow(/permission denied/);
      await expect(db.as(u, (q) => q(`insert into public.target_images (key, scene_id, style_id, status) values ('v1.x','cafe','korean','ready')`))).rejects.toThrow(/permission denied/);
      await expect(db.as(u, (q) => q(`update public.target_images set status='ready'`))).rejects.toThrow(/permission denied/);
      await expect(db.as(u, (q) => q(`delete from public.target_images`))).rejects.toThrow(/permission denied/);
    });

    it('service_role can read and write it', async () => {
      await db.as(null, (q) => q(`insert into public.target_images (key, scene_id, style_id, status) values ('v1.svc','cafe','korean','generating')`), 'service_role');
      const r = await db.as(null, (q) => q(`select status from public.target_images where key='v1.svc'`), 'service_role');
      expect(r.rows[0].status).toBe('generating');
    });

    it('claim_target_image cannot be executed by users or anon', async () => {
      const u = await db.mkUser();
      await expect(db.as(u, (q) => q(`select public.claim_target_image('v1.k','cafe','korean')`))).rejects.toThrow(/permission denied/);
      await expect(db.as(null, (q) => q(`select public.claim_target_image('v1.k','cafe','korean')`), 'anon')).rejects.toThrow(/permission denied/);
    });

    it('first caller claims, second sees in_progress, a ready image is reported ready', async () => {
      expect(await claim('v1.flow')).toBe('claimed');
      expect(await claim('v1.flow')).toBe('in_progress');
      await db.admin.query(`update public.target_images set status='ready', storage_path='v1.flow.jpg' where key='v1.flow'`);
      expect(await claim('v1.flow')).toBe('ready');
    });

    it('a failed image can be claimed again (retry), and the error is cleared', async () => {
      expect(await claim('v1.retry')).toBe('claimed');
      await db.admin.query(`update public.target_images set status='failed', error_kind='timeout' where key='v1.retry'`);
      expect(await claim('v1.retry')).toBe('claimed');
      expect((await db.admin.query(`select status, error_kind from public.target_images where key='v1.retry'`)).rows[0]).toEqual({ status: 'generating', error_kind: null });
    });

    it('an abandoned claim (older than 4 minutes) is re-claimed, a fresh one is not', async () => {
      expect(await claim('v1.stale')).toBe('claimed');
      await db.admin.query(`update public.target_images set updated_at = now() - interval '3 minutes' where key='v1.stale'`);
      expect(await claim('v1.stale')).toBe('in_progress');
      await db.admin.query(`update public.target_images set updated_at = now() - interval '5 minutes' where key='v1.stale'`);
      expect(await claim('v1.stale')).toBe('claimed');
    });

    it('concurrent claims on the same key produce exactly one winner', async () => {
      const results = await Promise.all(Array.from({ length: 8 }, () => claim('v1.race')));
      expect(results.filter((r) => r === 'claimed')).toHaveLength(1);
      expect(results.filter((r) => r === 'in_progress')).toHaveLength(7);
    });

    it('rejects malformed keys and a ready row without a file path', async () => {
      await expect(db.admin.query(`insert into public.target_images (key, scene_id, style_id, status) values ('../etc','cafe','korean','generating')`)).rejects.toThrow(/target_images_key_check/);
      await expect(db.admin.query(`insert into public.target_images (key, scene_id, style_id, status) values ('v1.nopath','cafe','korean','ready')`)).rejects.toThrow(/target_images_check/);
    });

    it('the targets bucket is public, image-only and size-limited, and users cannot upload to it', async () => {
      const r = await db.admin.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id='targets'`);
      expect(r.rows[0]).toMatchObject({ public: true, file_size_limit: '6291456', allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'] });
      const u = await db.mkUser();
      await expect(db.as(u, (q) => q(`insert into storage.objects (bucket_id, name, owner) values ('targets', $1, $2)`, [`${u}/x.jpg`, u]))).rejects.toThrow(/row-level security/);
      await expect(db.as(u, (q) => q(`insert into storage.objects (bucket_id, name, owner) values ('targets', 'v1.fake.jpg', $1)`, [u]))).rejects.toThrow(/row-level security/);
    });
  });

  describe('account deletion', () => {
    it('deleting the auth user removes every cloud row of that user and nothing else', async () => {
      const [a, b] = [await db.mkUser(), await db.mkUser()];
      const sid = randomUUID();
      await db.as(a, async (q) => {
        await q(`insert into public.wife_profiles (nickname) values ('A')`);
        await q(`insert into public.shooting_sessions (id, scene_id, style_id) values ($1,'cafe','korean')`, [sid]);
        await q(`insert into public.shooting_tasks (session_id, task_key, position) values ($1,'cafe-01',0)`, [sid]);
        await insertPhoto(q, a);
      });
      const bPhoto = (await db.as(b, (q) => insertPhoto(q, b))).rows[0].id;
      await db.admin.query('delete from auth.users where id=$1', [a]);
      for (const t of ['wife_profiles', 'shooting_sessions', 'shooting_tasks', 'photos']) {
        expect((await db.admin.query(`select 1 from public.${t} where user_id=$1`, [a])).rowCount, t).toBe(0);
      }
      expect((await db.admin.query(`select 1 from public.photos where id=$1`, [bPhoto])).rowCount).toBe(1);
    });
  });
});
