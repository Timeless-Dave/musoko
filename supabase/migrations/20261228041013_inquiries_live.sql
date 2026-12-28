-- Buyer inquiries on the live service.
--
-- Every inquiry read and write runs on the server with the secret key, after
-- the checks in src/data/adapters/supabase/server. Buyers are not signed in: the
-- inquiry's status token is their only key.

-- One row per inquiry sent, for the hourly limit. The key is a keyed hash of
-- the sender's network address, made on the server; the address itself is never
-- stored. Rows older than a day are deleted as new ones arrive. Private: row
-- level security is on and there is no policy.
create table inquiry_attempts (
  key_hash text not null,
  at       timestamptz not null default now()
);
create index inquiry_attempts_key_at_idx on inquiry_attempts (key_hash, at);
alter table inquiry_attempts enable row level security;
revoke all on inquiry_attempts from anon, authenticated;
