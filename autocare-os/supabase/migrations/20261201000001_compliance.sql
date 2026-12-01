-- GDPR: keep proof of the terms accepted at sign-up.
alter table public.profiles add column if not exists terms_accepted_at timestamptz;

create or replace function public.record_terms_acceptance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.raw_user_meta_data ->> 'terms_accepted_at') is not null then
    update public.profiles
       set terms_accepted_at = (new.raw_user_meta_data ->> 'terms_accepted_at')::timestamptz
     where id = new.id;
  end if;
  return new;
exception when others then
  return new;   -- never block a sign-up because of a malformed timestamp
end;
$$;
revoke execute on function public.record_terms_acceptance() from public, anon, authenticated;

-- Runs after on_auth_user_created (triggers fire in name order), once the profile exists.
create trigger on_auth_user_terms
  after insert on auth.users
  for each row execute function public.record_terms_acceptance();
