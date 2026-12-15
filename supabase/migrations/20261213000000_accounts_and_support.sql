-- Accounts, reports (support tickets) and the inbox.
--
-- STATUS: written without a database. NOT run, NOT tested against Supabase or
-- any Postgres. Treat every statement as unverified until it has been applied
-- to a scratch project.
--
-- Mirrors src/domain/types.ts: AccountProfile, SupportTicket, TicketMessage,
-- InboxMessage. The local adapter's `user_credentials` table has no live
-- counterpart: Supabase Auth (auth.users) holds emails and password hashes.
--
-- Access shape:
--   * A person reads and writes only their own account_profiles row, their own
--     tickets and messages, and their own inbox. They cannot change their own
--     status, nor write a team message.
--   * Administrators (a row in user_roles with role 'administrator') read and
--     write all of it.
--   * Nothing here is reachable by anon.

-- Link users to Supabase Auth: a users row per auth user, same id as text.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into users (id, display_name)
  values (new.id::text, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  insert into user_roles (user_id, role) values (new.id::text, 'buyer') on conflict do nothing;
  insert into account_profiles (user_id) values (new.id::text) on conflict do nothing;
  insert into inbox_messages (id, user_id, kind) values (gen_random_uuid()::text, new.id::text, 'welcome');
  return new;
end;
$$;

create or replace function public.is_administrator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from user_roles where user_id = auth.uid()::text and role = 'administrator');
$$;

create table account_profiles (
  user_id            text primary key references users (id) on delete cascade,
  account_type       text check (account_type in ('individual', 'business', 'farmer', 'administrator')),
  business_kind      text check (business_kind in ('school', 'hospital', 'restaurant', 'university', 'food_pantry', 'other')),
  organization_name  text check (char_length(organization_name) <= 120),
  community_id       text references communities (id),
  status             text not null default 'active' check (status in ('active', 'suspended', 'removed')),
  status_reason      text check (char_length(status_reason) <= 400),
  status_changed_at  timestamptz,
  onboarded_at       timestamptz,
  created_at         timestamptz not null default now(),
  check (account_type <> 'business' or (business_kind is not null and organization_name is not null))
);

create sequence support_ticket_reference_seq start 1001;

create table support_tickets (
  id          text primary key default gen_random_uuid()::text,
  reference   text not null unique default 'MSK-' || nextval('support_ticket_reference_seq'),
  user_id     text not null references users (id) on delete cascade,
  category    text not null check (category in ('listing', 'farmer', 'buyer', 'inquiry', 'account', 'website', 'other')),
  title       text not null check (char_length(title) between 3 and 120),
  status      text not null default 'open' check (status in ('open', 'in_progress', 'waiting_on_you', 'resolved', 'closed')),
  priority    text not null default 'normal' check (priority in ('normal', 'urgent')),
  about_kind  text check (about_kind in ('farm', 'product', 'market', 'pickup_location')),
  about_id    text,
  about_label text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create index support_tickets_user_idx on support_tickets (user_id);
create index support_tickets_queue_idx on support_tickets (status, priority, updated_at);

create table ticket_messages (
  id            text primary key default gen_random_uuid()::text,
  ticket_id     text not null references support_tickets (id) on delete cascade,
  author_id     text not null references users (id),
  "from"        text not null check ("from" in ('reporter', 'musoko')),
  body          text not null default '' check (char_length(body) <= 4000),
  status_change text check (status_change in ('open', 'in_progress', 'waiting_on_you', 'resolved', 'closed')),
  created_at    timestamptz not null default now()
);
create index ticket_messages_ticket_idx on ticket_messages (ticket_id, created_at);

create table inbox_messages (
  id               text primary key default gen_random_uuid()::text,
  user_id          text not null references users (id) on delete cascade,
  kind             text not null check (kind in ('welcome', 'ticket_received', 'ticket_reply', 'ticket_status', 'account_status')),
  ticket_id        text references support_tickets (id) on delete cascade,
  ticket_reference text,
  ticket_title     text,
  status           text,
  excerpt          text,
  created_at       timestamptz not null default now(),
  read_at          timestamptz
);
create index inbox_messages_user_idx on inbox_messages (user_id, created_at desc);

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table account_profiles enable row level security;
alter table support_tickets  enable row level security;
alter table ticket_messages  enable row level security;
alter table inbox_messages   enable row level security;

revoke all on account_profiles, support_tickets, ticket_messages, inbox_messages from anon;
grant select, insert, update on account_profiles, support_tickets, ticket_messages, inbox_messages to authenticated;

-- Own rows. Status columns are changed by administrators only (see the trigger below).
create policy account_profiles_own on account_profiles
  for all to authenticated
  using (user_id = auth.uid()::text or is_administrator())
  with check (user_id = auth.uid()::text or is_administrator());

create policy support_tickets_own on support_tickets
  for all to authenticated
  using (user_id = auth.uid()::text or is_administrator())
  with check (user_id = auth.uid()::text or is_administrator());

create policy ticket_messages_own on ticket_messages
  for all to authenticated
  using (is_administrator() or exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = auth.uid()::text))
  with check (
    is_administrator()
    or ("from" = 'reporter' and author_id = auth.uid()::text
        and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = auth.uid()::text and t.status <> 'closed'))
  );

-- A person reads their inbox and marks lines read; only administrators (and
-- the definer functions) add lines.
create policy inbox_messages_read on inbox_messages
  for select to authenticated using (user_id = auth.uid()::text or is_administrator());
create policy inbox_messages_mark_read on inbox_messages
  for update to authenticated using (user_id = auth.uid()::text) with check (user_id = auth.uid()::text);
create policy inbox_messages_team_insert on inbox_messages
  for insert to authenticated with check (is_administrator());

-- A person cannot lift their own suspension, or set a ticket's priority.
create or replace function public.guard_self_service()
returns trigger
language plpgsql
as $$
begin
  if is_administrator() then
    return new;
  end if;
  if tg_table_name = 'account_profiles' and
     (new.status is distinct from old.status or new.status_reason is distinct from old.status_reason) then
    raise exception 'Only an administrator can change an account''s status.';
  end if;
  if tg_table_name = 'support_tickets' and new.priority is distinct from old.priority then
    raise exception 'Only an administrator can change a report''s priority.';
  end if;
  return new;
end;
$$;

create trigger account_profiles_guard before update on account_profiles
  for each row execute function public.guard_self_service();
create trigger support_tickets_guard before update on support_tickets
  for each row execute function public.guard_self_service();

-- A suspended or removed account is refused by the app on every call. In live
-- mode the auth adapter also checks account_profiles.status after sign-in and
-- signs the person out if it is not 'active'.
