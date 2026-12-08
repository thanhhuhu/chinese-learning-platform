-- Private bucket for user images and audio. Files live under "<user_id>/...".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'user-media', 'user-media', false, 10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/wav']
)
on conflict (id) do nothing;

create policy user_media_owner on storage.objects
  for all to authenticated
  using (bucket_id = 'user-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'user-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
