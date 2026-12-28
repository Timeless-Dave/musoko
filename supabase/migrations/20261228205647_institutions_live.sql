-- Institutional buyers on the live service.
--
-- An organisation registers without an account and edits its profile from a
-- private link, as in the demo. Only a SHA-256 hash of the link's token is
-- stored, so the table never holds a working link. Every read and write runs
-- on the server with the secret key; public_institutions lists its columns and
-- does not carry the hash.
alter table institutions add column edit_token_hash text unique;
