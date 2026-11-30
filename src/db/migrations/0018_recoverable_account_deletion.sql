-- Defines durable execution. Applying this migration DOES NOT execute deletion.
alter table public.account_deletion_requests
  drop constraint if exists account_deletion_requests_profile_id_fkey;
alter table public.account_deletion_requests alter column profile_id drop not null;
alter table public.account_deletion_requests
  add constraint account_deletion_requests_profile_id_fkey foreign key (profile_id)
  references public.profiles(id) on delete set null;
alter table public.account_deletion_requests
  add column if not exists execution_manifest jsonb not null default '{}',
  add column if not exists lease_token uuid,
  add column if not exists lease_expires_at timestamptz,
  add column if not exists execution_error_code text,
  add column if not exists verified_at timestamptz;
alter table public.account_deletion_requests
  add constraint account_deletion_verified_completion check (
    status <> 'completed' or (
      verified_at is not null and profile_id is null and execution_manifest = '{}'::jsonb
      and requester_name = 'Conta excluída' and requester_email = ''
    )
  ) not valid;
-- NOT VALID preserves legacy rows; API maps unverified legacy completion to review.

create table if not exists public.profile_media_assets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  url text not null,
  url_hash bytea not null check (url_hash = sha256(convert_to(url, 'UTF8'))),
  created_at timestamptz not null default now(),
  unique (profile_id, url_hash)
);
insert into public.profile_media_assets(profile_id, url, url_hash)
  select p.id, u.url, sha256(convert_to(u.url, 'UTF8')) from public.profiles p
  cross join lateral unnest(array[p.avatar_url, p.cover_url]) as u(url)
  where u.url is not null and btrim(u.url) <> ''
  on conflict (profile_id, url_hash) do nothing;

alter table public.profile_media_assets enable row level security;
alter table public.account_deletion_requests enable row level security;
revoke all on public.profile_media_assets, public.account_deletion_requests from public, anon, authenticated;
grant select, insert, update on public.profile_media_assets, public.account_deletion_requests to service_role;

create or replace function public.account_media_key(p_url text) returns text
language sql immutable set search_path = pg_catalog as $$
  select case when p_url ~ '^https?://[^/]+/storage/v1/(object|render/image)/(public|sign)/'
    then regexp_replace(split_part(split_part(p_url, '?', 1), '#', 1),
      '^https?://[^/]+/storage/v1/(object|render/image)/(public|sign)/', '')
    else null end
$$;

-- Storage ownership also finds traceable files no longer present in profile URLs.
-- JSON extraction supports projects with owner, owner_id, or both columns.
create or replace function public.owned_account_deletion_media(p_profile_id uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name)), '[]'::jsonb)
  from storage.objects o where to_jsonb(o)->>'owner' = p_profile_id::text or to_jsonb(o)->>'owner_id' = p_profile_id::text
$$;

create or replace function public.guard_profile_deletion_media() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare k text;
begin
  if tg_op = 'UPDATE' and new.avatar_url is not distinct from old.avatar_url
    and new.cover_url is not distinct from old.cover_url then return new; end if;
  -- Shared asset association and manifest freeze take the same transaction locks.
  for k in select distinct public.account_media_key(u) from unnest(array[new.avatar_url, new.cover_url]) u
    where public.account_media_key(u) is not null order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(k, 0));
    if exists (select 1 from public.account_deletion_requests r,
      lateral jsonb_array_elements(coalesce(r.execution_manifest->'media', '[]')) m
      where r.verified_at is null and m->>'bucket' || '/' || (m->>'path') = k) then
      raise exception 'ACCOUNT_MEDIA_DELETION_IN_PROGRESS';
    end if;
  end loop;
  if exists (select 1 from public.account_deletion_requests r where r.verified_at is null
    and (r.profile_id = new.id or r.execution_manifest->>'profileId' = new.id::text)
    and (r.lease_token is not null or r.execution_manifest <> '{}')) then
    raise exception 'ACCOUNT_DELETION_IN_PROGRESS';
  end if;
  return new;
end $$;
create or replace function public.track_profile_deletion_media() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.profile_media_assets(profile_id, url, url_hash)
    select new.id, u, sha256(convert_to(u, 'UTF8')) from unnest(array[new.avatar_url, new.cover_url]) u
    where u is not null and btrim(u) <> '' on conflict (profile_id, url_hash) do nothing;
  return new;
end $$;
create trigger profile_deletion_media_guard before insert or update of avatar_url, cover_url on public.profiles
  for each row execute function public.guard_profile_deletion_media();
create trigger profile_deletion_media_history after insert or update of avatar_url, cover_url on public.profiles
  for each row execute function public.track_profile_deletion_media();

create or replace function public.guard_partner_deletion_media() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare k text;
begin
  k := public.account_media_key(new.logo_url);
  if k is not null then
    perform pg_advisory_xact_lock(hashtextextended(k, 0));
    if exists (select 1 from public.account_deletion_requests r,
      lateral jsonb_array_elements(coalesce(r.execution_manifest->'media', '[]')) m
      where r.verified_at is null and m->>'bucket' || '/' || (m->>'path') = k) then
      raise exception 'ACCOUNT_MEDIA_DELETION_IN_PROGRESS';
    end if;
  end if;
  return new;
end $$;
create trigger partner_deletion_media_guard before insert or update of logo_url on public.partner_logos
  for each row execute function public.guard_partner_deletion_media();

create or replace function public.claim_account_deletion(p_request_id uuid, p_worker uuid, p_operator uuid default null)
returns setof public.account_deletion_requests
language plpgsql security definer set search_path = pg_catalog, public as $$
declare r public.account_deletion_requests%rowtype;
begin
  select * into r from public.account_deletion_requests where id = p_request_id for update;
  if not found then return; end if;
  if r.verified_at is not null and r.status = 'completed' then return next r; return; end if;
  if coalesce(r.profile_id, (r.execution_manifest->>'profileId')::uuid) = p_operator then
    raise exception 'SELF_ACCOUNT_DELETION_NOT_ALLOWED';
  end if;
  if r.lease_token is not null and r.lease_expires_at > clock_timestamp() then return; end if;
  update public.account_deletion_requests set status = 'in_review', lease_token = p_worker,
    lease_expires_at = clock_timestamp() + interval '5 minutes', execution_error_code = null,
    completed_at = null where id = r.id returning * into r;
  update public.profiles set blocked_at = coalesce(blocked_at, clock_timestamp())
    where id = coalesce(r.profile_id, (r.execution_manifest->>'profileId')::uuid);
  return next r;
end $$;

create or replace function public.heartbeat_account_deletion(p_request_id uuid, p_worker uuid)
returns void language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.account_deletion_requests set lease_expires_at = clock_timestamp() + interval '5 minutes'
    where id = p_request_id and lease_token = p_worker and lease_expires_at > clock_timestamp();
  if not found then raise exception 'ACCOUNT_DELETION_LEASE_LOST'; end if;
end $$;

create or replace function public.freeze_account_deletion(p_request_id uuid, p_worker uuid, p_manifest jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare r public.account_deletion_requests%rowtype; k text; target uuid;
begin
  select * into r from public.account_deletion_requests where id = p_request_id for update;
  if not found or r.lease_token is distinct from p_worker or r.lease_expires_at is null or r.lease_expires_at <= clock_timestamp() then
    raise exception 'ACCOUNT_DELETION_LEASE_LOST';
  end if;
  if r.execution_manifest <> '{}' then return r.execution_manifest; end if;
  target := (p_manifest->>'profileId')::uuid;
  if target is null or target is distinct from r.profile_id or jsonb_typeof(p_manifest->'media') is distinct from 'array'
    or jsonb_typeof(p_manifest->'lawyerIds') is distinct from 'array'
    or coalesce(p_manifest->>'storageOrigin', '') !~ '^https://[^/]+$' then raise exception 'ACCOUNT_DELETION_INVALID_MANIFEST'; end if;
  for k in select m->>'bucket' || '/' || (m->>'path') from jsonb_array_elements(p_manifest->'media') m order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended(k, 0));
    if exists (select 1 from public.profile_media_assets a
      where a.profile_id <> target and public.account_media_key(a.url) = k)
      or exists (select 1 from public.partner_logos p where public.account_media_key(p.logo_url) = k) then
      raise exception 'ACCOUNT_MEDIA_REVIEW_REQUIRED';
    end if;
  end loop;
  -- Every known local asset must be in the manifest; foreign assets cannot be injected.
  if exists (select 1 from public.profile_media_assets a where a.profile_id = target
    and a.url like (p_manifest->>'storageOrigin') || '/%'
    and public.account_media_key(a.url) is not null
    and not exists (select 1 from jsonb_array_elements(p_manifest->'media') m
      where m->>'bucket' || '/' || (m->>'path') = public.account_media_key(a.url)))
    or exists (select 1 from jsonb_array_elements(p_manifest->'media') m
      where not exists (select 1 from public.profile_media_assets a where a.profile_id = target
        and a.url like (p_manifest->>'storageOrigin') || '/%'
        and public.account_media_key(a.url) = m->>'bucket' || '/' || (m->>'path'))
      and not exists (select 1 from storage.objects o where o.bucket_id = m->>'bucket' and o.name = m->>'path'
        and (to_jsonb(o)->>'owner' = target::text or to_jsonb(o)->>'owner_id' = target::text)))
    or exists (select 1 from storage.objects o where (to_jsonb(o)->>'owner' = target::text or to_jsonb(o)->>'owner_id' = target::text)
      and not exists (select 1 from jsonb_array_elements(p_manifest->'media') m where m->>'bucket' = o.bucket_id and m->>'path' = o.name)) then
    raise exception 'ACCOUNT_DELETION_INVALID_MANIFEST';
  end if;
  if exists (select 1 from public.lawyer_profiles l where l.profile_id = target
    and not (p_manifest->'lawyerIds' @> to_jsonb(array[l.id::text])) )
    or exists (select 1 from jsonb_array_elements_text(p_manifest->'lawyerIds') l
      where not exists (select 1 from public.lawyer_profiles p where p.profile_id = target and p.id = l::uuid)) then
    raise exception 'ACCOUNT_DELETION_INVALID_MANIFEST';
  end if;
  update public.account_deletion_requests set execution_manifest = p_manifest where id = r.id;
  return p_manifest;
end $$;

create or replace function public.complete_account_deletion(p_request_id uuid, p_worker uuid, p_operator uuid default null)
returns setof public.account_deletion_requests
language plpgsql security definer set search_path = pg_catalog, public as $$
declare r public.account_deletion_requests%rowtype; target uuid; lawyer_ids uuid[];
begin
  select * into r from public.account_deletion_requests where id = p_request_id for update;
  if not found or r.lease_token is distinct from p_worker or r.lease_expires_at is null or r.lease_expires_at <= clock_timestamp()
    or r.execution_manifest = '{}' then raise exception 'ACCOUNT_DELETION_LEASE_LOST'; end if;
  target := (r.execution_manifest->>'profileId')::uuid;
  lawyer_ids := array(select value::uuid from jsonb_array_elements_text(r.execution_manifest->'lawyerIds'));
  if exists (select 1 from public.profiles where id = target)
    or exists (select 1 from auth.users where id = target)
    or exists (select 1 from public.lawyer_profiles where profile_id = target or id = any(lawyer_ids))
    or exists (select 1 from public.match_events where client_profile_id = target or lawyer_profile_id = any(lawyer_ids))
    or exists (select 1 from public.prayer_requests where client_profile_id = target)
    or exists (select 1 from public.lawyer_events where actor_profile_id = target or lawyer_profile_id = any(lawyer_ids)
      or position(target::text in lower(coalesce(dedupe_key, ''))) > 0
      or exists (select 1 from unnest(lawyer_ids) l where position(l::text in lower(coalesce(dedupe_key, ''))) > 0))
    or exists (select 1 from public.audit_logs a where a.actor_profile_id = target or a.entity_id = target
      or a.entity_id = any(lawyer_ids) or position(target::text in lower(a.metadata::text)) > 0
      or exists (select 1 from unnest(lawyer_ids) l where position(l::text in lower(a.metadata::text)) > 0))
    or exists (select 1 from storage.objects o, jsonb_array_elements(r.execution_manifest->'media') m
      where o.bucket_id = m->>'bucket' and o.name = m->>'path')
    or exists (select 1 from storage.objects o where to_jsonb(o)->>'owner' = target::text or to_jsonb(o)->>'owner_id' = target::text) then
    raise exception 'ACCOUNT_DELETION_POSTCONDITION_FAILED';
  end if;
  update public.account_deletion_requests set status = 'completed', profile_id = null,
    requester_name = 'Conta excluída', requester_email = '', execution_manifest = '{}',
    lease_token = null, lease_expires_at = null, execution_error_code = null,
    verified_at = clock_timestamp(), completed_at = clock_timestamp(), completed_by_profile_id = p_operator
    where id = r.id returning * into r;
  return next r;
end $$;

revoke all on function public.account_media_key(text), public.guard_profile_deletion_media(), public.track_profile_deletion_media(), public.guard_partner_deletion_media(),
  public.claim_account_deletion(uuid,uuid,uuid), public.heartbeat_account_deletion(uuid,uuid),
  public.freeze_account_deletion(uuid,uuid,jsonb), public.complete_account_deletion(uuid,uuid,uuid), public.owned_account_deletion_media(uuid) from public, anon, authenticated;
grant execute on function public.account_media_key(text), public.claim_account_deletion(uuid,uuid,uuid),
  public.heartbeat_account_deletion(uuid,uuid), public.freeze_account_deletion(uuid,uuid,jsonb),
  public.complete_account_deletion(uuid,uuid,uuid), public.owned_account_deletion_media(uuid) to service_role;
