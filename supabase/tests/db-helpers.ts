import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

export const ADMIN_URL = process.env.TEST_DATABASE_URL;
const root = join(import.meta.dirname, '..');

export type Q = (sql: string, params?: unknown[]) => Promise<pg.QueryResult>;

export class TestDb {
  admin!: pg.Pool;
  private adminOnPostgres!: pg.Client;
  private name = `wifeshot_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;

  async setup(): Promise<void> {
    this.adminOnPostgres = new pg.Client({ connectionString: ADMIN_URL });
    await this.adminOnPostgres.connect();
    await this.adminOnPostgres.query(`create database ${this.name}`);
    const url = new URL(ADMIN_URL!);
    url.pathname = `/${this.name}`;
    this.admin = new pg.Pool({ connectionString: url.toString(), max: 4 });
    // Roles are cluster-wide: tolerate leftovers from a previous run.
    await this.adminOnPostgres.query(`
      do $$ begin
        if exists (select 1 from pg_roles where rolname = 'anon') then
          raise notice 'roles already exist, reusing';
        end if;
      end $$`);
    const stub = readFileSync(join(root, 'tests/harness/00_supabase_stub.sql'), 'utf8').replace(
      /create role (\w+) ([^;]*);/g,
      (_m, role, opts) => `do $$ begin if not exists (select 1 from pg_roles where rolname='${role}') then create role ${role} ${opts}; end if; end $$;`,
    );
    await this.admin.query(stub);
    for (const f of readdirSync(join(root, 'migrations')).sort()) {
      await this.admin.query(readFileSync(join(root, 'migrations', f), 'utf8'));
    }
  }

  async teardown(): Promise<void> {
    await this.admin?.end();
    await this.adminOnPostgres?.query(`drop database if exists ${this.name} with (force)`);
    await this.adminOnPostgres?.end();
  }

  async mkUser(anonymous = true): Promise<string> {
    const id = randomUUID();
    await this.admin.query('insert into auth.users (id, is_anonymous) values ($1, $2)', [id, anonymous]);
    return id;
  }

  /** Runs `fn` the way PostgREST would for this user: role switched, JWT claims set, one transaction. */
  async as<T>(uid: string | null, fn: (q: Q) => Promise<T>, role: 'authenticated' | 'anon' | 'service_role' = 'authenticated'): Promise<T> {
    const c = await this.admin.connect();
    try {
      await c.query('begin');
      await c.query(`set local role ${role}`);
      if (uid) await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role, is_anonymous: true })]);
      const out = await fn((sql, params) => c.query(sql, params));
      await c.query('commit');
      return out;
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
  }
}

export const photoRow = (uid: string, id: string = randomUUID(), ext = 'jpg') => ({
  id,
  path: `${uid}/${id}.${ext}`,
});

export const insertPhoto = (q: Q, uid: string, over: Partial<{ id: string; path: string; mime: string; bytes: number; w: number; h: number }> = {}) => {
  const p = photoRow(uid, over.id);
  return q(
    `insert into public.photos (id, storage_path, mime, width, height, byte_size) values ($1,$2,$3,$4,$5,$6) returning id, user_id`,
    [p.id, over.path ?? p.path, over.mime ?? 'image/jpeg', over.w ?? 1080, over.h ?? 1920, over.bytes ?? 12345],
  );
};
