-- Security & business-rule tests. Run with: npm run test:db  (see scripts/test-db.sh)
-- Each check raises an exception on failure, so the run stops at the first broken rule.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned
set client_min_messages = warning;

create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), false);
  if p_uid is null then execute 'set role anon'; else execute 'set role authenticated'; end if;
end $$;

create or replace function pg_temp.check(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_msg; end if;
  raise notice 'ok  %', p_msg;
end $$;

-- expects the given SQL to fail with an error message containing p_expected
create or replace function pg_temp.expect_error(p_sql text, p_expected text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_expected in sqlerrm) > 0 then
      raise notice 'ok  % (%)', p_msg, sqlerrm;
      return;
    end if;
    raise exception 'FAILED: % — unexpected error: %', p_msg, sqlerrm;
  end;
  raise exception 'FAILED: % — statement succeeded', p_msg;
end $$;

set client_min_messages = notice;

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@fleet.test', '{"full_name":"Alice","organization_name":"Fleet A","account_type":"fleet","locale":"fr"}'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@garage.test',  '{"full_name":"Bob","organization_name":"Garage B","account_type":"garage","locale":"en"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@fleet.test', '{"full_name":"Carol"}');

select pg_temp.check((select count(*) = 3 from public.profiles), 'profiles created for every signup');
select pg_temp.check((select count(*) = 2 from public.organizations), 'organizations created only when the signup asked for one');
select pg_temp.check((select bool_and(status = 'trialing' and plan_id = 'pro' and trial_ends_at > now() + interval '13 days') from public.subscriptions), 'trial subscription created with configured plan and length');

create temp table ids as
  select (select id from public.organizations where name = 'Fleet A') as org_a,
         (select id from public.organizations where name = 'Garage B') as org_b;
grant select on ids to anon, authenticated;

-- ---------------------------------------------------------------- isolation
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) = 1 from public.organizations), 'alice sees only her organization');
insert into public.vehicles (organization_id, plate, brand, model, mileage) select org_a, 'AB-123-CD', 'Renault', 'Clio', 42000 from ids;
select pg_temp.check((select count(*) = 1 from public.vehicles), 'alice creates a vehicle');
select pg_temp.expect_error($$insert into public.vehicles (organization_id, plate) select org_a, 'ab 123 cd' from ids$$, 'duplicate key', 'same plate (normalized) cannot be registered twice in an org');
select pg_temp.expect_error($$insert into public.vehicles (organization_id, plate) select org_b, 'XX-000-XX' from ids$$, 'row-level security', 'alice cannot insert into another organization');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) = 0 from public.vehicles), 'bob cannot see alice''s vehicles');
select pg_temp.check((select count(*) = 0 from public.audit_logs), 'bob cannot see alice''s audit log');
with u as (update public.vehicles set brand = 'hacked' returning 1) select pg_temp.check((select count(*) = 0 from u), 'bob cannot update alice''s vehicles');
with d as (delete from public.vehicles returning 1) select pg_temp.check((select count(*) = 0 from d), 'bob cannot delete alice''s vehicles');
select pg_temp.check((select count(*) = 0 from public.dashboard_summary((select org_a from ids)) s where (s ->> 'vehicles_total')::int > 0), 'dashboard RPC respects RLS for outsiders');
select pg_temp.expect_error($$select public.accept_invitation('nope')$$, 'INVITATION_NOT_FOUND', 'unknown invitation token rejected');

select pg_temp.as_user(null);
select pg_temp.check((select count(*) = 0 from public.vehicles), 'anonymous sees no vehicles');
select pg_temp.check((select count(*) = 0 from public.organizations), 'anonymous sees no organizations');
select pg_temp.check((select count(*) = 3 from public.plans), 'anonymous can read public plans');
select pg_temp.expect_error($$select * from public.app_config$$, 'permission denied', 'anonymous cannot read app config');

-- ---------------------------------------------------------------- immutability & subscriptions
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$update public.vehicles set organization_id = (select org_b from ids)$$, 'ORGANIZATION_IMMUTABLE', 'a vehicle cannot be moved to another organization');
select pg_temp.expect_error($$update public.subscriptions set plan_id = 'business', status = 'active'$$, 'permission denied', 'clients cannot change their own subscription');
select pg_temp.expect_error($$update public.plans set vehicle_limit = 9999$$, 'permission denied', 'clients cannot change plan limits');
select pg_temp.expect_error($$insert into public.organization_members (organization_id, user_id, role) select org_b, auth.uid(), 'owner' from ids$$, 'row-level security', 'cannot self-join another organization');

-- ---------------------------------------------------------------- vehicle quota (server side)
reset role;
update public.subscriptions set plan_id = 'starter' where organization_id = (select org_a from ids);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.vehicles (organization_id, plate) select org_a, 'Q-' || g from ids, generate_series(1, 4) g;
select pg_temp.check((select count(*) = 5 from public.vehicles where archived_at is null), 'starter org filled to its 5 vehicle limit');
select pg_temp.expect_error($$insert into public.vehicles (organization_id, plate) select org_a, 'Q-6' from ids$$, 'VEHICLE_QUOTA_EXCEEDED', '6th vehicle refused on Starter');
update public.vehicles set archived_at = now(), status = 'archived' where plate = 'Q-1';
insert into public.vehicles (organization_id, plate) select org_a, 'Q-6' from ids;
select pg_temp.check(true, 'archiving frees a slot');
select pg_temp.expect_error($$update public.vehicles set archived_at = null, status = 'active' where plate = 'Q-1'$$, 'VEHICLE_QUOTA_EXCEEDED', 'un-archiving is also subject to the quota');

reset role;
update public.subscriptions set plan_id = 'pro', trial_ends_at = now() - interval '1 day' where organization_id = (select org_a from ids);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$insert into public.vehicles (organization_id, plate) select org_a, 'Q-7' from ids$$, 'SUBSCRIPTION_INACTIVE', 'expired trial blocks new vehicles');
select pg_temp.check((select count(*) = 6 from public.vehicles), 'expired trial keeps read access');
select pg_temp.check(not public.org_has_feature((select org_a from ids), 'autoscan'), 'expired trial disables paid features');
reset role;
update public.subscriptions set status = 'active', current_period_end = now() + interval '30 days' where organization_id = (select org_a from ids);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(public.org_has_feature((select org_a from ids), 'autoscan'), 'active Pro has AutoScan');
select pg_temp.check(not public.org_has_feature((select org_a from ids), 'exports'), 'Pro does not have Business exports');

-- ---------------------------------------------------------------- invitations & roles
insert into public.organization_invitations (organization_id, email, role, token_hash, invited_by)
  select org_a, 'carol@fleet.test', 'viewer', encode(extensions.digest('tok-carol', 'sha256'), 'hex'), auth.uid() from ids;
insert into public.organization_invitations (organization_id, email, role, token_hash, invited_by)
  select org_a, 'someone@else.test', 'manager', encode(extensions.digest('tok-other', 'sha256'), 'hex'), auth.uid() from ids;

select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select organization_name = 'Fleet A' and role = 'viewer' from public.invitation_preview('tok-carol')), 'invitation preview works');
select pg_temp.check((select count(*) = 0 from public.organization_invitations), 'non-admins cannot list invitations (token hashes)');
select pg_temp.expect_error($$select public.accept_invitation('tok-other')$$, 'INVITATION_EMAIL_MISMATCH', 'invitation bound to its email address');
select public.accept_invitation('tok-carol');
select pg_temp.check((select count(*) = 6 from public.vehicles), 'invited viewer sees the fleet');
select pg_temp.expect_error($$select public.accept_invitation('tok-carol')$$, 'INVITATION_ALREADY_USED', 'invitation is single-use');
select pg_temp.expect_error($$insert into public.vehicles (organization_id, plate) select org_a, 'V-1' from ids$$, 'row-level security', 'viewer cannot create vehicles');
with u as (update public.vehicles set brand = 'x' returning 1) select pg_temp.check((select count(*) = 0 from u), 'viewer cannot edit vehicles');
with u as (update public.organization_members set role = 'admin' where user_id = auth.uid() returning 1) select pg_temp.check((select count(*) = 0 from u), 'viewer cannot promote themself');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.organization_members set role = 'admin' where user_id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
with u as (update public.organization_members set role = 'viewer' where user_id = '00000000-0000-0000-0000-00000000000a' returning 1)
  select pg_temp.check((select count(*) = 0 from u), 'an admin cannot demote the owner');
select pg_temp.expect_error($$update public.organization_members set role = 'owner' where user_id = auth.uid()$$, 'row-level security', 'an admin cannot make themself owner');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$delete from public.organization_members where user_id = auth.uid()$$, 'LAST_OWNER', 'the last owner cannot leave');
reset role;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000d', 'dan@fleet.test');
select pg_temp.expect_error($$insert into public.organization_members (organization_id, user_id, role) select org_a, '00000000-0000-0000-0000-00000000000d', 'manager' from ids$$, 'MANAGER_QUOTA_EXCEEDED', 'Pro plan: a 3rd manager seat is refused (owner + admin already)');
insert into public.organization_members (organization_id, user_id, role) select org_a, '00000000-0000-0000-0000-00000000000d', 'viewer' from ids;
select pg_temp.check(true, 'viewer seats do not count as manager seats');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

-- ---------------------------------------------------------------- maintenance → expenses, dashboard
insert into public.maintenance_records (organization_id, vehicle_id, kind, title, performed_at, mileage, cost, next_due_date)
  select org_a, (select id from public.vehicles where plate = 'AB-123-CD'), 'oil_change', 'Vidange', current_date, 45000, 189.90, current_date + 10 from ids;
insert into public.maintenance_records (organization_id, vehicle_id, kind, performed_at, cost, next_due_date)
  select org_a, (select id from public.vehicles where plate = 'AB-123-CD'), 'technical_inspection', current_date - 700, 78, current_date - 2 from ids;
select pg_temp.check((select count(*) = 2 and sum(amount) = 267.90 from public.expenses), 'maintenance cost mirrored into expenses');
select pg_temp.check((select mileage = 45000 from public.vehicles where plate = 'AB-123-CD'), 'odometer bumped by maintenance mileage');
update public.maintenance_records set cost = 200 where kind = 'oil_change';
select pg_temp.check((select sum(amount) = 278 from public.expenses), 'expense follows maintenance cost edits');
select pg_temp.check((select (s ->> 'maintenance_upcoming')::int = 1 and (s ->> 'inspections_upcoming')::int = 1 and (s ->> 'vehicles_total')::int = 5
                        and (s ->> 'maintenance_cost_total')::numeric = 278 from public.dashboard_summary((select org_a from ids)) s), 'dashboard summary computed');
select pg_temp.check((select severity = 'urgent' and kind = 'inspection' from public.dashboard_alerts((select org_a from ids)) limit 1), 'overdue inspection is the first, urgent alert');
select pg_temp.check((select count(*) = 1 from public.cost_per_vehicle((select org_a from ids))), 'cost per vehicle');
select pg_temp.check((select count(*) >= 1 from public.monthly_expenses((select org_a from ids))), 'monthly expenses');
select pg_temp.check((select count(*) > 0 from public.audit_logs where entity = 'vehicles' and action = 'insert'), 'audit log written');
select pg_temp.check((select actor_id = auth.uid() from public.audit_logs where entity = 'maintenance_records' order by id desc limit 1), 'audit log records the actor');

-- ---------------------------------------------------------------- storage
reset role;
insert into storage.objects (bucket_id, name) select 'documents', org_a || '/general/insurance.pdf' from ids;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) = 0 from storage.objects), 'bob cannot see alice''s files');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) select 'documents', org_a || '/x.pdf' from ids$$, 'row-level security', 'bob cannot upload into alice''s folder');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values ('documents', 'not-a-uuid/x.pdf')$$, 'row-level security', 'paths outside an org folder are refused');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) = 1 from storage.objects), 'alice reads her files');

-- ---------------------------------------------------------------- organization deletion
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
delete from public.organizations where id = (select org_b from ids);
reset role;
select pg_temp.check((select count(*) = 0 from public.organization_members where organization_id = (select org_b from ids)), 'owner can delete their organization (cascade)');

\echo ALL SECURITY TESTS PASSED
