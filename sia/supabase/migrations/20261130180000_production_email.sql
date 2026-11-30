-- SIA phase 4: the production workspace, and sending the queued emails.
--
-- Production (UI/UX journey step 7): once a project is Contracted, its lead
-- plans deliverables, tasks and shoot days, picks the crew, and logs costs.
-- On set, crew tick their tasks from a phone.
--
--   deliverables  everyone on the project, and the client, sees them
--   shoots        everyone on the project, and the client, sees them
--   tasks         OAZI people and editors on the project; not the client
--   costs         admins and the project lead only (money)
--
-- Email: every message already waits in the outbox. pg_cron calls the
-- send-outbox Edge Function every minute; it claims a batch, sends each,
-- and reports back. Failures retry with back-off, then stop at 5 tries.

create type public.deliverable_status as enum ('planned', 'shooting', 'editing', 'in_review', 'approved', 'delivered');
create type public.shoot_status as enum ('planned', 'done', 'cancelled');

-- ---------------------------------------------------------------- tables

create table public.deliverables (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  format text,
  due_on date,
  status public.deliverable_status not null default 'planned',
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index deliverables_project_idx on public.deliverables (project_id, position);

create table public.shoots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (length(trim(title)) > 0),
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  notes text,
  status public.shoot_status not null default 'planned',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  check (ends_at is null or ends_at >= starts_at)
);
create index shoots_starts_idx on public.shoots (starts_at);
create index shoots_project_idx on public.shoots (project_id, starts_at);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  deliverable_id uuid references public.deliverables (id) on delete set null,
  shoot_id uuid references public.shoots (id) on delete set null,
  title text not null check (length(trim(title)) > 0),
  assignee_id uuid references public.people (id) on delete set null,
  due_on date,
  done_at timestamptz,
  done_by uuid references public.people (id) on delete set null,
  position smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index tasks_project_idx on public.tasks (project_id, done_at nulls first, position);
create index tasks_assignee_idx on public.tasks (assignee_id) where done_at is null;

create table public.costs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  shoot_id uuid references public.shoots (id) on delete set null,
  label text not null check (length(trim(label)) > 0),
  category text not null default 'other'
    check (category in ('transport', 'equipment', 'crew', 'location', 'food', 'accommodation', 'other')),
  amount_kobo bigint not null check (amount_kobo > 0),
  spent_on date not null default (now() at time zone 'Africa/Lagos')::date,
  note text,
  logged_by uuid references public.people (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index costs_project_idx on public.costs (project_id, spent_on desc);

do $$
declare t text;
begin
  foreach t in array array['deliverables','shoots','tasks','costs'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers

-- OAZI people and editors on the project (not the client).
create or replace function public.is_project_crew(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from project_members m
    where m.project_id = p_project and m.person_id = public.current_person_id())
$$;

-- Production only starts once the agreement is signed.
create or replace function public.require_production(p_project uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from projects where id = p_project and stage >= 3) then
    raise exception 'Production planning opens once the agreement is signed' using errcode = '22023';
  end if;
end $$;

-- ---------------------------------------------------------------- access rules

alter table public.deliverables enable row level security;
alter table public.shoots enable row level security;
alter table public.tasks enable row level security;
alter table public.costs enable row level security;

create policy "read deliverables" on public.deliverables for select to authenticated
  using (public.can_see_project(project_id));
create policy "lead writes deliverables" on public.deliverables for all to authenticated
  using (public.is_project_lead(project_id)) with check (public.is_project_lead(project_id));

create policy "read shoots" on public.shoots for select to authenticated
  using (public.can_see_project(project_id));
create policy "lead writes shoots" on public.shoots for all to authenticated
  using (public.is_project_lead(project_id)) with check (public.is_project_lead(project_id));

create policy "crew reads tasks" on public.tasks for select to authenticated
  using (public.is_project_crew(project_id));
create policy "lead writes tasks" on public.tasks for all to authenticated
  using (public.is_project_lead(project_id)) with check (public.is_project_lead(project_id));

create policy "lead reads costs" on public.costs for select to authenticated
  using (public.is_project_lead(project_id));
create policy "lead writes costs" on public.costs for all to authenticated
  using (public.is_project_lead(project_id)) with check (public.is_project_lead(project_id));

-- Planning rows are only created once the project is Contracted.
create or replace function public.production_insert_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_production(new.project_id);
  return new;
end $$;
create trigger deliverables_guard before insert on public.deliverables for each row execute function public.production_insert_guard();
create trigger shoots_guard before insert on public.shoots for each row execute function public.production_insert_guard();
create trigger tasks_guard before insert on public.tasks for each row execute function public.production_insert_guard();
create trigger costs_guard before insert on public.costs for each row execute function public.production_insert_guard();

-- A task's assignee must be on the project; a cost records who logged it.
create or replace function public.tasks_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and not exists (
    select 1 from project_members where project_id = new.project_id and person_id = new.assignee_id) then
    raise exception 'Add this person to the project team first' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger tasks_check before insert or update on public.tasks for each row execute function public.tasks_check();

create or replace function public.costs_logged_by() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.logged_by := coalesce(public.current_person_id(), new.logged_by);
  return new;
end $$;
create trigger costs_logged_by before insert on public.costs for each row execute function public.costs_logged_by();

-- ---------------------------------------------------------------- actions

-- Anyone on the crew ticks a task (or un-ticks it). Only the done fields change.
create or replace function public.set_task_done(p_task uuid, p_done boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  select * into t from tasks where id = p_task;
  if t.id is null or not public.is_project_crew(t.project_id) then
    raise exception 'Task not found' using errcode = '42501';
  end if;
  update tasks
     set done_at = case when p_done then coalesce(done_at, now()) end,
         done_by = case when p_done then coalesce(done_by, public.current_person_id()) end
   where id = p_task;
end $$;

-- Admin or the project lead adds someone to the team. Only an admin can
-- make someone the lead. Clients are never project members.
create or replace function public.add_project_member(p_project uuid, p_person uuid, p_role public.member_role)
returns void language plpgsql security definer set search_path = public as $$
declare who people;
begin
  if not public.is_project_lead(p_project) then
    raise exception 'Only an admin or the project lead can change the team' using errcode = '42501';
  end if;
  if p_role = 'lead' and not public.is_admin() then
    raise exception 'Only an admin can choose the project lead' using errcode = '42501';
  end if;
  select * into who from people where id = p_person and active;
  if who.id is null or who.role = 'client' then
    raise exception 'Choose an active team member or editor' using errcode = '22023';
  end if;
  if (who.role = 'editor') <> (p_role = 'editor') then
    raise exception 'Partner editors join as editors; OAZI people as lead or member' using errcode = '22023';
  end if;
  if p_role = 'lead' then
    update project_members set role = 'member' where project_id = p_project and role = 'lead' and person_id <> p_person;
    update projects set lead_id = p_person where id = p_project;
  end if;
  insert into project_members (project_id, person_id, role) values (p_project, p_person, p_role)
  on conflict (project_id, person_id) do update set role = excluded.role;

  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'added_to_project', 'email', who.email, who.id, 'added_to_project',
         jsonb_build_object('project_id', p_project, 'role', p_role)
  where who.id <> coalesce(public.current_person_id(), '00000000-0000-0000-0000-000000000000'::uuid);
end $$;

create or replace function public.remove_project_member(p_project uuid, p_person uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r member_role;
begin
  if not public.is_project_lead(p_project) then
    raise exception 'Only an admin or the project lead can change the team' using errcode = '42501';
  end if;
  select role into r from project_members where project_id = p_project and person_id = p_person;
  if r = 'lead' and not public.is_admin() then
    raise exception 'Only an admin can remove the project lead' using errcode = '42501';
  end if;
  update tasks set assignee_id = null where project_id = p_project and assignee_id = p_person and done_at is null;
  delete from project_members where project_id = p_project and person_id = p_person;
  if r = 'lead' then
    update projects set lead_id = null where id = p_project;
  end if;
end $$;

-- People a lead can add: active OAZI staff and partner editors.
create or replace function public.assignable_people(p_project uuid)
returns table (id uuid, full_name text, role public.app_role, title text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_project_lead(p_project) then
    raise exception 'Only an admin or the project lead can change the team' using errcode = '42501';
  end if;
  return query
    select p.id, p.full_name, p.role, p.title from people p
    where p.active and p.role <> 'client'
    order by p.full_name;
end $$;

-- ---------------------------------------------------------------- notifications

-- New or moved shoot days: tell the crew and the client.
create or replace function public.shoots_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare tmpl text;
begin
  if tg_op = 'INSERT' then
    tmpl := 'shoot_scheduled';
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    tmpl := 'shoot_cancelled';
  elsif new.status = 'planned' and (new.starts_at is distinct from old.starts_at or new.location is distinct from old.location) then
    tmpl := 'shoot_updated';
  else
    return new;
  end if;
  insert into outbox (event, channel, to_email, to_person, template, payload)
  select tmpl, 'email', x.email, x.id, tmpl,
         jsonb_build_object('shoot_id', new.id, 'project_id', new.project_id)
  from people x
  where x.active
    and x.id <> coalesce(public.current_person_id(), '00000000-0000-0000-0000-000000000000'::uuid)
    and (exists (select 1 from project_members m where m.project_id = new.project_id and m.person_id = x.id)
         or (x.role = 'client' and x.organisation_id = (select organisation_id from projects where id = new.project_id)));
  return new;
end $$;
create trigger shoots_notify after insert or update on public.shoots for each row execute function public.shoots_notify();

-- A task given to someone else: tell them.
create or replace function public.tasks_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null and new.done_at is null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and new.assignee_id <> coalesce(public.current_person_id(), '00000000-0000-0000-0000-000000000000'::uuid) then
    insert into outbox (event, channel, to_email, to_person, template, payload)
    select 'task_assigned', 'email', x.email, x.id, 'task_assigned',
           jsonb_build_object('task_id', new.id, 'project_id', new.project_id)
    from people x where x.id = new.assignee_id and x.active;
  end if;
  return new;
end $$;
create trigger tasks_notify after insert or update on public.tasks for each row execute function public.tasks_notify();

-- ---------------------------------------------------------------- grants

revoke execute on function public.is_project_crew(uuid), public.require_production(uuid), public.set_task_done(uuid, boolean),
  public.add_project_member(uuid, uuid, public.member_role), public.remove_project_member(uuid, uuid),
  public.assignable_people(uuid) from public, anon;
grant execute on function public.is_project_crew(uuid), public.set_task_done(uuid, boolean),
  public.add_project_member(uuid, uuid, public.member_role), public.remove_project_member(uuid, uuid),
  public.assignable_people(uuid) to authenticated;
revoke execute on function public.production_insert_guard(), public.tasks_check(), public.costs_logged_by(),
  public.shoots_notify(), public.tasks_notify() from public, anon, authenticated;

-- Crew change the done fields only through set_task_done.
revoke update on public.tasks from authenticated;
grant update (title, assignee_id, due_on, deliverable_id, shoot_id, position) on public.tasks to authenticated;

-- ================================================================ email sending

alter table public.outbox
  add column next_attempt_at timestamptz not null default now(),
  add column locked_until timestamptz,
  add column provider_id text;
create index outbox_due_idx on public.outbox (next_attempt_at) where status = 'queued' and channel = 'email';

-- SERVER ONLY. Claims up to p_limit due emails for 5 minutes. Emails that
-- waited more than 3 days (for example, queued before sending was switched
-- on) are skipped rather than sent late.
create or replace function public.claim_outbox(p_limit int default 20)
returns setof public.outbox language plpgsql security definer set search_path = public as $$
begin
  update outbox set status = 'skipped', last_error = 'Too old to send (queued over 3 days ago)'
   where status = 'queued' and channel = 'email' and created_at < now() - interval '3 days';
  return query
    update outbox o set locked_until = now() + interval '5 minutes', attempts = o.attempts + 1
     where o.id in (
       select id from outbox
        where status = 'queued' and channel = 'email' and next_attempt_at <= now()
          and (locked_until is null or locked_until < now())
        order by created_at
        limit greatest(1, least(p_limit, 50))
        for update skip locked)
    returning o.*;
end $$;

-- SERVER ONLY. Records how a send went. Retries after 1, 4, 9, 16 minutes.
create or replace function public.finish_outbox(p_id uuid, p_ok boolean, p_error text default null, p_provider_id text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_ok then
    update outbox set status = 'sent', sent_at = now(), locked_until = null, last_error = null, provider_id = p_provider_id
     where id = p_id;
  else
    update outbox
       set status = case when attempts >= 5 or p_error like 'permanent:%' then 'failed'::outbox_status else 'queued'::outbox_status end,
           last_error = left(p_error, 500),
           locked_until = null,
           next_attempt_at = now() + make_interval(mins => attempts * attempts)
     where id = p_id;
  end if;
end $$;

-- Admin: send a failed or skipped email again.
create or replace function public.retry_outbox(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only an admin can resend messages' using errcode = '42501';
  end if;
  update outbox set status = 'queued', attempts = 0, next_attempt_at = now(), locked_until = null, last_error = null,
                    created_at = case when created_at < now() - interval '3 days' then now() else created_at end
   where id = p_id and channel = 'email' and status in ('failed', 'skipped');
end $$;

-- The cron job and the Edge Function share a random secret kept in Vault, so
-- only this database can start a send run. It never leaves the database.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'sia_outbox_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'sia_outbox_secret', 'Shared by pg_cron and send-outbox');
  end if;
end $$;

-- SERVER ONLY. The Edge Function checks the secret it was called with.
create or replace function public.outbox_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_secret = (select decrypted_secret from vault.decrypted_secrets where name = 'sia_outbox_secret'), false)
$$;

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- Called every minute. Does nothing unless an email is due, and nothing until
-- the Functions address is stored in Vault as 'sia_functions_url'.
create or replace function public.kick_outbox() returns void
language plpgsql security definer set search_path = public as $$
declare base text; s text;
begin
  if not exists (select 1 from outbox where status = 'queued' and channel = 'email' and next_attempt_at <= now()
                 and (locked_until is null or locked_until < now())) then
    return;
  end if;
  select decrypted_secret into base from vault.decrypted_secrets where name = 'sia_functions_url';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'sia_outbox_secret';
  if base is null or s is null then
    return;
  end if;
  perform net.http_post(
    url := rtrim(base, '/') || '/send-outbox',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-outbox-secret', s),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end $$;

revoke execute on function public.claim_outbox(int), public.finish_outbox(uuid, boolean, text, text),
  public.outbox_secret_ok(text), public.kick_outbox() from public, anon, authenticated;
grant execute on function public.claim_outbox(int), public.finish_outbox(uuid, boolean, text, text),
  public.outbox_secret_ok(text) to service_role;
revoke execute on function public.retry_outbox(uuid) from public, anon;
grant execute on function public.retry_outbox(uuid) to authenticated;

select cron.schedule('sia-send-outbox', '* * * * *', 'select public.kick_outbox()');
