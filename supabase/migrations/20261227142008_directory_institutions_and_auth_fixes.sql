-- Public farm directory, institutional buyers, real-market fields, and fixes
-- to the accounts migration found while testing it against a local stack.
--
-- Mirrors src/domain/types.ts: DirectoryFarm, Institution, InstitutionContact,
-- InstitutionNeed, the institutional fields on Inquiry and InquiryBuyerContact,
-- and FarmersMarket.website / sources.
--
-- Access shape (same as the earlier migrations):
--   * RLS on every table. anon reads only through owner-run public_* views.
--   * institution_contacts is PRIVATE: only its owner and administrators.
--   * An institution belongs to the signed-in account that made it. The demo's
--     edit token has no live counterpart.

-- ---------------------------------------------------------------------------
-- Fixes to 20261213000000_accounts_and_support.sql
-- ---------------------------------------------------------------------------

-- The initial migration revokes EXECUTE on every function from anon and
-- authenticated. The account policies call is_administrator(), so without
-- this grant every query on those tables fails with "permission denied".
grant execute on function public.is_administrator() to authenticated;

-- support_tickets.reference defaults to nextval() on this sequence, which the
-- initial migration's blanket revoke also closed.
grant usage on sequence support_ticket_reference_seq to authenticated;

-- A person may set their own account type at onboarding, but never to
-- administrator. Administrators are made by Musoko. This also fixes the
-- original, which read new.priority on account_profiles and so failed every
-- non-administrator profile update.
create or replace function public.guard_self_service()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if is_administrator() then
    return new;
  end if;
  if tg_table_name = 'account_profiles' then
    if new.status is distinct from old.status or new.status_reason is distinct from old.status_reason then
      raise exception 'Only an administrator can change an account''s status.';
    end if;
    if new.account_type = 'administrator' and old.account_type is distinct from 'administrator' then
      raise exception 'Only Musoko can make an administrator.';
    end if;
  end if;
  -- Nested, not joined with AND: plpgsql does not short-circuit, so reading
  -- new.priority on account_profiles (which has no such column) would fail
  -- every onboarding update.
  if tg_table_name = 'support_tickets' then
    if new.priority is distinct from old.priority then
      raise exception 'Only an administrator can change a report''s priority.';
    end if;
  end if;
  return new;
end;
$$;

-- The same rule on insert, so a person cannot create their row as administrator.
create or replace function public.guard_account_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.account_type = 'administrator' and not is_administrator() then
    raise exception 'Only Musoko can make an administrator.';
  end if;
  return new;
end;
$$;

create trigger account_profiles_insert_guard before insert on account_profiles
  for each row execute function public.guard_account_insert();

-- ---------------------------------------------------------------------------
-- Real farmers markets: a link to the market's own page and where facts came from
-- ---------------------------------------------------------------------------

alter table farmers_markets
  add column website text,
  add column sources jsonb not null default '[]'::jsonb;

create or replace view public_markets with (security_invoker = false) as
select
  m.id, m.slug, m.name, m.community_id, m.town,
  st_y(m.point::geometry) as lat,
  st_x(m.point::geometry) as lng,
  m.venue, m.schedule, m.season_note,
  m.contact_phone, m.contact_email, m.directions_url, m.is_demo,
  m.website, m.sources
from farmers_markets m
where m.moderation_status = 'visible';

-- ---------------------------------------------------------------------------
-- Public farm directory (real farms, from what each farm publishes)
-- ---------------------------------------------------------------------------

-- Wholly public facts. No street address, no owner name, no price.
create table directory_farms (
  id             text primary key,
  slug           text not null unique,
  farm_name      text not null,
  community_id   text not null references communities (id),
  town           text not null,
  county         text not null,
  summary        text not null default '',
  offers         jsonb not null default '[]'::jsonb,
  categories     jsonb not null default '[]'::jsonb,
  how_to_buy     jsonb not null default '[]'::jsonb,
  delivery_towns jsonb not null default '[]'::jsonb,
  season         text,
  website        text,
  social         jsonb not null default '[]'::jsonb,
  accepts_snap   boolean,
  sources        jsonb not null default '[]'::jsonb check (jsonb_array_length(sources) > 0),
  checked_on     date not null,
  status         text not null default 'unclaimed' check (status in ('unclaimed', 'claim_requested', 'removed')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index directory_farms_community_idx on directory_farms (community_id);

create view public_directory_farms with (security_invoker = false) as
select
  d.id, d.slug, d.farm_name, d.community_id, d.town, d.county, d.summary,
  d.offers, d.categories, d.how_to_buy, d.delivery_towns, d.season,
  d.website, d.social, d.accepts_snap, d.sources, d.checked_on, d.status
from directory_farms d
where d.status <> 'removed';

-- ---------------------------------------------------------------------------
-- Institutional buyers
-- ---------------------------------------------------------------------------

create table institutions (
  id             text primary key default gen_random_uuid()::text,
  owner_user_id  text references users (id) on delete cascade,
  slug           text not null unique,
  name           text not null check (char_length(name) between 2 and 120),
  kind           text not null check (kind in ('school', 'hospital', 'restaurant', 'university', 'food_pantry', 'other')),
  community_id   text not null references communities (id),
  about          text not null default '' check (char_length(about) <= 600),
  receiving_note text not null default '' check (char_length(receiving_note) <= 300),
  show_name      boolean not null default true,
  is_demo        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index institutions_owner_idx on institutions (owner_user_id);
create index institutions_community_idx on institutions (community_id);

-- PRIVATE. Only the owner and administrators. Never in a public view.
create table institution_contacts (
  institution_id text primary key references institutions (id) on delete cascade,
  contact_name   text not null check (char_length(contact_name) between 1 and 80),
  phone          text,
  email          text,
  check (phone is not null or email is not null)
);

create table institution_needs (
  id              text primary key default gen_random_uuid()::text,
  institution_id  text not null references institutions (id) on delete cascade,
  product_type_id text not null references product_types (id),
  amount          numeric not null check (amount > 0),
  cadence         text not null check (cadence in ('weekly', 'monthly', 'one_time')),
  start_month     text not null check (start_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  end_month       text not null check (end_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  note            text not null default '' check (char_length(note) <= 300),
  created_at      timestamptz not null default now(),
  check (end_month >= start_month)
);
create index institution_needs_institution_idx on institution_needs (institution_id);

-- An order split across farms: each line is an inquiry tied by request_group.
alter table inquiries
  add column buyer_kind     text not null default 'household' check (buyer_kind in ('household', 'institution')),
  add column institution_id text references institutions (id) on delete set null,
  add column request_group  text;
create index inquiries_request_group_idx on inquiries (request_group) where request_group is not null;

alter table inquiry_buyer_contacts
  add column organisation text check (char_length(organisation) <= 120);

-- The public sees "A school in Marianna" when show_name is false. The label is
-- built here so the name never leaves the database in that case.
create view public_institutions with (security_invoker = false) as
select
  i.id,
  i.slug,
  i.kind,
  i.community_id,
  case when i.show_name then i.name end as name,
  case when i.show_name then i.name
       else (case i.kind
               when 'school'      then 'A school'
               when 'hospital'    then 'A hospital'
               when 'restaurant'  then 'A restaurant'
               when 'university'  then 'A college'
               when 'food_pantry' then 'A food pantry'
               else 'A buyer' end) || ' in ' || c.name
  end as buyer_label,
  i.about,
  i.is_demo
from institutions i
join communities c on c.id = i.community_id;

create view public_institution_needs with (security_invoker = false) as
select
  n.id, n.institution_id, n.product_type_id, n.amount, n.cadence,
  n.start_month, n.end_month, n.note
from institution_needs n
join public_institutions i on i.id = n.institution_id;

-- ---------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------

alter table directory_farms      enable row level security;
alter table institutions         enable row level security;
alter table institution_contacts enable row level security;
alter table institution_needs    enable row level security;

grant select on public_directory_farms, public_institutions, public_institution_needs to anon, authenticated;
grant select, insert, update, delete on institutions, institution_contacts, institution_needs to authenticated;

create policy institutions_own on institutions
  for all to authenticated
  using (owner_user_id = auth.uid()::text or is_administrator())
  with check (owner_user_id = auth.uid()::text or is_administrator());

create policy institution_contacts_own on institution_contacts
  for all to authenticated
  using (is_administrator() or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = auth.uid()::text))
  with check (is_administrator() or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = auth.uid()::text));

create policy institution_needs_own on institution_needs
  for all to authenticated
  using (is_administrator() or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = auth.uid()::text))
  with check (is_administrator() or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = auth.uid()::text));

-- directory_farms: no policy. Administrators edit it with the service role;
-- everyone else reads public_directory_farms.
