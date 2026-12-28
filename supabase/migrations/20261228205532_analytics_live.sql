-- Search and preview counts on the live service.
--
-- Both are written by the server only (the secret key), never by a browser:
-- the tables keep row level security on with no policy.

-- The app counts previews of farms and listings too (cards, profiles, the
-- inquiry link), not only markets and pickup spots on the map.
alter table preview_events drop constraint preview_events_target_kind_check;
alter table preview_events add constraint preview_events_target_kind_check
  check (target_kind in ('pickup_location', 'farmers_market', 'farm', 'product'));
alter table preview_events drop constraint preview_events_surface_check;
alter table preview_events add constraint preview_events_surface_check
  check (surface in ('map', 'list', 'card', 'profile', 'inquiry'));

-- One row per place, surface and day, holding a count and nothing about who.
create unique index preview_events_day_target_surface_idx on preview_events (day, target_kind, target_id, surface);

-- Adds one to the day's count, in one statement so two opens at once both count.
create function public.bump_preview_count(p_day date, p_kind text, p_target text, p_surface text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.preview_events (id, day, target_kind, target_id, surface, count)
  values (gen_random_uuid()::text, p_day, p_kind, p_target, p_surface, 1)
  on conflict (day, target_kind, target_id, surface) do update set count = public.preview_events.count + 1;
$$;
revoke execute on function public.bump_preview_count(date, text, text, text) from public, anon, authenticated;
grant execute on function public.bump_preview_count(date, text, text, text) to service_role;
