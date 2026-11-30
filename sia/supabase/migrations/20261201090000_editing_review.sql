-- SIA phase 5: editing and review (UI/UX journey steps 8 and 9).
--
--   1. The lead briefs an editor on a deliverable: brief, footage link, due
--      date. The editor sees only their own jobs.
--   2. The editor cuts outside SIA and returns a review link (v1, v2, ...).
--   3. The lead watches it and either sends it to the client or asks the
--      editor for changes.
--   4. The client approves or requests changes in one tap. Approval marks
--      the deliverable Approved.
--
-- The first version sent to a client moves the project from In production
-- to Review. Every step emails the next person.

create type public.edit_job_status as enum ('briefed', 'internal_review', 'client_review', 'changes_requested', 'approved');
create type public.version_status as enum ('submitted', 'sent_to_client', 'changes_requested', 'approved', 'superseded');

create table public.edit_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  deliverable_id uuid not null unique references public.deliverables (id) on delete cascade,
  editor_id uuid references public.people (id) on delete set null,
  brief text not null check (length(trim(brief)) > 0),
  footage_url text check (footage_url is null or footage_url ~* '^https://'),
  due_on date,
  status public.edit_job_status not null default 'briefed',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index edit_jobs_editor_idx on public.edit_jobs (editor_id, status);
create index edit_jobs_project_idx on public.edit_jobs (project_id);

create table public.versions (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.edit_jobs (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  deliverable_id uuid not null references public.deliverables (id) on delete cascade,
  number smallint not null,
  review_url text not null check (review_url ~* '^https://'),
  editor_note text,
  status public.version_status not null default 'submitted',
  client_note text,              -- client's reason for changes
  submitted_by uuid references public.people (id) on delete set null,
  sent_at timestamptz,           -- when it went to the client
  responded_at timestamptz,
  responded_by uuid references public.people (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (job_id, number)
);
create index versions_job_idx on public.versions (job_id, number desc);
create index versions_project_idx on public.versions (project_id, status);

-- The lead's notes on a version (to the editor, or for the record). Kept
-- apart from versions because clients can read version rows.
create table public.version_notes (
  version_id uuid primary key references public.versions (id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

do $$
declare t text;
begin
  foreach t in array array['edit_jobs','versions','version_notes'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- access rules
-- OAZI crew on the project see every job; an editor sees only their own.
-- Clients see versions once they have been sent to them, never jobs.

alter table public.edit_jobs enable row level security;
alter table public.versions enable row level security;
alter table public.version_notes enable row level security;

create or replace function public.can_see_job(p_job uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from edit_jobs j
    where j.id = p_job
      and (j.editor_id = public.current_person_id()
           or (public.is_project_crew(j.project_id) and coalesce(public.current_app_role() <> 'editor', false))))
$$;

create policy "read edit jobs" on public.edit_jobs for select to authenticated
  using (public.can_see_job(id));
create policy "lead updates edit jobs" on public.edit_jobs for update to authenticated
  using (public.is_project_lead(project_id)) with check (public.is_project_lead(project_id));
revoke update on public.edit_jobs from authenticated;
grant update (brief, footage_url, due_on) on public.edit_jobs to authenticated;

create policy "read versions" on public.versions for select to authenticated
  using (public.can_see_job(job_id)
         or (public.is_project_client(project_id) and sent_at is not null));

create policy "crew reads version notes" on public.version_notes for select to authenticated
  using (public.can_see_job((select job_id from public.versions v where v.id = version_id)));

-- ---------------------------------------------------------------- helpers

-- Leads of a project (falls back to admins when there is no lead).
create or replace function public.project_leads(p_project uuid) returns setof public.people
language sql stable security definer set search_path = public as $$
  select p.* from people p join project_members m on m.person_id = p.id
   where m.project_id = p_project and m.role = 'lead' and p.active
  union
  select p.* from people p
   where p.role = 'admin' and p.active
     and not exists (select 1 from project_members m join people l on l.id = m.person_id
                     where m.project_id = p_project and m.role = 'lead' and l.active)
$$;

create or replace function public.queue_email(p_template text, p_person public.people, p_payload jsonb) returns void
language sql security definer set search_path = public as $$
  insert into outbox (event, channel, to_email, to_person, template, payload)
  select p_template, 'email', (p_person).email, (p_person).id, p_template, p_payload
  where (p_person).id is not null
    and (p_person).id is distinct from public.current_person_id()
$$;

-- ---------------------------------------------------------------- actions

-- Lead briefs someone on the crew (usually a partner editor) on a deliverable.
-- Briefing again replaces the editor, brief and footage link.
create or replace function public.brief_editor(p_deliverable uuid, p_editor uuid, p_brief text, p_footage_url text, p_due_on date)
returns uuid language plpgsql security definer set search_path = public as $$
declare d deliverables; ed people; job_id uuid;
begin
  select * into d from deliverables where id = p_deliverable;
  if d.id is null or not public.is_project_lead(d.project_id) then
    raise exception 'Only an admin or the project lead can brief an editor' using errcode = '42501';
  end if;
  select * into ed from people where id = p_editor and active and role <> 'client';
  if ed.id is null or not exists (select 1 from project_members where project_id = d.project_id and person_id = p_editor) then
    raise exception 'Add the editor to the project team first' using errcode = '22023';
  end if;
  if coalesce(trim(p_brief), '') = '' then
    raise exception 'Write the brief' using errcode = '22023';
  end if;
  if p_footage_url is not null and p_footage_url !~* '^https://' then
    raise exception 'The footage link must start with https://' using errcode = '22023';
  end if;

  insert into edit_jobs (project_id, deliverable_id, editor_id, brief, footage_url, due_on)
  values (d.project_id, d.id, p_editor, trim(p_brief), nullif(trim(p_footage_url), ''), p_due_on)
  on conflict (deliverable_id) do update
    set editor_id = excluded.editor_id, brief = excluded.brief, footage_url = excluded.footage_url, due_on = excluded.due_on
  returning id into job_id;

  update deliverables set status = 'editing' where id = d.id and status in ('planned', 'shooting');
  perform public.queue_email('edit_brief', ed, jsonb_build_object('job_id', job_id, 'project_id', d.project_id));
  return job_id;
end $$;

-- The assigned editor (or the lead) returns a review link.
create or replace function public.submit_version(p_job uuid, p_review_url text, p_note text)
returns uuid language plpgsql security definer set search_path = public as $$
declare j edit_jobs; n smallint; v_id uuid; l people;
begin
  select * into j from edit_jobs where id = p_job;
  if j.id is null or not (j.editor_id = public.current_person_id() or public.is_project_lead(j.project_id)) then
    raise exception 'Only the editor on this job can send a version' using errcode = '42501';
  end if;
  if j.status = 'approved' then
    raise exception 'This deliverable is already approved' using errcode = '22023';
  end if;
  if coalesce(p_review_url, '') !~* '^https://' then
    raise exception 'Paste the review link (it must start with https://)' using errcode = '22023';
  end if;
  -- Versions still waiting for a review are replaced; reviewed ones keep
  -- their feedback in the history.
  update versions set status = 'superseded' where job_id = p_job and status in ('submitted', 'sent_to_client');
  select coalesce(max(number), 0) + 1 into n from versions where job_id = p_job;
  insert into versions (job_id, project_id, deliverable_id, number, review_url, editor_note, submitted_by)
  values (p_job, j.project_id, j.deliverable_id, n, trim(p_review_url), nullif(trim(p_note), ''), public.current_person_id())
  returning id into v_id;
  update edit_jobs set status = 'internal_review' where id = p_job;
  for l in select * from public.project_leads(j.project_id) loop
    perform public.queue_email('version_submitted', l, jsonb_build_object('job_id', p_job, 'version_id', v_id, 'project_id', j.project_id));
  end loop;
  return v_id;
end $$;

-- The lead sends a version to the client, or back to the editor with notes.
create or replace function public.review_version(p_version uuid, p_send boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v versions; j edit_jobs; ed people; c people;
begin
  select * into v from versions where id = p_version;
  if v.id is null or not public.is_project_lead(v.project_id) then
    raise exception 'Only an admin or the project lead can review versions' using errcode = '42501';
  end if;
  if v.status <> 'submitted' then
    raise exception 'This version has already been reviewed' using errcode = '22023';
  end if;
  select * into j from edit_jobs where id = v.job_id;
  select * into ed from people where id = j.editor_id;

  if p_send then
    update versions set status = 'sent_to_client', sent_at = now() where id = v.id;
    if coalesce(trim(p_note), '') <> '' then
      insert into version_notes (version_id, note) values (v.id, trim(p_note))
      on conflict (version_id) do update set note = excluded.note;
    end if;
    update edit_jobs set status = 'client_review' where id = j.id;
    update deliverables set status = 'in_review' where id = j.deliverable_id;
    perform public.system_move_stage(v.project_id, 4::smallint, 5::smallint, 'First cut sent to the client for review');
    for c in select x.* from people x join projects pr on pr.organisation_id = x.organisation_id
              where pr.id = v.project_id and x.role = 'client' and x.active loop
      perform public.queue_email('review_ready', c, jsonb_build_object('version_id', v.id, 'job_id', j.id, 'project_id', v.project_id));
    end loop;
  else
    if coalesce(trim(p_note), '') = '' then
      raise exception 'Tell the editor what to change' using errcode = '22023';
    end if;
    update versions set status = 'changes_requested', responded_at = now(), responded_by = public.current_person_id() where id = v.id;
    insert into version_notes (version_id, note) values (v.id, trim(p_note))
    on conflict (version_id) do update set note = excluded.note;
    update edit_jobs set status = 'changes_requested' where id = j.id;
    perform public.queue_email('version_changes', ed, jsonb_build_object('version_id', v.id, 'job_id', j.id, 'project_id', v.project_id, 'from', 'lead'));
  end if;
end $$;

-- The client approves, or asks for changes with a note.
create or replace function public.client_respond_version(p_version uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare v versions; j edit_jobs; ed people; l people;
begin
  select * into v from versions where id = p_version;
  if v.id is null or not public.is_project_client(v.project_id) then
    raise exception 'Version not found' using errcode = '42501';
  end if;
  if v.status <> 'sent_to_client' then
    raise exception 'This version is no longer waiting for your review' using errcode = '22023';
  end if;
  if not p_approve and coalesce(trim(p_note), '') = '' then
    raise exception 'Tell us what you would like changed' using errcode = '22023';
  end if;
  select * into j from edit_jobs where id = v.job_id;
  select * into ed from people where id = j.editor_id;

  update versions
     set status = case when p_approve then 'approved'::version_status else 'changes_requested'::version_status end,
         client_note = nullif(trim(p_note), ''), responded_at = now(), responded_by = public.current_person_id()
   where id = v.id;
  update edit_jobs set status = case when p_approve then 'approved'::edit_job_status else 'changes_requested'::edit_job_status end
   where id = j.id;
  update deliverables set status = case when p_approve then 'approved'::deliverable_status else 'editing'::deliverable_status end
   where id = j.deliverable_id;

  perform public.queue_email(case when p_approve then 'version_approved' else 'version_changes' end, ed,
    jsonb_build_object('version_id', v.id, 'job_id', j.id, 'project_id', v.project_id, 'from', 'client'));
  for l in select * from public.project_leads(v.project_id) loop
    perform public.queue_email(case when p_approve then 'version_approved' else 'version_changes' end, l,
      jsonb_build_object('version_id', v.id, 'job_id', j.id, 'project_id', v.project_id, 'from', 'client'));
  end loop;
end $$;

-- ---------------------------------------------------------------- grants

revoke execute on function public.can_see_job(uuid), public.project_leads(uuid), public.queue_email(text, public.people, jsonb),
  public.brief_editor(uuid, uuid, text, text, date), public.submit_version(uuid, text, text),
  public.review_version(uuid, boolean, text), public.client_respond_version(uuid, boolean, text) from public, anon;
revoke execute on function public.project_leads(uuid), public.queue_email(text, public.people, jsonb) from authenticated;
grant execute on function public.can_see_job(uuid), public.brief_editor(uuid, uuid, text, text, date), public.submit_version(uuid, text, text),
  public.review_version(uuid, boolean, text), public.client_respond_version(uuid, boolean, text) to authenticated;
