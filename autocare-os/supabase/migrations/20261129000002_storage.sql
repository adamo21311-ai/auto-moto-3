-- Private storage buckets. Object paths always start with the organization id:
--   vehicle-photos/<organization_id>/<vehicle_id>/<file>
--   documents/<organization_id>/<vehicle_id|general>/<file>
-- Files are never public: the app serves them through short-lived signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('vehicle-photos', 'vehicle-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('documents', 'documents', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.storage_object_org(p_name text)
returns uuid language plpgsql immutable as $$
begin
  return (storage.foldername(p_name))[1]::uuid;
exception when others then
  return null;
end;
$$;

create policy "org members read files" on storage.objects for select to authenticated
  using (bucket_id in ('vehicle-photos', 'documents') and public.is_org_member(public.storage_object_org(name)));

create policy "fleet writers upload files" on storage.objects for insert to authenticated
  with check (bucket_id in ('vehicle-photos', 'documents') and public.can_write_fleet(public.storage_object_org(name)));

create policy "fleet writers update files" on storage.objects for update to authenticated
  using (bucket_id in ('vehicle-photos', 'documents') and public.can_write_fleet(public.storage_object_org(name)))
  with check (bucket_id in ('vehicle-photos', 'documents') and public.can_write_fleet(public.storage_object_org(name)));

create policy "fleet writers delete files" on storage.objects for delete to authenticated
  using (bucket_id in ('vehicle-photos', 'documents') and public.can_write_fleet(public.storage_object_org(name)));
