-- AutoCare OS — phases 2 to 5: AutoScan, maintenance, expenses, documents, QR codes, notifications, AI, Stripe.

-- ---------------------------------------------------------------------------
-- Feature gating by plan (enforced in the database)
-- ---------------------------------------------------------------------------
create or replace function public.require_feature()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_feature text := tg_argv[0];
begin
  if not public.org_has_feature(new.organization_id, v_feature) then
    raise exception 'FEATURE_NOT_IN_PLAN' using errcode = 'P0001', detail = v_feature;
  end if;
  return new;
end;
$$;

create trigger drivers_feature before insert on public.drivers for each row execute function public.require_feature('drivers');
create trigger qr_codes_feature before insert on public.qr_codes for each row execute function public.require_feature('qr_codes');
create trigger scan_history_feature before insert on public.scan_history for each row execute function public.require_feature('autoscan');

-- Writes on fleet data need a live subscription (read access always stays).
create or replace function public.require_active_subscription()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.org_subscription_active(new.organization_id) then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['maintenance_records','expenses','vehicle_documents','drivers']
  loop
    execute format('create trigger %I_active_sub before insert on public.%I for each row execute function public.require_active_subscription()', t, t);
  end loop;
end $$;

-- AutoScan keeps the lookup result so the record can be pre-filled without a second paid API call.
alter table public.scan_history add column if not exists lookup_data jsonb;

-- ---------------------------------------------------------------------------
-- Profiles: e-mail notification preference
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists email_notifications boolean not null default true;

-- ---------------------------------------------------------------------------
-- Documents: AI extraction results (always confirmed by a human before use)
-- ---------------------------------------------------------------------------
alter table public.vehicle_documents
  add column if not exists extracted_data jsonb,
  add column if not exists extraction_provider text,
  add column if not exists extracted_at timestamptz;

-- ---------------------------------------------------------------------------
-- Notifications: de-duplication key so scheduled jobs can run any number of times
-- ---------------------------------------------------------------------------
alter table public.notifications add column if not exists dedup_key text;
create unique index if not exists notifications_dedup_idx on public.notifications (organization_id, dedup_key) where dedup_key is not null;

create or replace function public.notify(p_org uuid, p_type text, p_title text, p_body text, p_link text, p_dedup text default null, p_user uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (organization_id, user_id, type, title, body, link, dedup_key)
  values (p_org, p_user, p_type, p_title, p_body, p_link, p_dedup)
  on conflict (organization_id, dedup_key) where dedup_key is not null do nothing;
end;
$$;
revoke execute on function public.notify(uuid, text, text, text, text, text, uuid) from public, anon, authenticated;

-- New repair recorded → notify managers (titles are stored as keys + params, translated by the app)
create or replace function public.notify_new_repair()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plate text;
begin
  if new.kind = 'repair' then
    select plate into v_plate from public.vehicles where id = new.vehicle_id;
    perform public.notify(new.organization_id, 'repair_added', v_plate, coalesce(new.title, new.description), '/vehicles/' || new.vehicle_id || '?tab=repairs', 'repair:' || new.id);
  end if;
  return new;
end;
$$;
create trigger maintenance_records_notify after insert on public.maintenance_records for each row execute function public.notify_new_repair();

-- Scheduled notifications (due dates, inspections, expiring documents, spending spikes).
-- Safe to run repeatedly: dedup keys make it idempotent.
create or replace function public.generate_scheduled_notifications()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_before integer;
  v_after integer;
begin
  select count(*) into v_before from public.notifications;

  -- maintenance & inspection due within 14 days, or overdue (latest record per vehicle/kind only)
  insert into public.notifications (organization_id, type, title, body, link, dedup_key)
  select d.organization_id,
         case when d.kind = 'technical_inspection' then 'inspection_due' else 'maintenance_due' end,
         v.plate, coalesce(d.title, d.kind::text),
         '/vehicles/' || v.id || '?tab=maintenance',
         'due:' || d.id || ':' || coalesce(d.next_due_date::text, '') || ':' || coalesce(d.next_due_mileage::text, '')
    from (select distinct on (vehicle_id, kind) * from public.maintenance_records
           order by vehicle_id, kind, performed_at desc, created_at desc) d
    join public.vehicles v on v.id = d.vehicle_id and v.archived_at is null
   where (d.next_due_date is not null and d.next_due_date <= current_date + 14)
      or (d.next_due_mileage is not null and v.mileage is not null and d.next_due_mileage - v.mileage <= 500)
  on conflict (organization_id, dedup_key) where dedup_key is not null do nothing;

  -- documents expiring within 30 days
  insert into public.notifications (organization_id, type, title, body, link, dedup_key)
  select doc.organization_id, 'document_expiring', coalesce(v.plate, doc.title), doc.title,
         '/documents?q=' || doc.id, 'doc:' || doc.id || ':' || doc.expires_at
    from public.vehicle_documents doc
    left join public.vehicles v on v.id = doc.vehicle_id
   where doc.expires_at is not null and doc.expires_at <= current_date + 30
  on conflict (organization_id, dedup_key) where dedup_key is not null do nothing;

  -- spending spike: current month above 1.5x the average of the 3 previous months (and at least 100)
  insert into public.notifications (organization_id, type, title, body, link, dedup_key)
  select s.organization_id, 'expense_spike', to_char(date_trunc('month', current_date), 'YYYY-MM'),
         round(s.current_total)::text || '|' || round(s.avg_prev)::text,
         '/expenses', 'spike:' || to_char(date_trunc('month', current_date), 'YYYY-MM')
    from (
      select e.organization_id,
             sum(e.amount) filter (where e.spent_at >= date_trunc('month', current_date)) as current_total,
             sum(e.amount) filter (where e.spent_at < date_trunc('month', current_date)
                                     and e.spent_at >= date_trunc('month', current_date) - interval '3 months') / 3.0 as avg_prev
        from public.expenses e
       where e.spent_at >= date_trunc('month', current_date) - interval '3 months'
       group by e.organization_id
    ) s
   where s.avg_prev > 0 and s.current_total >= 100 and s.current_total > s.avg_prev * 1.5
  on conflict (organization_id, dedup_key) where dedup_key is not null do nothing;

  select count(*) into v_after from public.notifications;
  return v_after - v_before;
end;
$$;
revoke execute on function public.generate_scheduled_notifications() from public, anon, authenticated;

-- Run daily inside the database when pg_cron is available (Supabase); the /api/cron route is the fallback.
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('autocare-notifications', '15 6 * * *', 'select public.generate_scheduled_notifications()');
exception when others then
  raise notice 'pg_cron unavailable, use the /api/cron/notifications route: %', sqlerrm;
end $$;

-- Members mark their notifications as read
create or replace function public.mark_notifications_read(p_org uuid, p_ids uuid[] default null)
returns void language sql security invoker set search_path = public as $$
  update public.notifications set read_at = now()
   where organization_id = p_org and read_at is null and (p_ids is null or id = any (p_ids));
$$;

-- ---------------------------------------------------------------------------
-- QR codes: public, token-based driver interface
-- ---------------------------------------------------------------------------
-- Only non-sensitive information is exposed: plate, make, model, organization name.
create or replace function public.qr_public_info(p_token text)
returns table (plate text, brand text, model text, organization_name text, organization_id uuid, active boolean)
language sql stable security definer set search_path = public as $$
  select v.plate, v.brand, v.model, o.name, o.id,
         q.active and v.archived_at is null and public.org_subscription_active(q.organization_id)
    from public.qr_codes q
    join public.vehicles v on v.id = q.vehicle_id
    join public.organizations o on o.id = q.organization_id
   where q.token = p_token;
$$;
grant execute on function public.qr_public_info(text) to anon, authenticated;

-- Uploads of report photos are allowed in <org>/reports/<token>/… for an active token.
create or replace function public.report_upload_allowed(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.qr_codes q
     where q.active
       and (storage.foldername(p_name))[1] = q.organization_id::text
       and (storage.foldername(p_name))[2] = 'reports'
       and (storage.foldername(p_name))[3] = q.token
  );
$$;
grant execute on function public.report_upload_allowed(text) to anon, authenticated;

create or replace function public.submit_vehicle_report(
  p_token text, p_kind public.report_kind, p_description text, p_mileage integer,
  p_reporter_name text, p_reporter_contact text, p_photo_paths text[] default '{}'
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_qr public.qr_codes;
  v_vehicle public.vehicles;
  v_id uuid;
  v_recent integer;
  v_path text;
begin
  select * into v_qr from public.qr_codes where token = p_token and active;
  if v_qr.id is null then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end if;
  if not public.org_subscription_active(v_qr.organization_id) then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  select * into v_vehicle from public.vehicles where id = v_qr.vehicle_id;
  if v_vehicle.archived_at is not null then
    raise exception 'QR_INVALID' using errcode = 'P0001';
  end if;

  -- anti-abuse: at most 20 reports per vehicle per hour
  select count(*) into v_recent from public.vehicle_reports where qr_code_id = v_qr.id and created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;

  if p_kind = 'mileage' and p_mileage is null then
    raise exception 'MILEAGE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_mileage is not null and (p_mileage < 0 or p_mileage > 5000000) then
    raise exception 'MILEAGE_INVALID' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_description, '')) > 4000 or coalesce(array_length(p_photo_paths, 1), 0) > 6 then
    raise exception 'INVALID_REPORT' using errcode = 'P0001';
  end if;
  foreach v_path in array coalesce(p_photo_paths, '{}') loop
    if v_path not like v_qr.organization_id || '/reports/' || v_qr.token || '/%' then
      raise exception 'INVALID_REPORT' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.vehicle_reports (organization_id, vehicle_id, qr_code_id, kind, description, mileage, photo_paths, reporter_name, reporter_contact)
  values (v_qr.organization_id, v_qr.vehicle_id, v_qr.id, p_kind, nullif(trim(p_description), ''), p_mileage, coalesce(p_photo_paths, '{}'),
          left(nullif(trim(p_reporter_name), ''), 120), left(nullif(trim(p_reporter_contact), ''), 200))
  returning id into v_id;

  -- A reported odometer reading only moves the vehicle's mileage forward, never backwards.
  if p_mileage is not null and (v_vehicle.mileage is null or p_mileage > v_vehicle.mileage) and (v_vehicle.mileage is null or p_mileage - v_vehicle.mileage < 100000) then
    update public.vehicles set mileage = p_mileage, mileage_updated_at = now() where id = v_vehicle.id;
  end if;

  perform public.notify(v_qr.organization_id, 'driver_report', v_vehicle.plate, p_kind::text, '/vehicles/' || v_vehicle.id || '?tab=reports', 'report:' || v_id);
  return v_id;
end;
$$;
grant execute on function public.submit_vehicle_report(text, public.report_kind, text, integer, text, text, text[]) to anon, authenticated;

-- Report photos are readable by organization members (path starts with the org id, covered by the existing policy).
create policy "public report photo uploads" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'documents' and public.report_upload_allowed(name));

-- ---------------------------------------------------------------------------
-- Expense insights (deterministic, explainable rules; the AI only writes prose around them)
-- ---------------------------------------------------------------------------
create or replace function public.expense_insights(p_org uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  with months as (
    select date_trunc('month', spent_at)::date as month, sum(amount) as total
      from public.expenses where organization_id = p_org and spent_at >= date_trunc('month', current_date) - interval '11 months'
     group by 1
  ),
  trend as (
    select coalesce(sum(total) filter (where month >= date_trunc('month', current_date) - interval '2 months'), 0) as last3,
           coalesce(sum(total) filter (where month < date_trunc('month', current_date) - interval '2 months'
                                         and month >= date_trunc('month', current_date) - interval '5 months'), 0) as prev3
      from months
  ),
  per_vehicle as (
    select v.id, v.plate, trim(concat_ws(' ', v.brand, v.model)) as label, coalesce(sum(e.amount), 0) as total
      from public.vehicles v
      left join public.expenses e on e.vehicle_id = v.id and e.spent_at >= current_date - interval '12 months'
     where v.organization_id = p_org and v.archived_at is null
     group by v.id
  ),
  avg_vehicle as (select avg(total) as avg_total from per_vehicle),
  repeated as (
    select m.vehicle_id, v.plate, m.kind, count(*) as occurrences, sum(coalesce(m.cost, 0)) as total
      from public.maintenance_records m join public.vehicles v on v.id = m.vehicle_id
     where m.organization_id = p_org and m.performed_at >= current_date - 180
       and m.kind in ('repair', 'brakes', 'battery', 'tires', 'other')
     group by m.vehicle_id, v.plate, m.kind having count(*) >= 2
  ),
  immobilized as (
    select a.vehicle_id, v.plate, count(*) as occurrences
      from public.audit_logs a join public.vehicles v on v.id = a.vehicle_id
     where a.organization_id = p_org and a.entity = 'vehicles' and a.created_at >= now() - interval '12 months'
       and a.changes -> 'status' ->> 'to' in ('immobilized', 'in_service')
     group by a.vehicle_id, v.plate having count(*) >= 2
  )
  select jsonb_build_object(
    'months', coalesce((select jsonb_agg(jsonb_build_object('month', month, 'total', total) order by month) from months), '[]'::jsonb),
    'last3', (select last3 from trend),
    'prev3', (select prev3 from trend),
    'increase_pct', (select case when prev3 > 0 then round((last3 - prev3) / prev3 * 100) end from trend),
    'avg_per_vehicle', (select round(avg_total, 2) from avg_vehicle),
    'costly_vehicles', coalesce((select jsonb_agg(jsonb_build_object('vehicle_id', p.id, 'plate', p.plate, 'label', p.label, 'total', p.total, 'ratio', round(p.total / nullif(a.avg_total, 0), 2)) order by p.total desc)
                                   from per_vehicle p, avg_vehicle a where a.avg_total > 0 and p.total > a.avg_total * 1.5 and (select count(*) from per_vehicle) >= 2), '[]'::jsonb),
    'repeated_repairs', coalesce((select jsonb_agg(to_jsonb(r) order by r.occurrences desc) from repeated r), '[]'::jsonb),
    'frequent_immobilizations', coalesce((select jsonb_agg(to_jsonb(i) order by i.occurrences desc) from immobilized i), '[]'::jsonb)
  );
$$;

-- ---------------------------------------------------------------------------
-- AI reports (generated text is stored with the facts it was built from)
-- ---------------------------------------------------------------------------
create table public.ai_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null check (kind in ('expense_analysis', 'fleet_report')),
  period_start date,
  period_end date,
  facts jsonb not null,
  content jsonb not null,
  provider text not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index ai_reports_org_idx on public.ai_reports (organization_id, created_at desc);
alter table public.ai_reports enable row level security;
create policy ai_reports_select on public.ai_reports for select using (public.is_org_member(organization_id));
create policy ai_reports_insert on public.ai_reports for insert with check (public.can_write_fleet(organization_id) and created_by = auth.uid());
create policy ai_reports_delete on public.ai_reports for delete using (public.can_write_fleet(organization_id));
create trigger ai_reports_feature before insert on public.ai_reports for each row execute function public.require_feature('ai_expense_analysis');

-- ---------------------------------------------------------------------------
-- Stripe webhook idempotency (service role only)
-- ---------------------------------------------------------------------------
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;

-- Functions are executable by PUBLIC by default in PostgreSQL: lock down internal helpers explicitly.
revoke execute on function public.require_feature() from public, anon, authenticated;
revoke execute on function public.require_active_subscription() from public, anon, authenticated;
revoke execute on function public.notify_new_repair() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public;
revoke execute on function public.create_organization(text, public.account_type, text, text) from public;
revoke execute on function public.accept_invitation(text) from public;
grant execute on function public.create_organization(text, public.account_type, text, text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
revoke execute on function public.org_plan(uuid) from public, anon;
revoke execute on function public.org_has_feature(uuid, text) from public, anon;
revoke execute on function public.org_subscription_active(uuid) from public, anon;
grant execute on function public.org_plan(uuid) to authenticated;
grant execute on function public.org_has_feature(uuid, text) to authenticated;
grant execute on function public.org_subscription_active(uuid) to authenticated;
