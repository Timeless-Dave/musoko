-- Farm and listing photos.
--
-- One public bucket. Anyone can view a photo by its address, the way a farm's
-- public profile is viewed. Nobody but the server can add, replace, list or
-- delete: no policy on storage.objects grants anon or authenticated anything
-- on this bucket, so uploads only happen through the server, which re-encodes
-- every photo (dropping location metadata) and files it under the farm's id.
--
-- Only WebP, as the server writes it, and at most 3 MB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('farm-photos', 'farm-photos', true, 3145728, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
