-- The guards on account_profiles and support_tickets stop a signed-in person
-- from pausing an account or changing a report's priority from the browser.
-- An administrator's change now runs on the server with the secret key
-- (role service_role), after the server has checked the administrator role on
-- record, and has no session for is_administrator() to read. So the server's
-- role is trusted here, as it already is by row level security. Browsers
-- (anon, authenticated) are guarded exactly as before.
create or replace function public.guard_self_service()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'service_role' or is_administrator() then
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
  -- Nested, not joined with AND: plpgsql does not short-circuit.
  if tg_table_name = 'support_tickets' then
    if new.priority is distinct from old.priority then
      raise exception 'Only an administrator can change a report''s priority.';
    end if;
  end if;
  return new;
end;
$$;
