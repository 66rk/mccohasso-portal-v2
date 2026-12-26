-- MCCOHASSO PRODUCTION SCHEMA, RBAC, RLS, STORAGE & IMMUTABLE AUDIT LOG
create extension if not exists "pgcrypto";

-- 1. Roles & Ministry Mapping (strictly linked to auth.uid())
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  role_code text not null, -- 'president', 'vp', 'pm', 'sg', 'finance', 'education', 'health', 'sports', 'info', 'defense', 'legal', 'social', 'gender', 'parliament', 'student'
  ministry_code text,
  student_reg text,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.ministries (
  code text primary key,
  name_sw text not null,
  name_en text not null,
  officer text not null,
  phone text not null default '',
  reg text not null default '',
  dp_path text default '',
  sig_path text default '',
  auth_user_id uuid unique references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.branding (
  id int primary key default 1,
  banner_path text default '',
  logo_path text default '',
  stamp_path text default '',
  watermark_type text not null default 'text',
  watermark_text text not null default 'MCCOHASSO • OFFICIAL',
  watermark_photo_path text default '',
  marquee_text text not null default 'KARIBU MCCOHASSO • SERIKALI YA WANAFUNZI',
  academic_year text not null default '2026/2027',
  auto_logout_seconds int not null default 300,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.students (
  id bigserial primary key,
  serial int,
  full_name text not null,
  reg text not null unique,
  study_year text not null default 'First Year',
  auth_user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.cases (
  id text primary key,
  ministry text not null references public.ministries(code),
  reg text not null,
  student_name text not null default '',
  category text not null default 'General',
  title text not null,
  description text not null default '',
  is_conf boolean not null default false,
  workflow_stage text not null default 'Submitted', -- Draft, Submitted, Received, In Progress, Under Review, Approved, Rejected, Completed
  student_response text not null default '',
  student_feedback text not null default '',
  doc_path text default '',
  doc_hash text not null default '',
  created_by uuid references auth.users(id),
  created_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.docs (
  ref text primary key,
  owner text not null references public.ministries(code),
  folder text not null default 'General',
  category text not null default 'Official',
  title text not null,
  file_name text not null,
  storage_path text not null,
  mime_type text not null default 'application/pdf',
  file_size bigint not null default 0,
  version int not null default 1,
  approval_status text not null default 'Pending', -- Pending, Approved, Rejected
  sha256_hash text not null default '',
  created_by uuid references auth.users(id),
  created_label text,
  created_at timestamptz not null default now()
);

create table if not exists public.transfers (
  id text primary key,
  from_code text not null references public.ministries(code),
  to_code text not null references public.ministries(code),
  doc_ref text references public.docs(ref) on delete set null,
  note text not null,
  workflow_stage text not null default 'Submitted',
  due_date text default '',
  ack_at text default '',
  created_by uuid references auth.users(id),
  created_label text,
  created_at timestamptz not null default now()
);

-- Idea 2: Parliament
create table if not exists public.parliament_sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  session_date date not null,
  agenda text not null default '',
  minutes text not null default '',
  status text not null default 'Scheduled', -- Scheduled, In Session, Adjourned
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.parliament_motions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.parliament_sessions(id) on delete cascade,
  title text not null,
  summary text not null,
  resolution text not null default '',
  followup_status text not null default 'Pending',
  votes_yes int not null default 0,
  votes_no int not null default 0,
  votes_abstain int not null default 0,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- Idea 4: Finance
create table if not exists public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  tx_type text not null check (tx_type in ('income', 'expense')),
  category text not null,
  amount numeric(14,2) not null check (amount >= 0),
  description text not null,
  receipt_path text default '',
  approval_status text not null default 'Pending', -- Pending, Approved, Rejected
  approved_by uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- Idea 6: Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_role text not null, -- ministry code or 'student' or 'all'
  recipient_reg text default '',
  category text not null,
  title text not null,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Archive & Immutable Audit Log
create table if not exists public.archives (
  id bigserial primary key,
  academic_year text not null,
  snapshot_json jsonb not null default '{}'::jsonb,
  cases_count int not null default 0,
  students_count int not null default 0,
  closed_by uuid references auth.users(id),
  closed_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  actor_uid uuid,
  actor_role text not null,
  action text not null,
  ref text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Helper functions for RLS
create or replace function public.current_role_code()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select role_code from public.user_roles where auth_user_id = auth.uid()), 'anonymous');
$$;

create or replace function public.is_president()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role_code() = 'president';
$$;

create or replace function public.is_gov_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role_code() in ('president', 'info', 'pm', 'sg', 'vp');
$$;

-- Immutable Audit Trigger for sensitive tables
create or replace function public.fn_audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_ref text;
begin
  v_ref := coalesce(new.id::text, old.id::text, '');
  insert into public.audit_logs(id, actor_uid, actor_role, action, ref, metadata)
  values (
    'AUD-' || encode(gen_random_bytes(6), 'hex'),
    auth.uid(),
    public.current_role_code(),
    tg_table_name || '_' || tg_op,
    v_ref,
    jsonb_build_object('schema', tg_table_schema)
  );
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists trg_audit_cases on public.cases;
create trigger trg_audit_cases after insert or update or delete on public.cases
for each row execute function public.fn_audit_trigger();

drop trigger if exists trg_audit_finance on public.finance_transactions;
create trigger trg_audit_finance after insert or update or delete on public.finance_transactions
for each row execute function public.fn_audit_trigger();

drop trigger if exists trg_audit_archives on public.archives;
create trigger trg_audit_archives after insert on public.archives
for each row execute function public.fn_audit_trigger();

-- Enable RLS on all tables
alter table public.user_roles enable row level security;
alter table public.ministries enable row level security;
alter table public.branding enable row level security;
alter table public.students enable row level security;
alter table public.cases enable row level security;
alter table public.docs enable row level security;
alter table public.transfers enable row level security;
alter table public.parliament_sessions enable row level security;
alter table public.parliament_motions enable row level security;
alter table public.finance_transactions enable row level security;
alter table public.notifications enable row level security;
alter table public.archives enable row level security;
alter table public.audit_logs enable row level security;

-- Policies
create policy "roles_self_or_president" on public.user_roles
  for select using (auth_user_id = auth.uid() or public.is_president());

create policy "ministries_read_auth" on public.ministries
  for select using (auth.role() = 'authenticated');

create policy "ministries_update_self_or_pres" on public.ministries
  for update using (auth_user_id = auth.uid() or public.is_president());

create policy "branding_read_auth" on public.branding
  for select using (auth.role() = 'authenticated');

create policy "branding_write_pres_info" on public.branding
  for all using (public.current_role_code() in ('president', 'info'));

create policy "students_read_gov_or_self" on public.students
  for select using (public.is_gov_admin() or auth_user_id = auth.uid());

create policy "students_write_president" on public.students
  for all using (public.is_president());

create policy "cases_select_scoped" on public.cases
  for select using (
    public.is_president()
    or ministry = public.current_role_code()
    or (public.current_role_code() = 'student' and reg = (select student_reg from public.user_roles where auth_user_id = auth.uid()))
  );

create policy "cases_insert_auth" on public.cases
  for insert with check (auth.role() = 'authenticated');

create policy "cases_update_scoped" on public.cases
  for update using (
    public.is_president()
    or ministry = public.current_role_code()
    or (public.current_role_code() = 'student' and reg = (select student_reg from public.user_roles where auth_user_id = auth.uid()))
  );

create policy "docs_select_scoped" on public.docs
  for select using (
    public.is_president()
    or owner = public.current_role_code()
    or exists (select 1 from public.transfers t where t.doc_ref = docs.ref and t.to_code = public.current_role_code())
  );

create policy "docs_insert_auth" on public.docs
  for insert with check (auth.role() = 'authenticated');

create policy "transfers_select_scoped" on public.transfers
  for select using (
    public.is_president() or from_code = public.current_role_code() or to_code = public.current_role_code()
  );

create policy "transfers_insert_auth" on public.transfers
  for insert with check (auth.role() = 'authenticated');

create policy "transfers_update_scoped" on public.transfers
  for update using (public.is_president() or to_code = public.current_role_code());

create policy "parliament_all_auth" on public.parliament_sessions
  for all using (auth.role() = 'authenticated');

create policy "motions_all_auth" on public.parliament_motions
  for all using (auth.role() = 'authenticated');

create policy "finance_select_auth" on public.finance_transactions
  for select using (auth.role() = 'authenticated');

create policy "finance_write_finance_or_pres" on public.finance_transactions
  for all using (public.current_role_code() in ('finance', 'president'));

create policy "notifications_select_scoped" on public.notifications
  for select using (
    recipient_role in ('all', public.current_role_code())
    or (recipient_reg <> '' and recipient_reg = (select student_reg from public.user_roles where auth_user_id = auth.uid()))
  );

create policy "archives_read_auth" on public.archives
  for select using (auth.role() = 'authenticated');

create policy "archives_insert_president" on public.archives
  for insert with check (public.is_president());

create policy "audit_select_president" on public.audit_logs
  for select using (public.is_president());

-- Private Storage Bucket
insert into storage.buckets (id, name, public, file_size_limit)
values ('mccohasso-private', 'mccohasso-private', false, 10485760)
on conflict (id) do nothing;
