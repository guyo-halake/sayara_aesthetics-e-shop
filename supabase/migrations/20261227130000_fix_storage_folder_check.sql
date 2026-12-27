-- The upload rules compared the store id with storage.foldername(name), but inside
-- the stores subquery "name" meant the store's name, not the file path, so every
-- product photo and logo upload was refused. objects.name is the file path.

drop policy if exists "Store members upload Sayara product images" on storage.objects;
create policy "Store members upload Sayara product images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members update Sayara product images" on storage.objects;
create policy "Store members update Sayara product images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  )
  with check (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members delete Sayara product images" on storage.objects;
create policy "Store members delete Sayara product images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'sayara-product-images'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members upload Sayara store assets" on storage.objects;
create policy "Store members upload Sayara store assets"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members update Sayara store assets" on storage.objects;
create policy "Store members update Sayara store assets"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  )
  with check (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  );

drop policy if exists "Store members delete Sayara store assets" on storage.objects;
create policy "Store members delete Sayara store assets"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'sayara-store-assets'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(objects.name))[1]
        and public.is_store_member(s.id)
    )
  );
