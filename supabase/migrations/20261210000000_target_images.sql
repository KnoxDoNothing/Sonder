-- Cache of AI-generated reference ("target") photos. They are generic (no user data), so one image is shared by every user
-- who needs the same scene/style/pose attributes. Only the `ai` Edge Function (service_role) ever writes here.

create table public.target_images (
  key          text primary key check (key ~ '^v[0-9]+\.[A-Za-z0-9_.-]{1,200}$'),
  scene_id     text not null check (scene_id ~ '^[a-z]{2,20}$'),
  style_id     text not null check (style_id ~ '^[A-Za-z]{2,20}$'),
  status       text not null check (status in ('generating', 'ready', 'failed')),
  storage_path text,
  model        text,
  error_kind   text,
  claimed_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (status <> 'ready' or storage_path is not null)
);
create index target_images_claimed_idx on public.target_images (claimed_at);

alter table public.target_images enable row level security;
-- No policies on purpose: with RLS on and no policy, anon/authenticated see and change nothing. service_role bypasses RLS.
revoke all on public.target_images from anon, authenticated;

-- Atomically takes the right to generate an image.
--   'claimed'     → caller must now generate it and then mark the row ready or failed
--   'ready'       → already generated
--   'in_progress' → somebody else is generating it (a claim older than 4 minutes is treated as abandoned and re-claimed)
create or replace function public.claim_target_image(p_key text, p_scene text, p_style text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r text;
begin
  insert into public.target_images as t (key, scene_id, style_id, status)
  values (p_key, p_scene, p_style, 'generating')
  on conflict (key) do update
    set status = 'generating', claimed_at = now(), updated_at = now(), error_kind = null
    where t.status = 'failed' or (t.status = 'generating' and t.updated_at < now() - interval '4 minutes')
  returning 'claimed' into r;
  if r is not null then
    return r;
  end if;
  select case status when 'ready' then 'ready' else 'in_progress' end into r from public.target_images where key = p_key;
  return coalesce(r, 'in_progress');
end;
$$;

revoke all on function public.claim_target_image(text, text, text) from public, anon, authenticated;
grant execute on function public.claim_target_image(text, text, text) to service_role;

-- Public bucket: reference pictures are not personal data. Nobody but service_role can write (no storage policies exist for it).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('targets', 'targets', true, 6291456, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
