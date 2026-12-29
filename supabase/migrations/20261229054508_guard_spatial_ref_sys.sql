-- PostGIS keeps its coordinate-system table, spatial_ref_sys, in the public
-- schema. It belongs to supabase_admin and grants every role, anon included,
-- full write access with no row-level security, so the Data API would let
-- anyone with the publishable key change or delete the definitions that every
-- location in Musoko depends on. As postgres we may neither revoke those
-- grants nor turn on row-level security (both need the owner), but we hold the
-- TRIGGER privilege. So: refuse every write that does not come from the
-- database's own administrators. Reading stays open; it is public reference
-- data.
--
-- Statement triggers fire even when a write matches no rows, so an attempt is
-- refused whatever it targets. PostGIS upgrades run as supabase_admin and are
-- not affected.
--
-- Checked at the same time: PostGIS's st_estimatedextent() is also callable by
-- anon, but it reads statistics of geometry columns only, and every location
-- column here is geography. Keep it that way, or the private table's extent
-- would become readable.

create function public.refuse_spatial_ref_sys_writes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('postgres', 'supabase_admin') then
    raise exception 'spatial_ref_sys is read-only'
      using errcode = '42501';
  end if;
  return null;
end;
$$;

revoke execute on function public.refuse_spatial_ref_sys_writes() from public, anon, authenticated, service_role;

create trigger refuse_writes
  before insert or update or delete on public.spatial_ref_sys
  for each statement execute function public.refuse_spatial_ref_sys_writes();

create trigger refuse_truncate
  before truncate on public.spatial_ref_sys
  for each statement execute function public.refuse_spatial_ref_sys_writes();
