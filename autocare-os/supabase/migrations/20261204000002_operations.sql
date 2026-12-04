-- Final scope: driver accounts, account suspension, platform administration, support,
-- error log, usage statistics, notification preferences, more notification types, yearly billing.

-- ---------------------------------------------------------------------------
-- Driver accounts
-- A "driver" member only sees the vehicles assigned to them (and their maintenance, insurance,
-- registration and inspection documents). Expenses, QR codes, scans, AI reports, audit log,
-- other members and other vehicles stay invisible. Drivers never write fleet data directly:
-- they file reports through submit_driver_report().
-- ---------------------------------------------------------------------------
create or replace function public.is_org_staff(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members
     where organization_id = p_org and user_id = auth.uid() and role <> 'driver'
  );
$$;

create or replace function public.driver_vehicle(p_vehicle uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.vehicles v
      join public.drivers d on d.id = v.driver_id and d.organization_id = v.organization_id
      join public.organization_members m on m.organization_id = v.organization_id and m.user_id = d.user_id and m.role = 'driver'
     where v.id = p_vehicle and d.user_id = auth.uid() and v.archived_at is null
  );
$$;

drop policy members_select on public.organization_members;
create policy members_select on public.organization_members for select using (public.is_org_staff(organization_id) or user_id = auth.uid());

drop policy drivers_select on public.drivers;
create policy drivers_select on public.drivers for select using (public.is_org_staff(organization_id) or user_id = auth.uid());
drop policy vehicles_select on public.vehicles;
create policy vehicles_select on public.vehicles for select using (public.is_org_staff(organization_id) or public.driver_vehicle(id));
drop policy maintenance_records_select on public.maintenance_records;
create policy maintenance_records_select on public.maintenance_records for select using (public.is_org_staff(organization_id) or public.driver_vehicle(vehicle_id));
drop policy vehicle_documents_select on public.vehicle_documents;
create policy vehicle_documents_select on public.vehicle_documents for select using (
  public.is_org_staff(organization_id)
  or (type in ('insurance', 'registration', 'technical_inspection') and vehicle_id is not null and public.driver_vehicle(vehicle_id))
);
drop policy vehicle_reports_select on public.vehicle_reports;
create policy vehicle_reports_select on public.vehicle_reports for select using (public.is_org_staff(organization_id) or public.driver_vehicle(vehicle_id));
drop policy expenses_select on public.expenses;
create policy expenses_select on public.expenses for select using (public.is_org_staff(organization_id));
drop policy qr_codes_select on public.qr_codes;
create policy qr_codes_select on public.qr_codes for select using (public.is_org_staff(organization_id));
drop policy scan_history_select on public.scan_history;
create policy scan_history_select on public.scan_history for select using (public.is_org_staff(organization_id));
drop policy ai_reports_select on public.ai_reports;
create policy ai_reports_select on public.ai_reports for select using (public.is_org_staff(organization_id));
drop policy audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select using (public.is_org_staff(organization_id));

create or replace function public.uuid_or_null(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

-- Files: staff read everything of their organization; a driver reads the photos of their vehicles
-- and the files of the documents they are allowed to see.
drop policy "org members read files" on storage.objects;
create policy "org members read files" on storage.objects for select to authenticated using (
  bucket_id in ('vehicle-photos', 'documents') and (
    public.is_org_staff(public.storage_object_org(name))
    or (bucket_id = 'vehicle-photos' and public.driver_vehicle(public.uuid_or_null((storage.foldername(name))[2])))
    or (bucket_id = 'documents' and exists (
          select 1 from public.vehicle_documents d
           where d.file_path = name and d.type in ('insurance', 'registration', 'technical_inspection')
             and d.vehicle_id is not null and public.driver_vehicle(d.vehicle_id)))
  )
);

-- Drivers upload report photos under <org>/reports/driver/<vehicle_id>/<file>.
create policy "drivers upload report photos" on storage.objects for insert to authenticated with check (
  bucket_id = 'documents'
  and (storage.foldername(name))[2] = 'reports'
  and (storage.foldername(name))[3] = 'driver'
  and public.driver_vehicle(public.uuid_or_null((storage.foldername(name))[4]))
  and public.storage_object_org(name) = (select organization_id from public.vehicles where id = public.uuid_or_null((storage.foldername(name))[4]))
);

alter table public.vehicle_reports add column if not exists reporter_user_id uuid references auth.users (id) on delete set null;

create or replace function public.submit_driver_report(
  p_vehicle uuid, p_kind public.report_kind, p_description text, p_mileage integer, p_photo_paths text[] default '{}'
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_vehicle public.vehicles;
  v_name text;
  v_recent integer;
  v_path text;
  v_id uuid;
begin
  if auth.uid() is null or not public.driver_vehicle(p_vehicle) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  select * into v_vehicle from public.vehicles where id = p_vehicle;
  if not public.org_subscription_active(v_vehicle.organization_id) then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  select count(*) into v_recent from public.vehicle_reports where reporter_user_id = auth.uid() and created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  if p_kind = 'mileage' and p_mileage is null then
    raise exception 'MILEAGE_REQUIRED' using errcode = 'P0001';
  end if;
  if p_mileage is not null and (p_mileage < 0 or p_mileage > 5000000) then
    raise exception 'MILEAGE_INVALID' using errcode = 'P0001';
  end if;
  if p_kind <> 'mileage' and char_length(coalesce(trim(p_description), '')) = 0 then
    raise exception 'DESCRIPTION_REQUIRED' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_description, '')) > 4000 or coalesce(array_length(p_photo_paths, 1), 0) > 6 then
    raise exception 'INVALID_REPORT' using errcode = 'P0001';
  end if;
  foreach v_path in array coalesce(p_photo_paths, '{}') loop
    if v_path not like v_vehicle.organization_id || '/reports/driver/' || v_vehicle.id || '/%' then
      raise exception 'INVALID_REPORT' using errcode = 'P0001';
    end if;
  end loop;

  select coalesce(d.full_name, p.full_name, p.email) into v_name
    from public.profiles p left join public.drivers d on d.user_id = p.id and d.organization_id = v_vehicle.organization_id
   where p.id = auth.uid() limit 1;

  insert into public.vehicle_reports (organization_id, vehicle_id, kind, description, mileage, photo_paths, reporter_name, reporter_user_id)
  values (v_vehicle.organization_id, v_vehicle.id, p_kind, nullif(trim(p_description), ''), p_mileage, coalesce(p_photo_paths, '{}'), left(v_name, 120), auth.uid())
  returning id into v_id;

  if p_mileage is not null and (v_vehicle.mileage is null or p_mileage > v_vehicle.mileage) and (v_vehicle.mileage is null or p_mileage - v_vehicle.mileage < 100000) then
    update public.vehicles set mileage = p_mileage, mileage_updated_at = now() where id = v_vehicle.id;
  end if;

  perform public.notify(v_vehicle.organization_id, 'driver_report', v_vehicle.plate, p_kind::text, '/vehicles/' || v_vehicle.id || '?tab=activity', 'report:' || v_id);
  return v_id;
end;
$$;
revoke execute on function public.submit_driver_report(uuid, public.report_kind, text, integer, text[]) from public, anon;
grant execute on function public.submit_driver_report(uuid, public.report_kind, text, integer, text[]) to authenticated;

-- Invitations can target a driver profile: accepting links the account to it.
alter table public.organization_invitations add column if not exists driver_id uuid;
alter table public.organization_invitations add constraint organization_invitations_driver_fk
  foreign key (organization_id, driver_id) references public.drivers (organization_id, id) on delete cascade;
alter table public.organization_invitations add constraint organization_invitations_driver_role
  check ((role = 'driver') = (driver_id is not null));

create or replace function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_inv public.organization_invitations;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  select email into v_email from auth.users where id = auth.uid();

  select * into v_inv from public.organization_invitations
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
   for update;

  if v_inv.id is null then
    raise exception 'INVITATION_NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'INVITATION_ALREADY_USED' using errcode = 'P0001';
  end if;
  if v_inv.expires_at < now() then
    raise exception 'INVITATION_EXPIRED' using errcode = 'P0001';
  end if;
  if lower(v_inv.email) <> lower(coalesce(v_email, '')) then
    raise exception 'INVITATION_EMAIL_MISMATCH' using errcode = 'P0001';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_inv.organization_id, auth.uid(), v_inv.role)
  on conflict (organization_id, user_id) do nothing;

  if v_inv.driver_id is not null then
    update public.drivers set user_id = auth.uid()
     where id = v_inv.driver_id and organization_id = v_inv.organization_id;
  end if;

  update public.organization_invitations set accepted_at = now() where id = v_inv.id;
  return v_inv.organization_id;
end;
$$;
revoke execute on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;

-- Managers may invite drivers (and only drivers); owners/admins invite anyone.
drop policy invitations_select on public.organization_invitations;
drop policy invitations_insert on public.organization_invitations;
drop policy invitations_delete on public.organization_invitations;
create policy invitations_select on public.organization_invitations for select using (
  public.can_admin_org(organization_id) or (role = 'driver' and public.can_write_fleet(organization_id)));
create policy invitations_insert on public.organization_invitations for insert with check (
  invited_by = auth.uid() and (public.can_admin_org(organization_id) or (role = 'driver' and public.can_write_fleet(organization_id))));
create policy invitations_delete on public.organization_invitations for delete using (
  public.can_admin_org(organization_id) or (role = 'driver' and public.can_write_fleet(organization_id)));

-- Seats: drivers do not use member seats; they need the "drivers" feature and are capped by the
-- plan's vehicle limit.
create or replace function public.enforce_member_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan public.plans;
  v_count integer;
begin
  if tg_op = 'UPDATE' and new.role = old.role then
    return new;
  end if;
  v_plan := public.org_plan(new.organization_id);
  if v_plan.id is null then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('member_quota:' || new.organization_id::text));

  if new.role = 'driver' then
    if not ('drivers' = any (v_plan.features)) then
      raise exception 'FEATURE_NOT_IN_PLAN' using errcode = 'P0001';
    end if;
    select count(*) into v_count from public.organization_members
     where organization_id = new.organization_id and role = 'driver' and user_id <> new.user_id;
    if v_count >= v_plan.vehicle_limit then
      raise exception 'MEMBER_QUOTA_EXCEEDED' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' or old.role = 'driver' then
    select count(*) into v_count from public.organization_members
     where organization_id = new.organization_id and role <> 'driver' and user_id <> new.user_id;
    if v_count >= v_plan.member_limit then
      raise exception 'MEMBER_QUOTA_EXCEEDED' using errcode = 'P0001';
    end if;
  end if;

  if new.role in ('owner', 'admin', 'manager') then
    select count(*) into v_count from public.organization_members
     where organization_id = new.organization_id and role in ('owner', 'admin', 'manager') and user_id <> new.user_id;
    if v_count >= v_plan.manager_limit then
      raise exception 'MANAGER_QUOTA_EXCEEDED' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Account suspension (platform administrators only, through the service role)
-- A suspended organization keeps read access (and its GDPR export) but cannot write,
-- its QR codes stop accepting reports and the app shows a suspension screen.
-- ---------------------------------------------------------------------------
alter table public.organizations add column if not exists disabled_at timestamptz;
alter table public.organizations add column if not exists disabled_reason text check (disabled_reason is null or char_length(disabled_reason) <= 500);

create or replace function public.protect_org_suspension()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (new.disabled_at is distinct from old.disabled_at or new.disabled_reason is distinct from old.disabled_reason) then
    raise exception 'NOT_ALLOWED' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger organizations_protect_suspension before update on public.organizations
  for each row execute function public.protect_org_suspension();

create or replace function public.org_disabled(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizations where id = p_org and disabled_at is not null);
$$;

create or replace function public.can_write_fleet(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(p_org, array['owner', 'admin', 'manager']::public.member_role[]) and not public.org_disabled(p_org);
$$;

create or replace function public.org_subscription_active(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.org_disabled(p_org) and exists (
    select 1 from public.subscriptions s
    where s.organization_id = p_org
      and (
        s.status = 'active'
        or (s.status = 'trialing' and (s.trial_ends_at is null or s.trial_ends_at > now()))
        or (s.status = 'past_due' and s.current_period_end > now() - interval '7 days')
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Platform administration
-- ---------------------------------------------------------------------------
create table public.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;   -- no policy: service role only

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;
revoke execute on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Support requests (contact page and in-app support)
-- ---------------------------------------------------------------------------
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  name text check (name is null or char_length(name) <= 120),
  category text not null default 'question' check (category in ('question', 'bug', 'billing', 'data', 'other')),
  subject text not null check (char_length(subject) between 1 and 200),
  message text not null check (char_length(message) between 1 and 5000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'closed')),
  admin_reply text check (admin_reply is null or char_length(admin_reply) <= 5000),
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_status_idx on public.support_tickets (status, created_at desc);
create index support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create trigger support_tickets_touch before update on public.support_tickets for each row execute function public.touch_updated_at();
alter table public.support_tickets enable row level security;
create policy support_tickets_select on public.support_tickets for select using (user_id = auth.uid());

-- Anyone (signed in or not) can open a ticket; rate limited per e-mail address and globally.
create or replace function public.create_support_ticket(
  p_email text, p_name text, p_category text, p_subject text, p_message text, p_org uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_id uuid;
begin
  if auth.uid() is not null then
    select lower(email) into v_email from auth.users where id = auth.uid();
  end if;
  if (select count(*) from public.support_tickets where lower(email) = v_email and created_at > now() - interval '1 hour') >= 5
     or (auth.uid() is null and (select count(*) from public.support_tickets where user_id is null and created_at > now() - interval '1 hour') >= 60) then
    raise exception 'RATE_LIMITED' using errcode = 'P0001';
  end if;
  insert into public.support_tickets (organization_id, user_id, email, name, category, subject, message)
  values (case when p_org is not null and public.is_org_member(p_org) then p_org end, auth.uid(), v_email,
          nullif(left(trim(coalesce(p_name, '')), 120), ''), coalesce(p_category, 'question'), trim(p_subject), trim(p_message))
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.create_support_ticket(text, text, text, text, text, uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Technical error log and usage statistics (written by the server, read by platform admins)
-- ---------------------------------------------------------------------------
create table public.error_logs (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  source text not null,
  message text not null,
  digest text,
  path text,
  user_id uuid,
  organization_id uuid,
  details jsonb
);
create index error_logs_created_idx on public.error_logs (created_at desc);
alter table public.error_logs enable row level security;   -- no policy: service role only

create table public.usage_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  feature text not null check (feature ~ '^[a-z_]{2,40}$'),
  units integer not null default 1 check (units between 0 and 10000000),
  created_at timestamptz not null default now()
);
create index usage_events_feature_idx on public.usage_events (feature, created_at desc);
create index usage_events_org_idx on public.usage_events (organization_id, created_at desc);
alter table public.usage_events enable row level security;
create policy usage_events_insert on public.usage_events for insert to authenticated
  with check (public.is_org_member(organization_id) and user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Notification preferences and new notification types
-- notification_prefs = {"email_off": [type, ...], "app_off": [type, ...]}
-- ---------------------------------------------------------------------------
alter table public.profiles add column if not exists notification_prefs jsonb not null default '{}'::jsonb
  check (jsonb_typeof(notification_prefs) = 'object');

-- Per-user notification to every manager except the person who did the action.
create or replace function public.notify_staff(p_org uuid, p_actor uuid, p_type text, p_title text, p_body text, p_link text, p_dedup text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (organization_id, user_id, type, title, body, link, dedup_key)
  select p_org, m.user_id, p_type, p_title, p_body, p_link, p_dedup || ':' || m.user_id
    from public.organization_members m
   where m.organization_id = p_org and m.role in ('owner', 'admin', 'manager') and m.user_id is distinct from p_actor
  on conflict (organization_id, dedup_key) where dedup_key is not null do nothing;
end;
$$;
revoke execute on function public.notify_staff(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.notify_expense_added()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plate text;
begin
  select plate into v_plate from public.vehicles where id = new.vehicle_id;
  perform public.notify_staff(new.organization_id, auth.uid(), 'expense_added', coalesce(v_plate, '—'),
    new.amount::text || '|' || new.currency || '|' || new.category::text, '/expenses', 'expense:' || new.id);
  return new;
end;
$$;
create trigger expenses_notify after insert on public.expenses for each row execute function public.notify_expense_added();

create or replace function public.notify_invoice_added()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_plate text;
begin
  if new.type = 'invoice' then
    select plate into v_plate from public.vehicles where id = new.vehicle_id;
    perform public.notify_staff(new.organization_id, auth.uid(), 'invoice_added', coalesce(v_plate, new.title), new.title,
      '/documents', 'invoice:' || new.id);
  end if;
  return new;
end;
$$;
create trigger vehicle_documents_notify after insert on public.vehicle_documents for each row execute function public.notify_invoice_added();

-- Scheduled notifications, now distinguishing overdue maintenance and insurance renewals.
create or replace function public.generate_scheduled_notifications()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_before integer;
  v_after integer;
begin
  select count(*) into v_before from public.notifications;

  insert into public.notifications (organization_id, type, title, body, link, dedup_key)
  select d.organization_id,
         case when d.kind = 'technical_inspection' then 'inspection_due'
              when d.overdue then 'maintenance_overdue'
              else 'maintenance_due' end,
         v.plate, coalesce(d.title, d.kind::text),
         '/vehicles/' || v.id || '?tab=logbook',
         'due:' || d.id || ':' || coalesce(d.next_due_date::text, '') || ':' || coalesce(d.next_due_mileage::text, '') || case when d.overdue then ':late' else '' end
    from (select m.*, v2.mileage as current_mileage,
                 ((m.next_due_date is not null and m.next_due_date < current_date)
                   or (m.next_due_mileage is not null and v2.mileage is not null and v2.mileage >= m.next_due_mileage)) as overdue
            from (select distinct on (vehicle_id, kind) * from public.maintenance_records
                   order by vehicle_id, kind, performed_at desc, created_at desc) m
            join public.vehicles v2 on v2.id = m.vehicle_id) d
    join public.vehicles v on v.id = d.vehicle_id and v.archived_at is null
   where (d.next_due_date is not null and d.next_due_date <= current_date + 14)
      or (d.next_due_mileage is not null and v.mileage is not null and d.next_due_mileage - v.mileage <= 500)
  on conflict (organization_id, dedup_key) where dedup_key is not null do nothing;

  insert into public.notifications (organization_id, type, title, body, link, dedup_key)
  select doc.organization_id, case when doc.type = 'insurance' then 'insurance_expiring' else 'document_expiring' end,
         coalesce(v.plate, doc.title), doc.title,
         '/documents?q=' || doc.id, 'doc:' || doc.id || ':' || doc.expires_at
    from public.vehicle_documents doc
    left join public.vehicles v on v.id = doc.vehicle_id
   where doc.expires_at is not null and doc.expires_at <= current_date + 30
  on conflict (organization_id, dedup_key) where dedup_key is not null do nothing;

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

  -- housekeeping: technical error log kept 90 days
  delete from public.error_logs where created_at < now() - interval '90 days';

  select count(*) into v_after from public.notifications;
  return v_after - v_before;
end;
$$;
revoke execute on function public.generate_scheduled_notifications() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Billing: yearly prices and payment failures
-- ---------------------------------------------------------------------------
alter table public.plans add column if not exists price_yearly_cents integer check (price_yearly_cents is null or price_yearly_cents > 0);
alter table public.plans add column if not exists stripe_price_yearly_id text;
update public.plans set price_yearly_cents = price_cents * 10 where price_yearly_cents is null;   -- 2 months free

alter table public.subscriptions add column if not exists billing_interval text not null default 'month' check (billing_interval in ('month', 'year'));
alter table public.subscriptions add column if not exists payment_failed_at timestamptz;
