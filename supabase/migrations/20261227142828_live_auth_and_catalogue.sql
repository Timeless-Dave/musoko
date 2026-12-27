-- Live sign-in, onboarding, own reports, and the catalogue fields the app
-- reads that the earlier migrations did not have.
--
-- Functions that change more than one row (onboarding, a new report, a reply)
-- are SECURITY DEFINER so the steps happen together, and each one acts only on
-- auth.uid(). EXECUTE is revoked from PUBLIC and anon and granted to
-- authenticated only.

-- ---------------------------------------------------------------------------
-- Catalogue fields the app has and the schema did not
-- ---------------------------------------------------------------------------

alter table settings
  add column coming_soon_horizon_months  integer not null default 12 check (coming_soon_horizon_months > 0),
  add column farmer_numbers_window_days  integer not null default 30 check (farmer_numbers_window_days > 0);

alter table pickup_locations
  add column is_confirmed boolean not null default false;

create or replace view public_pickup_locations with (security_invoker = false) as
select
  p.id, p.slug, p.name, p.community_id, p.town,
  st_y(p.point::geometry) as lat,
  st_x(p.point::geometry) as lng,
  p.description, p.is_demo, p.is_confirmed
from pickup_locations p
where p.moderation_status = 'visible';

-- ---------------------------------------------------------------------------
-- A signed-in person reads their own user row, roles and farm id
-- ---------------------------------------------------------------------------

grant select on users, user_roles to authenticated;
grant update (display_name) on users to authenticated;

create policy users_own_read on users
  for select to authenticated
  using (id = (select auth.uid())::text or (select is_administrator()));
create policy users_own_update on users
  for update to authenticated
  using (id = (select auth.uid())::text)
  with check (id = (select auth.uid())::text and char_length(display_name) between 1 and 80);

create policy user_roles_own_read on user_roles
  for select to authenticated
  using (user_id = (select auth.uid())::text or (select is_administrator()));

-- Only the id and owner are needed to build a session; the farm itself is read
-- through the farmer's own methods.
grant select (id, user_id) on farmer_profiles to authenticated;
create policy farmer_profiles_own_read on farmer_profiles
  for select to authenticated
  using (user_id = (select auth.uid())::text or (select is_administrator()));

-- ---------------------------------------------------------------------------
-- Onboarding: the account type and the role change together
-- ---------------------------------------------------------------------------

create or replace function public.complete_onboarding(
  p_account_type      text,
  p_business_kind     text,
  p_organization_name text,
  p_community_id      text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := (select auth.uid())::text;
  is_admin boolean;
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if p_account_type not in ('individual', 'business', 'farmer') then
    raise exception 'Choose individual, business or farmer.' using errcode = '22023';
  end if;
  if p_community_id is not null and not exists (select 1 from communities where id = p_community_id) then
    raise exception 'town_required' using errcode = '22023';
  end if;
  if p_account_type <> 'farmer' and exists (select 1 from farmer_profiles where user_id = uid) then
    raise exception 'farm_exists' using errcode = '22023';
  end if;
  if exists (select 1 from account_profiles where user_id = uid and status <> 'active') then
    raise exception 'This account cannot be changed.' using errcode = '42501';
  end if;

  is_admin := exists (select 1 from user_roles where user_id = uid and role = 'administrator');

  insert into account_profiles (user_id) values (uid) on conflict (user_id) do nothing;
  update account_profiles set
    account_type      = case when is_admin then coalesce(account_type, 'administrator') else p_account_type end,
    business_kind     = case when p_account_type = 'business' then p_business_kind end,
    organization_name = case when p_account_type = 'business' then nullif(trim(p_organization_name), '') end,
    community_id      = p_community_id,
    onboarded_at      = coalesce(onboarded_at, now())
  where user_id = uid;

  -- An administrator keeps their role whatever they choose here.
  if not is_admin then
    delete from user_roles where user_id = uid;
    insert into user_roles (user_id, role)
    values (uid, case when p_account_type = 'farmer' then 'farmer' else 'buyer' end);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports: the ticket, its first message and the inbox line together
-- ---------------------------------------------------------------------------

create or replace function public.create_own_ticket(
  p_category    text,
  p_title       text,
  p_body        text,
  p_about_kind  text,
  p_about_id    text,
  p_about_label text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := (select auth.uid())::text;
  t support_tickets;
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if exists (select 1 from account_profiles where user_id = uid and status <> 'active') then
    raise exception 'This account cannot send reports.' using errcode = '42501';
  end if;
  insert into support_tickets (user_id, category, title, about_kind, about_id, about_label)
  values (uid, p_category, trim(p_title), p_about_kind, p_about_id, p_about_label)
  returning * into t;
  insert into ticket_messages (ticket_id, author_id, "from", body)
  values (t.id, uid, 'reporter', coalesce(p_body, ''));
  insert into inbox_messages (user_id, kind, ticket_id, ticket_reference, ticket_title, status)
  values (uid, 'ticket_received', t.id, t.reference, t.title, 'open');
  return t.id;
end;
$$;

-- Refused on a closed ticket. Writing on one that was waiting on the reporter,
-- or resolved, puts it back in the team's queue (statusAfterReporterReply in
-- src/domain/support).
create or replace function public.reply_to_own_ticket(p_ticket_id text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid text := (select auth.uid())::text;
  t support_tickets;
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select * into t from support_tickets where id = p_ticket_id and user_id = uid for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if t.status = 'closed' then
    raise exception 'ticket_closed' using errcode = '22023';
  end if;
  insert into ticket_messages (ticket_id, author_id, "from", body, status_change)
  values (t.id, uid, 'reporter', trim(p_body),
          case when t.status in ('waiting_on_you', 'resolved') then 'open' end);
  update support_tickets set
    status      = case when t.status in ('waiting_on_you', 'resolved') then 'open' else t.status end,
    resolved_at = case when t.status in ('waiting_on_you', 'resolved') then null else t.resolved_at end,
    updated_at  = now()
  where id = t.id;
end;
$$;

revoke all on function public.complete_onboarding(text, text, text, text) from public, anon;
revoke all on function public.create_own_ticket(text, text, text, text, text, text) from public, anon;
revoke all on function public.reply_to_own_ticket(text, text) from public, anon;
grant execute on function public.complete_onboarding(text, text, text, text) to authenticated;
grant execute on function public.create_own_ticket(text, text, text, text, text, text) to authenticated;
grant execute on function public.reply_to_own_ticket(text, text) to authenticated;

-- The sign-up trigger and the guards are not for calling directly.
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Policies rewritten so auth.uid() and is_administrator() run once per query,
-- not once per row (Supabase advisor 0003_auth_rls_initplan). Same rules.
-- ---------------------------------------------------------------------------

drop policy account_profiles_own on account_profiles;
create policy account_profiles_own on account_profiles
  for all to authenticated
  using (user_id = (select auth.uid())::text or (select is_administrator()))
  with check (user_id = (select auth.uid())::text or (select is_administrator()));

drop policy support_tickets_own on support_tickets;
create policy support_tickets_own on support_tickets
  for all to authenticated
  using (user_id = (select auth.uid())::text or (select is_administrator()))
  with check (user_id = (select auth.uid())::text or (select is_administrator()));

drop policy ticket_messages_own on ticket_messages;
create policy ticket_messages_own on ticket_messages
  for all to authenticated
  using ((select is_administrator()) or exists (
    select 1 from support_tickets t where t.id = ticket_id and t.user_id = (select auth.uid())::text))
  with check (
    (select is_administrator())
    or ("from" = 'reporter' and author_id = (select auth.uid())::text
        and exists (select 1 from support_tickets t
                    where t.id = ticket_id and t.user_id = (select auth.uid())::text and t.status <> 'closed'))
  );

drop policy inbox_messages_read on inbox_messages;
create policy inbox_messages_read on inbox_messages
  for select to authenticated using (user_id = (select auth.uid())::text or (select is_administrator()));
drop policy inbox_messages_mark_read on inbox_messages;
create policy inbox_messages_mark_read on inbox_messages
  for update to authenticated
  using (user_id = (select auth.uid())::text) with check (user_id = (select auth.uid())::text);
drop policy inbox_messages_team_insert on inbox_messages;
create policy inbox_messages_team_insert on inbox_messages
  for insert to authenticated with check ((select is_administrator()));

drop policy institutions_own on institutions;
create policy institutions_own on institutions
  for all to authenticated
  using (owner_user_id = (select auth.uid())::text or (select is_administrator()))
  with check (owner_user_id = (select auth.uid())::text or (select is_administrator()));

drop policy institution_contacts_own on institution_contacts;
create policy institution_contacts_own on institution_contacts
  for all to authenticated
  using ((select is_administrator()) or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = (select auth.uid())::text))
  with check ((select is_administrator()) or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = (select auth.uid())::text));

drop policy institution_needs_own on institution_needs;
create policy institution_needs_own on institution_needs
  for all to authenticated
  using ((select is_administrator()) or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = (select auth.uid())::text))
  with check ((select is_administrator()) or exists (
    select 1 from institutions i where i.id = institution_id and i.owner_user_id = (select auth.uid())::text));
