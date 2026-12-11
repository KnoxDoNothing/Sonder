# Database (Phase 3, implemented)

Migrations in `supabase/migrations/` (apply in order with `supabase db push`). All keys are UUIDs, flexible data is JSONB, every table carries `user_id = auth.uid()`.

| Table | Purpose | Client access |
|---|---|---|
| `wife_profiles` | one preferences profile per user (`unique(user_id)`) | read/write own |
| `shooting_sessions` | a shoot (scene, style, goal) | read/write own |
| `shooting_tasks` | tasks within a session | read/write own |
| `photos` | metadata of a backed-up photo; the file is in Storage | read/write own |
| `photo_analyses` | AI results per photo (Phase 5) | **read/delete own; written only by server functions** |
| `environment_analyses` | AI results per session (Phase 4) | **read/delete own; written only by server functions** |

`shooting_sessions` and `shooting_tasks` exist, are RLS-protected and tested, but **the app does not write them yet** (there is no local session model). They stay empty until a later phase.

## Security design
- **RLS on every table**, policies `user_id = (select auth.uid())` for `authenticated`. Anonymous-auth Guests have the `authenticated` role (JWT `is_anonymous = true`). The unauthenticated `anon` role has **no privileges** (Supabase grants ALL on new tables by default, so the migration revokes it explicitly).
- **Composite foreign keys** `(child_id, user_id) → (parent.id, parent.user_id)`: a row can never reference another user's session, task or photo, even though FK checks bypass RLS.
- **`photos.storage_path` must equal `<user_id>/<photo id>.<jpg|png|webp>`** (CHECK constraint): a row cannot point at someone else's file, and path tricks like `..` are rejected.
- **Limits:** mime allow-list, byte_size ≤ 10 MB, dimensions bounded, JSONB must be an object ≤ 16 KB, **max 500 photos per user** (trigger; soft under concurrency).
- **Storage bucket `photos`:** private, 10 MB, image types only; policies allow a user to touch only objects under their own `<uid>/` folder. No policy for `anon`.
- **`my_cloud_usage()`** runs as the caller (RLS applies) for the status screen.
- Deleting the `auth.users` row cascades every cloud row (used by "delete all cloud data").
- Local data never forces a cloud row; rows exist only for data the user chose to back up.

## How it is tested
`npm run test:db` (52 tests) applies a **minimal imitation of Supabase's `auth` and `storage` schemas** (`supabase/tests/harness/00_supabase_stub.sql`) and the real migrations to a throw-away database on a **real PostgreSQL 16**, then acts as different users the way PostgREST does (role switch + JWT claims). It covers isolation per table, forged and cross-user writes, composite-FK abuse, path and size constraints, the 500 cap, server-only AI tables, Storage policies (own folder, root, lookalike folder, move, other buckets), cascades and account deletion. The security rules were **mutation-tested**: deliberately breaking each rule made tests fail (one mutant initially survived, exposing a gap in the photos isolation test, which was then fixed).

**Not verified:** the stub is not Supabase. Real GoTrue, PostgREST and Storage behaviour needs a run against a real project (see docs/cloud-setup.md).
