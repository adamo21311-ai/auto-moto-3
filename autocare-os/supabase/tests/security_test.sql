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
  ('00000000-0000-0000-0000-00000000000b', 'bob@garage.test',  '{"full_name":"Bob","organization_name":"Garage B","account_type":"garage","locale":"en","terms_accepted_at":"2026-12-01T10:00:00Z"}'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@fleet.test', '{"full_name":"Carol"}');

select pg_temp.check((select count(*) = 3 from public.profiles), 'profiles created for every signup');
select pg_temp.check((select count(*) = 2 from public.organizations), 'organizations created only when the signup asked for one');
select pg_temp.check((select terms_accepted_at = '2026-12-01T10:00:00Z' from public.profiles where email = 'bob@garage.test'), 'terms acceptance date stored at sign-up');
select pg_temp.check((select terms_accepted_at is null from public.profiles where email = 'carol@fleet.test'), 'no acceptance date is invented when none was given');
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

-- ---------------------------------------------------------------- phases 2-5: feature gating, QR codes, notifications, insights
reset role;
update public.subscriptions set plan_id = 'starter', status = 'active', current_period_end = now() + interval '30 days' where organization_id = (select org_a from ids);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$insert into public.qr_codes (organization_id, vehicle_id) select org_a, (select id from public.vehicles where plate = 'AB-123-CD') from ids$$, 'FEATURE_NOT_IN_PLAN', 'Starter cannot create QR codes');
select pg_temp.expect_error($$insert into public.drivers (organization_id, full_name) select org_a, 'Driver' from ids$$, 'FEATURE_NOT_IN_PLAN', 'Starter cannot manage drivers');
select pg_temp.expect_error($$insert into public.scan_history (organization_id, user_id) select org_a, auth.uid() from ids$$, 'FEATURE_NOT_IN_PLAN', 'Starter cannot use AutoScan');
select pg_temp.expect_error($$insert into public.ai_reports (organization_id, kind, facts, content, provider, created_by) select org_a, 'expense_analysis', '{}', '{}', 'x', auth.uid() from ids$$, 'FEATURE_NOT_IN_PLAN', 'Starter cannot store AI analyses');
reset role;
update public.subscriptions set plan_id = 'business' where organization_id = (select org_a from ids);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.qr_codes (organization_id, vehicle_id, token) select org_a, (select id from public.vehicles where plate = 'AB-123-CD'), 'tok-qr-alice-0123456789' from ids;
insert into public.drivers (organization_id, full_name) select org_a, 'Dora Driver' from ids;
select pg_temp.check(true, 'Business plan can create QR codes and drivers');

-- anonymous driver interface
select pg_temp.as_user(null);
select pg_temp.check((select plate = 'AB-123-CD' and active from public.qr_public_info('tok-qr-alice-0123456789')), 'anonymous QR page sees only plate/make/model');
select pg_temp.check((select count(*) = 0 from public.qr_public_info('wrong-token')), 'unknown QR token reveals nothing');
select pg_temp.check(public.submit_vehicle_report('tok-qr-alice-0123456789', 'mileage', null, 46000, 'Dora', null, '{}') is not null, 'driver can report mileage without an account');
select pg_temp.expect_error($$select public.submit_vehicle_report('tok-qr-alice-0123456789', 'mileage', null, null, null, null, '{}')$$, 'MILEAGE_REQUIRED', 'mileage report needs a value');
select pg_temp.expect_error($$select public.submit_vehicle_report('tok-qr-alice-0123456789', 'problem', 'x', null, null, null, array['other-org/reports/x/p.jpg'])$$, 'INVALID_REPORT', 'report photos must live under the QR folder');
select pg_temp.expect_error($$select public.submit_vehicle_report('nope', 'problem', 'x', null, null, null, '{}')$$, 'QR_INVALID', 'invalid token refused');
select pg_temp.check((select count(*) = 0 from public.vehicle_reports), 'anonymous cannot read reports');
select pg_temp.expect_error($$insert into public.vehicle_reports (organization_id, vehicle_id, kind) select org_a, (select id from public.vehicles limit 1), 'problem' from ids$$, 'row-level security', 'anonymous cannot insert reports directly');
select pg_temp.check(public.report_upload_allowed((select org_a from ids) || '/reports/tok-qr-alice-0123456789/p.jpg'), 'photo upload allowed in the QR folder');
select pg_temp.check(not public.report_upload_allowed((select org_a from ids) || '/vehicle/p.jpg'), 'photo upload refused elsewhere');
select pg_temp.expect_error($$select public.generate_scheduled_notifications()$$, 'permission denied', 'anonymous cannot run the notification job');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select mileage = 46000 from public.vehicles where plate = 'AB-123-CD'), 'reported mileage moves the odometer forward');
select pg_temp.check((select count(*) = 1 from public.notifications where type = 'driver_report'), 'managers are notified of driver reports');
reset role;
select public.submit_vehicle_report('tok-qr-alice-0123456789', 'mileage', null, 1000, null, null, '{}');
select pg_temp.check((select mileage = 46000 from public.vehicles where plate = 'AB-123-CD'), 'a lower reported mileage never rolls the odometer back');
insert into public.vehicle_reports (organization_id, vehicle_id, qr_code_id, kind)
  select organization_id, vehicle_id, id, 'problem' from public.qr_codes, generate_series(1, 18) where token = 'tok-qr-alice-0123456789';
select pg_temp.expect_error($$select public.submit_vehicle_report('tok-qr-alice-0123456789', 'problem', 'spam', null, null, null, '{}')$$, 'RATE_LIMITED', 'QR reports are rate limited');
update public.qr_codes set active = false where token = 'tok-qr-alice-0123456789';
select pg_temp.check((select not active from public.qr_public_info('tok-qr-alice-0123456789')), 'disabled QR code is reported inactive');

-- scheduled notifications are idempotent
select public.generate_scheduled_notifications();
create temp table n1 as select count(*) c from public.notifications;
select public.generate_scheduled_notifications();
select pg_temp.check((select count(*) from public.notifications) = (select c from n1), 'scheduled notifications are de-duplicated');
select pg_temp.check((select count(*) >= 1 from public.notifications where type in ('maintenance_due', 'inspection_due')), 'due dates create notifications');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) = 0 from public.notifications), 'notifications never leak to other organizations');
select pg_temp.check((select (public.expense_insights((select org_a from ids)) -> 'months') = '[]'::jsonb), 'expense insights respect RLS');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select jsonb_array_length(public.expense_insights((select org_a from ids)) -> 'months') >= 1), 'expense insights computed for members');
select pg_temp.expect_error($$select * from public.stripe_events$$, 'permission denied', 'clients cannot read Stripe events');
select public.mark_notifications_read((select org_a from ids));
select pg_temp.check((select count(*) = 0 from public.notifications where read_at is null), 'members can mark notifications read');

-- ---------------------------------------------------------------- driver role
reset role;
insert into auth.users (id, email, raw_user_meta_data) values ('00000000-0000-0000-0000-00000000000e', 'dave@fleet.test', '{"full_name":"Dave"}');
insert into public.organization_members (organization_id, user_id, role) select org_a, '00000000-0000-0000-0000-00000000000e', 'driver' from ids;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.drivers (organization_id, full_name, user_id) select org_a, 'Dave', '00000000-0000-0000-0000-00000000000e' from ids;
insert into public.vehicles (organization_id, plate, brand, model) select org_a, 'ZZ-999-ZZ', 'Peugeot', '208' from ids;
update public.vehicles set driver_id = (select id from public.drivers where full_name = 'Dave') where plate = 'AB-123-CD';
insert into public.expenses (organization_id, vehicle_id, category, amount, spent_at) select organization_id, id, 'fuel', 80, current_date from public.vehicles where plate = 'AB-123-CD';
insert into public.vehicle_documents (organization_id, vehicle_id, type, title, file_path)
  select organization_id, id, 'insurance'::public.document_type, 'Assurance', organization_id || '/documents/a.pdf' from public.vehicles where plate = 'AB-123-CD'
  union all select organization_id, id, 'invoice'::public.document_type, 'Facture', organization_id || '/documents/b.pdf' from public.vehicles where plate = 'AB-123-CD';
select pg_temp.check((select count(*) = 0 from public.notifications where type = 'expense_added'), 'the author of an expense is not notified of their own entry');
reset role;
select pg_temp.check((select count(*) >= 1 and bool_and(user_id <> '00000000-0000-0000-0000-00000000000a') from public.notifications where type = 'expense_added'), 'adding an expense notifies the other managers');
select pg_temp.check((select count(*) = 0 from public.notifications n join public.organization_members m on m.user_id = n.user_id and m.organization_id = n.organization_id where n.type = 'expense_added' and m.role in ('viewer', 'driver')), 'viewers and drivers do not get expense notifications');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.check((select count(*) = 1 from public.vehicles), 'a driver sees only the vehicles assigned to them');
select pg_temp.check((select count(*) = 0 from public.expenses), 'a driver never sees expenses');
select pg_temp.check((select count(*) = 0 from public.qr_codes), 'a driver never sees QR codes');
select pg_temp.check((select count(*) = 0 from public.audit_logs), 'a driver never sees the audit log');
select pg_temp.check((select count(*) = 0 from public.ai_reports), 'a driver never sees AI reports');
select pg_temp.check((select count(*) = 0 from public.scan_history), 'a driver never sees scans');
select pg_temp.check((select count(*) = 1 from public.drivers), 'a driver sees only their own driver profile');
select pg_temp.check((select count(*) = 1 from public.organization_members), 'a driver sees only their own membership');
select pg_temp.check((select count(*) = 1 and bool_and(type = 'insurance') from public.vehicle_documents), 'a driver sees insurance/registration/inspection papers only, not invoices');
select pg_temp.expect_error($$insert into public.vehicles (organization_id, plate) select org_a, 'DR-111-VR' from ids$$, 'row-level security', 'a driver cannot add vehicles');
with u as (update public.vehicles set brand = 'x' returning 1) select pg_temp.check((select count(*) = 0 from u), 'a driver cannot edit vehicles');
select pg_temp.check(public.submit_driver_report((select id from public.vehicles where plate = 'AB-123-CD'), 'mileage', null, 47000, '{}') is not null, 'a driver reports on their vehicle');
select pg_temp.check((select mileage = 47000 from public.vehicles where plate = 'AB-123-CD'), 'driver mileage report updates the odometer');
reset role;
create temp table other_vehicle as select id from public.vehicles where plate = 'ZZ-999-ZZ';
grant select on other_vehicle to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000e');
select pg_temp.expect_error($$select public.submit_driver_report((select id from other_vehicle), 'problem', 'x', null, '{}')$$, 'NOT_ALLOWED', 'a driver cannot report on a vehicle not assigned to them');
select pg_temp.expect_error($$select public.submit_driver_report((select id from public.vehicles where plate = 'AB-123-CD'), 'problem', '', null, '{}')$$, 'DESCRIPTION_REQUIRED', 'a problem report needs a description');
select pg_temp.expect_error($$select public.submit_driver_report((select id from public.vehicles where plate = 'AB-123-CD'), 'problem', 'x', null, array['elsewhere/p.jpg'])$$, 'INVALID_REPORT', 'driver photos must be in the driver report folder');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check((select count(*) >= 1 from public.notifications where type = 'driver_report'), 'managers are notified of driver app reports');
select pg_temp.check((select count(*) = 1 from public.organization_members where role = 'driver'), 'staff see driver memberships');

-- ---------------------------------------------------------------- platform tables
select pg_temp.check((select count(*) = 0 from public.platform_admins), 'platform admin list is not readable');
select pg_temp.check((select count(*) = 0 from public.error_logs), 'error log is not readable by customers');
insert into public.usage_events (organization_id, user_id, feature) select org_a, '00000000-0000-0000-0000-00000000000a', 'ai_question' from ids;
select pg_temp.check((select count(*) = 0 from public.usage_events), 'usage events can be written but not read by customers');
select pg_temp.expect_error($$insert into public.usage_events (organization_id, user_id, feature) select org_b, '00000000-0000-0000-0000-00000000000a', 'ai_question' from ids$$, 'row-level security', 'usage cannot be logged against another organization');
select pg_temp.check(not public.is_platform_admin(), 'a customer is not a platform admin');
reset role;
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-00000000000c');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.check(public.is_platform_admin(), 'a listed account is a platform admin');

-- ---------------------------------------------------------------- support requests
select pg_temp.as_user(null);
select pg_temp.check(public.create_support_ticket('visitor@example.com', 'Visitor', 'question', 'Hello', 'A question', null) is not null, 'a visitor can send a support request');
select pg_temp.expect_error($$select public.create_support_ticket('not-an-email', null, 'question', 'Hi', 'x', null)$$, '', 'an invalid e-mail is refused');
select pg_temp.check((select count(*) = 0 from public.support_tickets), 'a visitor cannot read support requests');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.create_support_ticket('alice@fleet.test', 'Alice', 'bug', 'Bug', 'Something broke', (select org_a from ids));
select pg_temp.check((select count(*) = 1 from public.support_tickets), 'a user sees only their own support requests');
reset role;
select pg_temp.as_user(null);
select public.create_support_ticket('flood@example.com', null, 'other', 's', 'm', null) from generate_series(1, 5);
select pg_temp.expect_error($$select public.create_support_ticket('flood@example.com', null, 'other', 's', 'm', null)$$, 'RATE_LIMITED', 'support requests are rate limited per e-mail');

-- ---------------------------------------------------------------- suspension
reset role;
select pg_temp.as_user(null);
reset role;
update public.organizations set disabled_at = now(), disabled_reason = 'test' where id = (select org_a from ids);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$insert into public.vehicles (organization_id, plate) select org_a, 'SU-123-SP' from ids$$, 'SUBSCRIPTION_INACTIVE', 'a suspended company cannot add vehicles');
with u as (update public.vehicles set brand = 'x' returning 1) select pg_temp.check((select count(*) = 0 from u), 'a suspended company cannot edit vehicles');
select pg_temp.check((select count(*) >= 1 from public.vehicles), 'a suspended company can still read its data');
select pg_temp.expect_error($$update public.organizations set disabled_at = null where id = (select org_a from ids)$$, 'NOT_ALLOWED', 'a customer cannot lift their own suspension');
reset role;
select pg_temp.as_user(null);
reset role;
update public.organizations set disabled_at = null, disabled_reason = null where id = (select org_a from ids);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.vehicles (organization_id, plate) select org_a, 'SU-123-SP' from ids;
select pg_temp.check((select count(*) = 1 from public.vehicles where plate = 'SU-123-SP'), 'writes work again after reactivation');

-- ---------------------------------------------------------------- organization deletion
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
delete from public.organizations where id = (select org_b from ids);
reset role;
select pg_temp.check((select count(*) = 0 from public.organization_members where organization_id = (select org_b from ids)), 'owner can delete their organization (cascade)');

\echo ALL SECURITY TESTS PASSED
