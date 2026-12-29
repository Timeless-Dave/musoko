-- A profile an administrator starts from a public-record farm is linked to
-- that record. Once the profile is public, the record's card leaves the
-- directory, so the farm is not listed twice, and old links to the record
-- can find the farm's own page.
--
-- Browsers cannot write farmer_profiles (they hold select on id and user_id
-- only); the link is set by the server's administrator rules, which refuse a
-- record already linked to another profile. The unique constraint holds that
-- here too.

alter table farmer_profiles
  add column directory_farm_id text unique references directory_farms (id) on delete set null;

-- Unchanged, with directory_slug added at the end: the slug of the record this
-- farm replaced. That slug is already public.
create or replace view public_farms with (security_invoker = false) as
select
  f.id,
  f.slug,
  f.farm_name,
  f.farmer_name,
  f.intro,
  f.story,
  f.photos,
  f.community_id,
  l.town,
  l.county,
  case when f.show_exact_location and pl.exact_point is not null
       then st_y(pl.exact_point::geometry) else st_y(l.coarse_point::geometry) end as lat,
  case when f.show_exact_location and pl.exact_point is not null
       then st_x(pl.exact_point::geometry) else st_x(l.coarse_point::geometry) end as lng,
  case when f.show_exact_location and pl.exact_point is not null
       then 'exact' else 'town_centre' end as location_precision,
  case when f.show_phone then c.phone end as phone,
  case when f.show_email then c.email end as email,
  f.open_to_wholesale,
  f.is_demo,
  d.slug as directory_slug
from farmer_profiles f
join farm_public_locations l on l.farmer_profile_id = f.id
left join farm_private_locations pl on pl.farmer_profile_id = f.id
left join farmer_private_contacts c on c.farmer_profile_id = f.id
left join directory_farms d on d.id = f.directory_farm_id
where f.publication_status = 'published'
  and f.consent_method is not null
  and f.consent_date is not null
  and f.consent_recorded_by is not null;

-- Unchanged, except a record whose profile is now public is left out.
-- "Public" is whatever public_farms shows, so the two never disagree.
create or replace view public_directory_farms with (security_invoker = false) as
select
  d.id, d.slug, d.farm_name, d.community_id, d.town, d.county, d.summary,
  d.offers, d.categories, d.how_to_buy, d.delivery_towns, d.season,
  d.website, d.social, d.accepts_snap, d.sources, d.checked_on, d.status
from directory_farms d
where d.status <> 'removed'
  and not exists (
    select 1 from farmer_profiles f
    join public_farms p on p.id = f.id
    where f.directory_farm_id = d.id
  );
