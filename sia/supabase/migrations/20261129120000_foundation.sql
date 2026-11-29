-- SIA phase 1: foundation.
-- People and roles, organisations, enquiries, projects and their journey,
-- the outbox for automations, and the audit log. Access is decided here,
-- by Row Level Security, not by the screens.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- types

create type public.app_role as enum ('admin', 'team_lead', 'member', 'editor', 'client');
create type public.enquiry_status as enum ('new', 'call_booked', 'converted', 'closed');
create type public.member_role as enum ('lead', 'member', 'editor');
create type public.outbox_status as enum ('queued', 'sent', 'failed', 'skipped');

-- Every table carries these.
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- tables

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sector text,
  country text default 'Nigeria',
  logo_path text,
  logo_permission boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

-- Everyone with (or about to get) a login. user_id links to auth.users once
-- the account exists; it is filled in automatically by email.
create table public.people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  email text not null unique check (email = lower(email)),
  full_name text not null,
  phone text,
  role public.app_role not null,
  title text,
  organisation_id uuid references public.organisations (id) on delete set null,
  whatsapp_opt_in boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  status public.enquiry_status not null default 'new',
  contact_name text not null,
  organisation_name text,
  email text not null,
  phone text,
  sector text,
  services text[] not null default '{}',
  budget_range text,
  message text not null,
  requested_call_at timestamp,          -- as the visitor picked it, West Africa Time
  requested_call_label text,
  confirmed_call_at timestamptz,
  whatsapp_opt_in boolean not null default false,
  source text not null default 'website',
  owner_id uuid references public.people (id) on delete set null,
  lead_id uuid references public.people (id) on delete set null,
  project_id uuid,                      -- set when converted
  closed_reason text,
  submitter_ip inet,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index enquiries_status_idx on public.enquiries (status, created_at desc);
create index enquiries_email_idx on public.enquiries (lower(email), created_at desc);

-- Stages: 0 Enquiry, 1 Discovery call, 2 Proposal, 3 Contracted,
-- 4 In production, 5 Review, 6 Delivered, 7 Aftercare.
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id),
  enquiry_id uuid references public.enquiries (id) on delete set null,
  title text not null,
  service text,
  brief text,
  audience text,
  success_measure text,
  stage smallint not null default 1 check (stage between 0 and 7),
  lead_id uuid references public.people (id) on delete set null,
  due_on date,
  -- Gate fields. Set only by the signing and payment functions (later phases).
  agreement_signed_at timestamptz,
  deposit_paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
alter table public.enquiries
  add constraint enquiries_project_fk foreign key (project_id) references public.projects (id) on delete set null;

-- Money lives apart from the project row, because Row Level Security works on
-- whole rows: members and editors can see a project but never its fee.
create table public.project_finance (
  project_id uuid primary key references public.projects (id) on delete cascade,
  fee_kobo bigint check (fee_kobo >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

create table public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  role public.member_role not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  primary key (project_id, person_id)
);

create table public.stage_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  from_stage smallint,
  to_stage smallint not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

-- Every automated message is queued here first, then sent by send-notification.
create table public.outbox (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  channel text not null check (channel in ('email', 'whatsapp', 'in_app')),
  to_email text,
  to_person uuid references public.people (id) on delete set null,
  template text not null,
  payload jsonb not null default '{}',
  status public.outbox_status not null default 'queued',
  attempts int not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index outbox_status_idx on public.outbox (status, created_at);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor uuid,
  action text not null,
  table_name text not null,
  row_id uuid,
  old_row jsonb,
  new_row jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_row_idx on public.audit_log (table_name, row_id);

do $$
declare t text;
begin
  foreach t in array array['organisations','people','enquiries','projects','project_finance','project_members','stage_events','outbox'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers
-- security definer so policies can call them without recursing into RLS.

create or replace function public.current_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from people where user_id = auth.uid() and active
$$;

create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from people where user_id = auth.uid() and active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() = 'admin', false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.current_app_role() in ('admin', 'team_lead', 'member'), false)
$$;

-- True for admins, project members (lead, member, editor) and the client
-- organisation's contacts.
create or replace function public.can_see_project(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or exists (select 1 from project_members m
               where m.project_id = p_project and m.person_id = public.current_person_id())
    or exists (select 1 from projects pr join people p on p.organisation_id = pr.organisation_id
               where pr.id = p_project and p.user_id = auth.uid() and p.active and p.role = 'client')
$$;

-- Fees: admins, the project's lead, and the client organisation's contacts.
create or replace function public.can_see_fee(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin()
    or exists (select 1 from project_members m
               where m.project_id = p_project and m.person_id = public.current_person_id() and m.role = 'lead')
    or exists (select 1 from projects pr join people p on p.organisation_id = pr.organisation_id
               where pr.id = p_project and p.user_id = auth.uid() and p.active and p.role = 'client')
$$;

-- Links a new auth account to its people row by email.
create or replace function public.link_person_to_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update people set user_id = new.id where email = lower(new.email) and user_id is null;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.link_person_to_user();

-- ---------------------------------------------------------------- audit

create or replace function public.audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  r := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  insert into audit_log (actor, action, table_name, row_id, old_row, new_row)
  values (
    auth.uid(), lower(tg_op), tg_table_name,
    coalesce(r ->> 'id', r ->> 'project_id')::uuid,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['organisations','people','enquiries','projects','project_finance','stage_events'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- automations

-- New website enquiry: booking confirmation to the visitor, alert to admins.
create or replace function public.on_enquiry_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into outbox (event, channel, to_email, template, payload)
  values ('enquiry_received', 'email', new.email, 'booking_confirmation',
          jsonb_build_object('enquiry_id', new.id, 'name', new.contact_name, 'requested_call', new.requested_call_label));

  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'enquiry_received', 'email', p.email, p.id, 'new_enquiry_alert',
         jsonb_build_object('enquiry_id', new.id, 'organisation', new.organisation_name, 'name', new.contact_name)
  from people p where p.role = 'admin' and p.active;
  return new;
end $$;
create trigger enquiries_after_insert after insert on public.enquiries
  for each row execute function public.on_enquiry_insert();

-- ---------------------------------------------------------------- actions

-- The only way a project changes stage. Gate 1: no Contracted without a fully
-- signed agreement. Gate 2: no production without a paid deposit.
create or replace function public.advance_stage(p_project uuid, p_to smallint, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare pr projects;
begin
  if not (public.is_admin() or exists (
    select 1 from project_members m where m.project_id = p_project
      and m.person_id = public.current_person_id() and m.role = 'lead')) then
    raise exception 'Only an admin or the project lead can move a project' using errcode = '42501';
  end if;
  select * into pr from projects where id = p_project for update;
  if not found then raise exception 'Project not found'; end if;
  if p_to < 0 or p_to > 7 then raise exception 'Stage must be between 0 and 7'; end if;
  if p_to >= 3 and pr.agreement_signed_at is null then
    raise exception 'Gate 1: the agreement must be fully signed before the project is Contracted';
  end if;
  if p_to >= 4 and pr.deposit_paid_at is null then
    raise exception 'Gate 2: the deposit must be paid before production starts';
  end if;
  if p_to = pr.stage then return; end if;

  update projects set stage = p_to where id = p_project;
  insert into stage_events (project_id, from_stage, to_stage, note, created_by)
  values (p_project, pr.stage, p_to, p_note, auth.uid());
  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'stage_changed', 'email', p.email, p.id, 'stage_update',
         jsonb_build_object('project_id', p_project, 'title', pr.title, 'from', pr.stage, 'to', p_to)
  from people p where p.organisation_id = pr.organisation_id and p.role = 'client' and p.active;
end $$;

-- Admin confirms the discovery call: creates the organisation, the client
-- contact and a project at stage 1 (Discovery call), assigns the owner and
-- lead, and queues the confirmation and invitation. The account itself is
-- created by the server (it needs the service key); see invite flow.
create or replace function public.confirm_enquiry_call(
  p_enquiry uuid, p_call_at timestamptz, p_owner uuid, p_lead uuid
) returns uuid language plpgsql security definer set search_path = public as $$
declare e enquiries; org_id uuid; client_id uuid; proj_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can confirm calls' using errcode = '42501';
  end if;
  select * into e from enquiries where id = p_enquiry for update;
  if not found then raise exception 'Enquiry not found'; end if;
  if e.status not in ('new', 'call_booked') then
    raise exception 'This enquiry is already %', e.status;
  end if;
  if p_call_at is null then raise exception 'Pick a call time'; end if;

  -- Organisation: reuse by name, or create.
  select id into org_id from organisations
   where lower(name) = lower(coalesce(e.organisation_name, e.contact_name)) limit 1;
  if org_id is null then
    insert into organisations (name, sector, created_by)
    values (coalesce(e.organisation_name, e.contact_name), e.sector, auth.uid())
    returning id into org_id;
  end if;

  -- Client contact: reuse by email, or create.
  select id into client_id from people where email = lower(e.email);
  if client_id is null then
    insert into people (email, full_name, phone, role, organisation_id, whatsapp_opt_in, created_by)
    values (lower(e.email), e.contact_name, e.phone, 'client', org_id, e.whatsapp_opt_in, auth.uid())
    returning id into client_id;
  end if;

  -- Project at Discovery call.
  if e.project_id is null then
    insert into projects (organisation_id, enquiry_id, title, service, brief, stage, lead_id, created_by)
    values (org_id, e.id,
            coalesce(e.organisation_name, e.contact_name) || ': ' || coalesce(e.services[1], 'New project'),
            e.services[1], e.message, 1, p_lead, auth.uid())
    returning id into proj_id;
    insert into stage_events (project_id, from_stage, to_stage, note, created_by)
    values (proj_id, 0, 1, 'Discovery call confirmed', auth.uid());
  else
    proj_id := e.project_id;
    update projects set lead_id = p_lead where id = proj_id;
  end if;

  if p_lead is not null then
    insert into project_members (project_id, person_id, role, created_by)
    values (proj_id, p_lead, 'lead', auth.uid())
    on conflict (project_id, person_id) do update set role = 'lead';
  end if;
  if p_owner is not null and p_owner is distinct from p_lead then
    insert into project_members (project_id, person_id, role, created_by)
    values (proj_id, p_owner, 'member', auth.uid())
    on conflict do nothing;
  end if;

  update enquiries set status = 'call_booked', confirmed_call_at = p_call_at,
         owner_id = p_owner, lead_id = p_lead, project_id = proj_id
   where id = e.id;

  insert into outbox (event, channel, to_email, to_person, template, payload) values
    ('call_confirmed', 'email', lower(e.email), client_id, 'call_confirmed',
     jsonb_build_object('enquiry_id', e.id, 'project_id', proj_id, 'call_at', p_call_at, 'name', e.contact_name)),
    ('client_invited', 'email', lower(e.email), client_id, 'client_invite',
     jsonb_build_object('project_id', proj_id, 'name', e.contact_name));
  if e.whatsapp_opt_in and e.phone is not null then
    insert into outbox (event, channel, to_person, template, payload)
    values ('call_confirmed', 'whatsapp', client_id, 'call_confirmed',
            jsonb_build_object('call_at', p_call_at, 'phone', e.phone));
  end if;
  return proj_id;
end $$;

create or replace function public.close_enquiry(p_enquiry uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can close enquiries' using errcode = '42501';
  end if;
  update enquiries set status = 'closed', closed_reason = p_reason
   where id = p_enquiry and status in ('new', 'call_booked');
  if not found then raise exception 'Enquiry not found or already closed'; end if;
end $$;

-- ---------------------------------------------------------------- row level security

alter table public.organisations enable row level security;
alter table public.people enable row level security;
alter table public.enquiries enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_finance enable row level security;
alter table public.stage_events enable row level security;
alter table public.outbox enable row level security;
alter table public.audit_log enable row level security;

-- Organisations: admins; staff and editors on one of its projects; its own contacts.
create policy "read organisations" on public.organisations for select to authenticated
  using (public.is_admin()
    or exists (select 1 from projects pr where pr.organisation_id = organisations.id and public.can_see_project(pr.id)));
create policy "admin writes organisations" on public.organisations for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- People: yourself; admins everyone; staff see the team; everyone sees the
-- people on projects they can see.
create policy "read people" on public.people for select to authenticated
  using (user_id = auth.uid()
    or public.is_admin()
    or (public.is_staff() and role in ('admin', 'team_lead', 'member'))
    or exists (select 1 from project_members m where m.person_id = people.id and public.can_see_project(m.project_id)));
create policy "admin writes people" on public.people for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Enquiries: admin only. Website submissions arrive through submit-enquiry.
create policy "admin reads enquiries" on public.enquiries for select to authenticated
  using (public.is_admin());
create policy "admin updates enquiries" on public.enquiries for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Projects: anyone allowed to see them. Changes go through functions or admin.
create policy "read own projects" on public.projects for select to authenticated
  using (public.can_see_project(id));
create policy "admin writes projects" on public.projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "read fees" on public.project_finance for select to authenticated
  using (public.can_see_fee(project_id));
create policy "admin writes fees" on public.project_finance for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "read project members" on public.project_members for select to authenticated
  using (public.can_see_project(project_id));
create policy "admin writes project members" on public.project_members for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Journey timeline: readable with the project; written only by advance_stage().
create policy "read stage events" on public.stage_events for select to authenticated
  using (public.can_see_project(project_id));

create policy "admin reads outbox" on public.outbox for select to authenticated
  using (public.is_admin());
create policy "admin reads audit log" on public.audit_log for select to authenticated
  using (public.is_admin());

-- Nothing is granted to anonymous visitors.
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.current_person_id(), public.current_app_role(), public.is_admin(),
  public.is_staff(), public.can_see_project(uuid), public.can_see_fee(uuid), public.advance_stage(uuid, smallint, text),
  public.confirm_enquiry_call(uuid, timestamptz, uuid, uuid), public.close_enquiry(uuid, text)
  to authenticated;
