-- Row Level Security. Supabase's default privileges grant ALL on new public tables to anon/authenticated,
-- so privileges are revoked explicitly and then granted back minimally.

alter table public.wife_profiles        enable row level security;
alter table public.shooting_sessions    enable row level security;
alter table public.shooting_tasks       enable row level security;
alter table public.photos               enable row level security;
alter table public.photo_analyses       enable row level security;
alter table public.environment_analyses enable row level security;

revoke all on public.wife_profiles, public.shooting_sessions, public.shooting_tasks,
              public.photos, public.photo_analyses, public.environment_analyses
  from anon, authenticated;

-- Anonymous-auth users have the "authenticated" role (JWT claim is_anonymous = true), so Guest users are covered.
-- The "anon" role (no session at all) gets nothing.

grant select, insert, update, delete on public.wife_profiles, public.shooting_sessions,
                                        public.shooting_tasks, public.photos
  to authenticated;

-- AI results: clients may read and delete their own; only the service role (Edge Functions) writes them.
grant select, delete on public.photo_analyses, public.environment_analyses to authenticated;

create policy wife_profiles_own on public.wife_profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy shooting_sessions_own on public.shooting_sessions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy shooting_tasks_own on public.shooting_tasks
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy photos_own on public.photos
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy photo_analyses_select_own on public.photo_analyses
  for select to authenticated using (user_id = (select auth.uid()));
create policy photo_analyses_delete_own on public.photo_analyses
  for delete to authenticated using (user_id = (select auth.uid()));

create policy environment_analyses_select_own on public.environment_analyses
  for select to authenticated using (user_id = (select auth.uid()));
create policy environment_analyses_delete_own on public.environment_analyses
  for delete to authenticated using (user_id = (select auth.uid()));
