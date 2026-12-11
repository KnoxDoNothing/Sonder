-- WifeShot cloud schema (Phase 3).
-- Cloud rows exist ONLY for data the user chose to back up. Local data never requires a row here.
-- Every table carries user_id = auth.uid(); related tables use composite foreign keys
-- (child_id, user_id) -> (parent.id, parent.user_id) so a row can never point at another user's row.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ── wife_profiles: one per user ─────────────────────────────────────────────
create table public.wife_profiles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nickname    text check (char_length(nickname) <= 40),
  preferences jsonb not null default '{}'::jsonb
              check (jsonb_typeof(preferences) = 'object' and pg_column_size(preferences) <= 16384),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id)
);

-- ── shooting_sessions ───────────────────────────────────────────────────────
create table public.shooting_sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scene_id   text not null check (scene_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  style_id   text not null check (style_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  goal       text check (char_length(goal) <= 40),
  started_at timestamptz not null default now(),
  ended_at   timestamptz,
  metadata   jsonb not null default '{}'::jsonb
             check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 16384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

-- ── shooting_tasks ──────────────────────────────────────────────────────────
create table public.shooting_tasks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid not null,
  task_key   text not null check (task_key ~ '^[A-Za-z0-9_-]{1,60}$'),
  pose_id    text check (pose_id ~ '^[A-Za-z0-9_-]{1,60}$'),
  position   integer not null check (position >= 0),
  status     text not null default 'pending' check (status in ('pending', 'coached', 'shot', 'skipped')),
  metadata   jsonb not null default '{}'::jsonb
             check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 16384),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (session_id, task_key),
  foreign key (session_id, user_id) references public.shooting_sessions (id, user_id) on delete cascade
);

-- ── photos: metadata for a backed-up image; the file lives in Storage bucket "photos" ──
create table public.photos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id   uuid,
  task_id      uuid,
  storage_path text not null,
  mime         text not null check (mime in ('image/jpeg', 'image/png', 'image/webp')),
  width        integer not null check (width between 1 and 20000),
  height       integer not null check (height between 1 and 20000),
  byte_size    bigint not null check (byte_size between 1 and 10485760),
  taken_at     timestamptz,
  metadata     jsonb not null default '{}'::jsonb
               check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 16384),
  created_at   timestamptz not null default now(),
  unique (id, user_id),
  unique (storage_path),
  -- The object path must be "<owner uuid>/<this row's id>.<ext>": a row can never point at someone else's file.
  constraint photos_storage_path_owner
    check (storage_path ~ ('^' || user_id::text || '/' || id::text || '\.(jpg|png|webp)$')),
  foreign key (session_id, user_id) references public.shooting_sessions (id, user_id) on delete set null (session_id),
  foreign key (task_id, user_id) references public.shooting_tasks (id, user_id) on delete set null (task_id)
);

-- ── AI results. Written only by server functions (service role); clients may read and delete their own. ──
create table public.photo_analyses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  photo_id   uuid not null,
  result     jsonb not null check (jsonb_typeof(result) = 'object'),
  model      text,
  created_at timestamptz not null default now(),
  foreign key (photo_id, user_id) references public.photos (id, user_id) on delete cascade
);

create table public.environment_analyses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id uuid,
  result     jsonb not null check (jsonb_typeof(result) = 'object'),
  model      text,
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id) references public.shooting_sessions (id, user_id) on delete set null (session_id)
);

-- ── indexes (FKs are not indexed automatically in Postgres) ─────────────────
create index photos_user_created_idx on public.photos (user_id, created_at desc);
create index photos_session_idx on public.photos (session_id) where session_id is not null;
create index photos_task_idx on public.photos (task_id) where task_id is not null;
create index shooting_sessions_user_idx on public.shooting_sessions (user_id, started_at desc);
create index shooting_tasks_session_idx on public.shooting_tasks (session_id);
create index photo_analyses_photo_idx on public.photo_analyses (photo_id);
create index environment_analyses_user_idx on public.environment_analyses (user_id, created_at desc);
create index environment_analyses_session_idx on public.environment_analyses (session_id) where session_id is not null;

-- ── updated_at ──────────────────────────────────────────────────────────────
create trigger wife_profiles_updated_at before update on public.wife_profiles
  for each row execute function public.set_updated_at();
create trigger shooting_sessions_updated_at before update on public.shooting_sessions
  for each row execute function public.set_updated_at();
create trigger shooting_tasks_updated_at before update on public.shooting_tasks
  for each row execute function public.set_updated_at();

-- ── per-user photo cap: anonymous sign-ups are cheap, so bound what one identity can store ──
-- Soft limit (concurrent inserts can overshoot slightly); the Storage bucket also caps file size.
create or replace function public.enforce_photo_quota()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.photos where user_id = new.user_id) >= 500 then
    raise exception 'photo quota exceeded (500)' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger photos_quota before insert on public.photos
  for each row execute function public.enforce_photo_quota();

-- ── usage summary for the backup-status screen (runs as the caller, so RLS applies) ──
create or replace function public.my_cloud_usage()
returns table (photo_count bigint, total_bytes bigint)
language sql
stable
set search_path = ''
as $$
  select count(*)::bigint, coalesce(sum(byte_size), 0)::bigint
  from public.photos
  where user_id = (select auth.uid());
$$;

revoke execute on function public.my_cloud_usage() from public, anon;
grant execute on function public.my_cloud_usage() to authenticated;
