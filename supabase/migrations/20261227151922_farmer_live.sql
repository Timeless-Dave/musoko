-- The farmer's own farm and listings go live. They are written by the server
-- (secret key) after it has verified the person and run the app's rules, so
-- no new table privileges are granted to anon or authenticated here.

-- A street address is kept even before it is placed on the map. There is no
-- geocoder yet; with no point the public pin stays at the town centre (the
-- public_farms view already falls back to it).
alter table farm_private_locations alter column exact_point drop not null;

-- Only signed-in people's policies call this. Strangers have no use for it.
revoke execute on function public.is_administrator() from public, anon;
grant execute on function public.is_administrator() to authenticated;
