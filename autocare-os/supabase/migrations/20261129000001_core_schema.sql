-- AutoCare OS — core schema
-- Every business row belongs to an organization. Access is enforced by Row Level Security:
-- a user only sees rows of organizations they are a member of.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.account_type as enum ('individual', 'garage', 'fleet');
create type public.member_role as enum ('owner', 'admin', 'manager', 'viewer');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled', 'incomplete', 'unpaid');
create type public.vehicle_status as enum ('active', 'immobilized', 'in_service', 'sold', 'archived');
create type public.fuel_type as enum ('petrol', 'diesel', 'hybrid', 'plugin_hybrid', 'electric', 'lpg', 'cng', 'hydrogen', 'other');
create type public.maintenance_kind as enum (
  'oil_change', 'filters', 'tires', 'brakes', 'battery', 'timing_belt',
  'fluids', 'technical_inspection', 'service', 'repair', 'other'
);
create type public.expense_category as enum ('repair', 'maintenance', 'fuel', 'tires', 'insurance', 'technical_inspection', 'other');
create type public.document_type as enum ('invoice', 'insurance', 'registration', 'technical_inspection', 'contract', 'other');
create type public.report_kind as enum ('problem', 'mileage', 'incident');
create type public.report_status as enum ('open', 'acknowledged', 'resolved');

-- ---------------------------------------------------------------------------
-- Configuration & plans (readable by everyone, writable only by service role)
-- ---------------------------------------------------------------------------
create table public.app_config (
  key text primary key,
  value jsonb not null
);
insert into public.app_config (key, value) values
  ('trial_days', '14'),
  ('trial_plan', '"pro"');

create table public.plans (
  id text primary key,                  -- 'starter' | 'pro' | 'business'
  name text not null,
  price_cents integer not null,
  currency text not null default 'EUR',
  vehicle_limit integer not null,
  member_limit integer not null,        -- total members (all roles)
  manager_limit integer not null,       -- owner + admin + manager seats
  features text[] not null default '{}',
  stripe_price_id text,                 -- filled during Stripe setup (phase 5)
  sort_order integer not null default 0
);
insert into public.plans (id, name, price_cents, vehicle_limit, member_limit, manager_limit, features, sort_order) values
  ('starter',  'Starter',  1900,  5,  3,  1, array['vehicles','maintenance','alerts','documents'], 1),
  ('pro',      'Pro',      3900, 20, 10,  2, array['vehicles','maintenance','alerts','documents','autoscan','ai_invoices','qr_codes','drivers','statistics'], 2),
  ('business', 'Business', 7900, 60, 50, 20, array['vehicles','maintenance','alerts','documents','autoscan','ai_invoices','qr_codes','drivers','statistics','multi_managers','advanced_reports','ai_expense_analysis','exports'], 3);

-- ---------------------------------------------------------------------------
-- Users & organizations
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  locale text not null default 'fr' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  account_type public.account_type not null,
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  locale text not null default 'fr',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_members (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'viewer',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index organization_members_user_idx on public.organization_members (user_id);

create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.member_role not null default 'viewer' check (role <> 'owner'),
  token_hash text not null unique,      -- sha256 of the token; the raw token is only in the link
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index organization_invitations_org_idx on public.organization_invitations (organization_id);

create table public.subscriptions (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status public.subscription_status not null default 'trialing',
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Fleet data
-- ---------------------------------------------------------------------------
create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  full_name text not null check (char_length(full_name) between 1 and 120),
  email text,
  phone text,
  license_number text,
  license_expires_at date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  plate text not null check (char_length(plate) between 1 and 20),
  plate_normalized text generated always as (upper(regexp_replace(plate, '[^A-Za-z0-9]', '', 'g'))) stored,
  vin text check (vin is null or char_length(vin) <= 17),
  brand text,
  model text,
  version text,
  engine text,
  fuel public.fuel_type,
  power_hp integer check (power_hp is null or power_hp between 1 and 3000),
  year integer check (year is null or year between 1886 and 2100),
  first_registration_date date,
  purchase_date date,
  mileage integer check (mileage is null or mileage >= 0),
  mileage_updated_at timestamptz,
  status public.vehicle_status not null default 'active',
  owner_name text,
  driver_id uuid,
  photo_path text,
  color text,
  notes text,
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, plate_normalized),
  unique (organization_id, id),
  -- the driver must belong to the same organization
  foreign key (organization_id, driver_id) references public.drivers (organization_id, id) on delete set null (driver_id)
);
create index vehicles_org_idx on public.vehicles (organization_id) where archived_at is null;

create table public.vehicle_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  vehicle_id uuid,
  type public.document_type not null default 'other',
  title text not null check (char_length(title) between 1 and 200),
  file_path text not null,
  mime_type text,
  size_bytes integer check (size_bytes is null or size_bytes >= 0),
  issued_at date,
  expires_at date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete cascade
);
create index vehicle_documents_expiry_idx on public.vehicle_documents (organization_id, expires_at) where expires_at is not null;

create table public.maintenance_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  vehicle_id uuid not null,
  kind public.maintenance_kind not null,
  title text,
  description text,
  performed_at date not null,
  mileage integer check (mileage is null or mileage >= 0),
  cost numeric(12, 2) check (cost is null or cost >= 0),
  garage_name text,
  invoice_document_id uuid,
  -- next due date/mileage are only stored when entered or validated by a human
  next_due_date date,
  next_due_mileage integer check (next_due_mileage is null or next_due_mileage >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete cascade,
  foreign key (organization_id, invoice_document_id) references public.vehicle_documents (organization_id, id) on delete set null (invoice_document_id)
);
create index maintenance_records_vehicle_idx on public.maintenance_records (vehicle_id, performed_at desc);
create index maintenance_records_due_idx on public.maintenance_records (organization_id, next_due_date) where next_due_date is not null;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  vehicle_id uuid,
  category public.expense_category not null,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  spent_at date not null,
  description text,
  maintenance_record_id uuid unique,
  document_id uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete cascade,
  foreign key (organization_id, maintenance_record_id) references public.maintenance_records (organization_id, id) on delete cascade,
  foreign key (organization_id, document_id) references public.vehicle_documents (organization_id, id) on delete set null (document_id)
);
create index expenses_org_date_idx on public.expenses (organization_id, spent_at desc);

create table public.qr_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  vehicle_id uuid not null unique,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete cascade
);

create table public.vehicle_reports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  vehicle_id uuid not null,
  qr_code_id uuid,
  kind public.report_kind not null,
  description text check (description is null or char_length(description) <= 4000),
  mileage integer check (mileage is null or mileage >= 0),
  photo_paths text[] not null default '{}',
  reporter_name text,
  reporter_contact text,
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete cascade,
  foreign key (organization_id, qr_code_id) references public.qr_codes (organization_id, id) on delete set null (qr_code_id)
);

create table public.scan_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  image_path text,
  ocr_provider text,
  raw_text text,
  plate_detected text,
  plate_confirmed text,
  confidence numeric(5, 4) check (confidence is null or confidence between 0 and 1),
  lookup_provider text,
  lookup_status text,
  vehicle_id uuid,
  created_at timestamptz not null default now(),
  foreign key (organization_id, vehicle_id) references public.vehicles (organization_id, id) on delete set null (vehicle_id)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,   -- null = every owner/admin/manager
  type text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_org_idx on public.notifications (organization_id, created_at desc);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,                -- insert | update | delete | custom action name
  entity text not null,
  entity_id uuid,
  vehicle_id uuid,
  changes jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_vehicle_idx on public.audit_logs (vehicle_id, created_at desc) where vehicle_id is not null;

-- ---------------------------------------------------------------------------
-- Helper functions used by policies (security definer avoids recursive RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = p_org and user_id = auth.uid()
  );
$$;

create or replace function public.has_org_role(p_org uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = p_org and user_id = auth.uid() and role = any (p_roles)
  );
$$;

create or replace function public.can_write_fleet(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(p_org, array['owner', 'admin', 'manager']::public.member_role[]);
$$;

create or replace function public.can_admin_org(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_org_role(p_org, array['owner', 'admin']::public.member_role[]);
$$;

-- Effective plan: an expired trial or a canceled subscription keeps read access but blocks growth.
create or replace function public.org_subscription_active(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.subscriptions s
    where s.organization_id = p_org
      and (
        s.status = 'active'
        or (s.status = 'trialing' and (s.trial_ends_at is null or s.trial_ends_at > now()))
        or (s.status = 'past_due' and s.current_period_end > now() - interval '7 days')
      )
  );
$$;

create or replace function public.org_plan(p_org uuid)
returns public.plans language sql stable security definer set search_path = public as $$
  select p.* from public.subscriptions s join public.plans p on p.id = s.plan_id
  where s.organization_id = p_org;
$$;

create or replace function public.org_has_feature(p_org uuid, p_feature text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.org_subscription_active(p_org)
     and coalesce(p_feature = any ((public.org_plan(p_org)).features), false);
$$;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['profiles','organizations','subscriptions','drivers','vehicles','vehicle_documents','maintenance_records','expenses','vehicle_reports']
  loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Quotas (enforced in the database: the UI cannot bypass them)
-- ---------------------------------------------------------------------------
create or replace function public.enforce_vehicle_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_limit integer;
  v_count integer;
begin
  -- only counts when a vehicle becomes "live" (insert, or un-archive)
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null) then
    return new;
  end if;
  if new.archived_at is not null then
    return new;
  end if;

  if not public.org_subscription_active(new.organization_id) then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;

  select vehicle_limit into v_limit from public.org_plan(new.organization_id);
  -- serialize concurrent inserts for the same organization
  perform pg_advisory_xact_lock(hashtext('vehicle_quota:' || new.organization_id::text));
  select count(*) into v_count from public.vehicles
   where organization_id = new.organization_id and archived_at is null and id <> new.id;

  if v_limit is null or v_count >= v_limit then
    raise exception 'VEHICLE_QUOTA_EXCEEDED' using errcode = 'P0001', detail = format('limit=%s', coalesce(v_limit, 0));
  end if;
  return new;
end;
$$;

create trigger vehicles_quota
  before insert or update of archived_at on public.vehicles
  for each row execute function public.enforce_vehicle_quota();

create or replace function public.enforce_member_quota()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan public.plans;
  v_members integer;
  v_managers integer;
begin
  if tg_op = 'UPDATE' and new.role = old.role then
    return new;
  end if;
  v_plan := public.org_plan(new.organization_id);
  if v_plan.id is null then
    raise exception 'SUBSCRIPTION_INACTIVE' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('member_quota:' || new.organization_id::text));

  if tg_op = 'INSERT' then
    select count(*) into v_members from public.organization_members where organization_id = new.organization_id;
    if v_members >= v_plan.member_limit then
      raise exception 'MEMBER_QUOTA_EXCEEDED' using errcode = 'P0001';
    end if;
  end if;

  if new.role in ('owner', 'admin', 'manager') then
    select count(*) into v_managers from public.organization_members
     where organization_id = new.organization_id and role in ('owner', 'admin', 'manager')
       and user_id <> new.user_id;
    if v_managers >= v_plan.manager_limit then
      raise exception 'MANAGER_QUOTA_EXCEEDED' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger organization_members_quota
  before insert or update of role on public.organization_members
  for each row execute function public.enforce_member_quota();

-- An organization always keeps at least one owner.
create or replace function public.protect_last_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    -- cascade deletes of the whole organization are allowed
    if not exists (select 1 from public.organizations where id = old.organization_id) then
      return coalesce(new, old);
    end if;
    if not exists (
      select 1 from public.organization_members
      where organization_id = old.organization_id and role = 'owner' and user_id <> old.user_id
    ) then
      raise exception 'LAST_OWNER' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger organization_members_last_owner
  before update of role or delete on public.organization_members
  for each row execute function public.protect_last_owner();

-- ---------------------------------------------------------------------------
-- Maintenance cost mirrors into expenses so financial totals never double count
-- ---------------------------------------------------------------------------
create or replace function public.sync_maintenance_expense()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.cost is null or new.cost = 0 then
    delete from public.expenses where maintenance_record_id = new.id;
    return new;
  end if;
  insert into public.expenses (organization_id, vehicle_id, category, amount, currency, spent_at, description, maintenance_record_id, document_id, created_by)
  select new.organization_id, new.vehicle_id,
         case when new.kind = 'repair' then 'repair'::public.expense_category
              when new.kind = 'tires' then 'tires'::public.expense_category
              when new.kind = 'technical_inspection' then 'technical_inspection'::public.expense_category
              else 'maintenance'::public.expense_category end,
         new.cost, o.currency, new.performed_at, coalesce(new.title, new.kind::text), new.id, new.invoice_document_id, new.created_by
    from public.organizations o where o.id = new.organization_id
  on conflict (maintenance_record_id) do update
    set amount = excluded.amount, spent_at = excluded.spent_at, category = excluded.category,
        description = excluded.description, vehicle_id = excluded.vehicle_id, document_id = excluded.document_id;
  return new;
end;
$$;

create trigger maintenance_records_expense
  after insert or update of cost, performed_at, kind, title, vehicle_id, invoice_document_id on public.maintenance_records
  for each row execute function public.sync_maintenance_expense();

-- Keep the vehicle odometer in sync with the highest known reading.
create or replace function public.bump_vehicle_mileage()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.mileage is not null then
    update public.vehicles
       set mileage = new.mileage, mileage_updated_at = now()
     where id = new.vehicle_id and (mileage is null or mileage < new.mileage);
  end if;
  return new;
end;
$$;

create trigger maintenance_records_mileage
  after insert or update of mileage on public.maintenance_records
  for each row execute function public.bump_vehicle_mileage();

-- ---------------------------------------------------------------------------
-- Audit log (append-only, written by triggers)
-- ---------------------------------------------------------------------------
create or replace function public.write_audit_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb;
  v_changes jsonb;
  v_vehicle uuid;
begin
  v_row := to_jsonb(coalesce(new, old));
  -- the whole organization is being deleted (cascade): nothing to log into
  if not exists (select 1 from public.organizations where id = (v_row ->> 'organization_id')::uuid) then
    return coalesce(new, old);
  end if;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value))
      into v_changes
      from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o using (key)
     where n.value is distinct from o.value and n.key not in ('updated_at', 'plate_normalized');
    if v_changes is null then
      return new;
    end if;
  elsif tg_op = 'INSERT' then
    v_changes := null;
  else
    v_changes := v_row;
  end if;

  v_vehicle := case when tg_table_name = 'vehicles' then (v_row ->> 'id')::uuid
                    else nullif(v_row ->> 'vehicle_id', '')::uuid end;

  insert into public.audit_logs (organization_id, actor_id, action, entity, entity_id, vehicle_id, changes)
  values ((v_row ->> 'organization_id')::uuid, auth.uid(), lower(tg_op), tg_table_name,
          nullif(v_row ->> 'id', '')::uuid, v_vehicle, v_changes);
  return coalesce(new, old);
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['vehicles','maintenance_records','expenses','vehicle_documents','drivers','qr_codes']
  loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.write_audit_log()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_organization(p_name text, p_account_type public.account_type, p_currency text default 'EUR', p_locale text default 'fr')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_trial_days integer;
  v_trial_plan text;
begin
  if auth.uid() is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_name is null or char_length(trim(p_name)) = 0 then
    raise exception 'INVALID_NAME' using errcode = 'P0001';
  end if;

  select (value #>> '{}')::integer into v_trial_days from public.app_config where key = 'trial_days';
  select value #>> '{}' into v_trial_plan from public.app_config where key = 'trial_plan';

  insert into public.organizations (name, account_type, currency, locale, created_by)
  values (trim(p_name), p_account_type, coalesce(p_currency, 'EUR'), coalesce(p_locale, 'fr'), auth.uid())
  returning id into v_org;

  insert into public.subscriptions (organization_id, plan_id, status, trial_ends_at)
  values (v_org, coalesce(v_trial_plan, 'starter'), 'trialing', now() + make_interval(days => coalesce(v_trial_days, 14)));

  insert into public.organization_members (organization_id, user_id, role)
  values (v_org, auth.uid(), 'owner');

  return v_org;
end;
$$;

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

  update public.organization_invitations set accepted_at = now() where id = v_inv.id;
  return v_inv.organization_id;
end;
$$;

-- Read-only preview for the invitation page (no sensitive data).
create or replace function public.invitation_preview(p_token text)
returns table (organization_name text, email text, role public.member_role, expired boolean, accepted boolean)
language sql stable security definer set search_path = public as $$
  select o.name, i.email, i.role, i.expires_at < now(), i.accepted_at is not null
    from public.organization_invitations i
    join public.organizations o on o.id = i.organization_id
   where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- Dashboard summary (security invoker: RLS applies to every query inside).
create or replace function public.dashboard_summary(p_org uuid, p_horizon_days integer default 30)
returns jsonb language sql stable security invoker set search_path = public as $$
  with v as (
    select * from public.vehicles where organization_id = p_org and archived_at is null
  ),
  latest_due as (
    -- for each vehicle and kind, only the most recent record defines the next due date
    select distinct on (m.vehicle_id, m.kind) m.*
      from public.maintenance_records m
     where m.organization_id = p_org
     order by m.vehicle_id, m.kind, m.performed_at desc, m.created_at desc
  )
  select jsonb_build_object(
    'vehicles_total', (select count(*) from v),
    'vehicles_active', (select count(*) from v where status = 'active'),
    'vehicles_immobilized', (select count(*) from v where status in ('immobilized', 'in_service')),
    'maintenance_upcoming', (
      select count(*) from latest_due d join v on v.id = d.vehicle_id
       where d.kind <> 'technical_inspection'
         and ((d.next_due_date is not null and d.next_due_date <= current_date + p_horizon_days)
           or (d.next_due_mileage is not null and v.mileage is not null and d.next_due_mileage - v.mileage <= 1000))),
    'inspections_upcoming', (
      select count(*) from latest_due d join v on v.id = d.vehicle_id
       where d.kind = 'technical_inspection' and d.next_due_date is not null
         and d.next_due_date <= current_date + p_horizon_days),
    'documents_expiring', (
      select count(*) from public.vehicle_documents
       where organization_id = p_org and expires_at is not null and expires_at <= current_date + p_horizon_days),
    'expenses_month', (
      select coalesce(sum(amount), 0) from public.expenses
       where organization_id = p_org and spent_at >= date_trunc('month', current_date)),
    'maintenance_cost_total', (
      select coalesce(sum(cost), 0) from public.maintenance_records where organization_id = p_org)
  );
$$;

create or replace function public.dashboard_alerts_unsorted(p_org uuid, p_horizon_days integer)
returns table (kind text, severity text, vehicle_id uuid, plate text, label text, due_date date, due_mileage integer, current_mileage integer)
language sql stable security invoker set search_path = public as $$
  with v as (
    select * from public.vehicles where organization_id = p_org and archived_at is null
  ),
  latest_due as (
    select distinct on (m.vehicle_id, m.kind) m.*
      from public.maintenance_records m
     where m.organization_id = p_org
     order by m.vehicle_id, m.kind, m.performed_at desc, m.created_at desc
  )
  select case when d.kind = 'technical_inspection' then 'inspection' else 'maintenance' end,
         case when (d.next_due_date is not null and d.next_due_date < current_date)
                or (d.next_due_mileage is not null and v.mileage >= d.next_due_mileage) then 'urgent' else 'warning' end,
         v.id, v.plate, coalesce(d.title, d.kind::text), d.next_due_date, d.next_due_mileage, v.mileage
    from latest_due d join v on v.id = d.vehicle_id
   where (d.next_due_date is not null and d.next_due_date <= current_date + p_horizon_days)
      or (d.next_due_mileage is not null and v.mileage is not null and d.next_due_mileage - v.mileage <= 1000)
  union all
  select 'document',
         case when doc.expires_at < current_date then 'urgent' else 'warning' end,
         v.id, v.plate, doc.title, doc.expires_at, null, null
    from public.vehicle_documents doc left join v on v.id = doc.vehicle_id
   where doc.organization_id = p_org and doc.expires_at is not null and doc.expires_at <= current_date + p_horizon_days
  union all
  select 'immobilized', 'warning', v.id, v.plate, v.status::text, null, null, v.mileage
    from v where v.status = 'immobilized';
$$;

create or replace function public.dashboard_alerts(p_org uuid, p_horizon_days integer default 30)
returns table (kind text, severity text, vehicle_id uuid, plate text, label text, due_date date, due_mileage integer, current_mileage integer)
language sql stable security invoker set search_path = public as $$
  select * from public.dashboard_alerts_unsorted(p_org, p_horizon_days) a
   order by (a.severity = 'urgent') desc, a.due_date nulls last;
$$;

create or replace function public.monthly_expenses(p_org uuid, p_months integer default 12)
returns table (month date, category public.expense_category, total numeric)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', spent_at)::date, category, sum(amount)
    from public.expenses
   where organization_id = p_org
     and spent_at >= (date_trunc('month', current_date) - make_interval(months => greatest(p_months, 1) - 1))::date
   group by 1, 2
   order by 1, 2;
$$;

create or replace function public.cost_per_vehicle(p_org uuid, p_limit integer default 10)
returns table (vehicle_id uuid, plate text, label text, total numeric)
language sql stable security invoker set search_path = public as $$
  select v.id, v.plate, trim(concat_ws(' ', v.brand, v.model)), coalesce(sum(e.amount), 0)
    from public.vehicles v
    left join public.expenses e on e.vehicle_id = v.id
   where v.organization_id = p_org
   group by v.id
  having coalesce(sum(e.amount), 0) > 0
   order by 4 desc
   limit p_limit;
$$;

-- ---------------------------------------------------------------------------
-- New auth user → profile (+ organization when the signup form asked for one)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_org uuid;
  v_trial_days integer;
  v_trial_plan text;
  v_type public.account_type;
begin
  insert into public.profiles (id, email, full_name, locale)
  values (new.id, new.email, nullif(v_meta ->> 'full_name', ''),
          case when v_meta ->> 'locale' in ('fr', 'en') then v_meta ->> 'locale' else 'fr' end)
  on conflict (id) do nothing;

  if nullif(trim(v_meta ->> 'organization_name'), '') is not null then
    begin
      v_type := (v_meta ->> 'account_type')::public.account_type;
    exception when others then
      v_type := 'individual';
    end;
    select (value #>> '{}')::integer into v_trial_days from public.app_config where key = 'trial_days';
    select value #>> '{}' into v_trial_plan from public.app_config where key = 'trial_plan';

    insert into public.organizations (name, account_type, locale, created_by)
    values (left(trim(v_meta ->> 'organization_name'), 120), coalesce(v_type, 'individual'),
            case when v_meta ->> 'locale' in ('fr', 'en') then v_meta ->> 'locale' else 'fr' end, new.id)
    returning id into v_org;
    insert into public.subscriptions (organization_id, plan_id, status, trial_ends_at)
    values (v_org, coalesce(v_trial_plan, 'starter'), 'trialing', now() + make_interval(days => coalesce(v_trial_days, 14)));
    insert into public.organization_members (organization_id, user_id, role) values (v_org, new.id, 'owner');
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.app_config enable row level security;
alter table public.plans enable row level security;
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invitations enable row level security;
alter table public.subscriptions enable row level security;
alter table public.drivers enable row level security;
alter table public.vehicles enable row level security;
alter table public.vehicle_documents enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.expenses enable row level security;
alter table public.qr_codes enable row level security;
alter table public.vehicle_reports enable row level security;
alter table public.scan_history enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

create policy plans_read on public.plans for select using (true);
-- app_config: no policy → only service role (bypasses RLS) can read or write it.

-- profiles: yourself, and people you share an organization with (names in member lists)
create policy profiles_select on public.profiles for select using (
  id = auth.uid() or exists (
    select 1 from public.organization_members a
    join public.organization_members b on a.organization_id = b.organization_id
    where a.user_id = auth.uid() and b.user_id = profiles.id
  )
);
create policy profiles_update on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- organizations: creation goes through create_organization()
create policy organizations_select on public.organizations for select using (public.is_org_member(id));
create policy organizations_update on public.organizations for update using (public.can_admin_org(id)) with check (public.can_admin_org(id));
create policy organizations_delete on public.organizations for delete using (public.has_org_role(id, array['owner']::public.member_role[]));

-- members
create policy members_select on public.organization_members for select using (public.is_org_member(organization_id));
create policy members_update on public.organization_members for update
  using (
    public.can_admin_org(organization_id)
    and (role <> 'owner' or public.has_org_role(organization_id, array['owner']::public.member_role[]))
  )
  with check (
    public.can_admin_org(organization_id)
    -- only an owner can grant or change the owner role
    and (role <> 'owner' or public.has_org_role(organization_id, array['owner']::public.member_role[]))
  );
create policy members_delete on public.organization_members for delete using (
  user_id = auth.uid()   -- leave the organization
  or (public.can_admin_org(organization_id)
      and (role <> 'owner' or public.has_org_role(organization_id, array['owner']::public.member_role[])))
);
-- no insert policy: members are added by create_organization() / accept_invitation()

-- invitations
create policy invitations_select on public.organization_invitations for select using (public.can_admin_org(organization_id));
create policy invitations_insert on public.organization_invitations for insert with check (public.can_admin_org(organization_id) and invited_by = auth.uid());
create policy invitations_delete on public.organization_invitations for delete using (public.can_admin_org(organization_id));

-- subscriptions: read-only for members, written by the Stripe webhook (service role)
create policy subscriptions_select on public.subscriptions for select using (public.is_org_member(organization_id));

-- fleet tables: members read, owner/admin/manager write
do $$
declare t text;
begin
  foreach t in array array['drivers','vehicles','vehicle_documents','maintenance_records','expenses','qr_codes','vehicle_reports']
  loop
    execute format('create policy %I_select on public.%I for select using (public.is_org_member(organization_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (public.can_write_fleet(organization_id))', t, t);
    execute format('create policy %I_update on public.%I for update using (public.can_write_fleet(organization_id)) with check (public.can_write_fleet(organization_id))', t, t);
    execute format('create policy %I_delete on public.%I for delete using (public.can_write_fleet(organization_id))', t, t);
  end loop;
end $$;

create policy scan_history_select on public.scan_history for select using (public.is_org_member(organization_id));
create policy scan_history_insert on public.scan_history for insert with check (public.can_write_fleet(organization_id) and user_id = auth.uid());
create policy scan_history_update on public.scan_history for update using (user_id = auth.uid() and public.can_write_fleet(organization_id));

create policy notifications_select on public.notifications for select using (
  public.is_org_member(organization_id) and (user_id = auth.uid() or (user_id is null and public.can_write_fleet(organization_id)))
);
create policy notifications_update on public.notifications for update using (
  public.is_org_member(organization_id) and (user_id = auth.uid() or (user_id is null and public.can_write_fleet(organization_id)))
);

create policy audit_logs_select on public.audit_logs for select using (public.is_org_member(organization_id));

-- Ownership columns are immutable: a row can never be moved to another organization.
create or replace function public.prevent_org_change()
returns trigger language plpgsql as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'ORGANIZATION_IMMUTABLE' using errcode = 'P0001';
  end if;
  if tg_table_name = 'organization_members' then
    if new.user_id is distinct from old.user_id then
      raise exception 'MEMBER_IMMUTABLE' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['organization_members','organization_invitations','subscriptions','drivers','vehicles','vehicle_documents','maintenance_records','expenses','qr_codes','vehicle_reports','scan_history','notifications']
  loop
    execute format('create trigger %I_org_immutable before update on public.%I for each row execute function public.prevent_org_change()', t, t);
  end loop;
end $$;

revoke all on public.app_config from anon, authenticated;
revoke all on public.audit_logs from anon;
revoke insert, update, delete on public.audit_logs, public.subscriptions, public.plans from authenticated;

-- Functions: helper functions are callable (they only answer about the caller); RPCs need a session.
revoke execute on function public.create_organization(text, public.account_type, text, text) from anon;
revoke execute on function public.accept_invitation(text) from anon;
revoke execute on function public.handle_new_user() from anon, authenticated;
