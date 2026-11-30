-- SIA phase 6: delivery, rating, aftercare and impact (UI/UX journey step 10).
--
--   1. The lead adds the final download link to each deliverable. When every
--      deliverable is delivered, the project moves to Delivered, the client
--      is emailed, and impact check-ins are scheduled for day 30, 60 and 90.
--   2. The client rates the work (1-5, a comment, and whether we may quote it).
--   3. Each morning a job emails the check-ins that are due. The first one
--      moves the project to Aftercare. The client (or the lead, after a
--      call) records reach, views and what changed.
--   4. The impact report is built from all of the above.

-- ---------------------------------------------------------------- delivery
alter table public.deliverables
  add column final_url text check (final_url is null or final_url ~* '^https://'),
  add column delivered_at timestamptz;

-- ---------------------------------------------------------------- rating
create table public.project_feedback (
  project_id uuid primary key references public.projects (id) on delete cascade,
  person_id uuid references public.people (id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  testimonial_ok boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

-- ---------------------------------------------------------------- impact check-ins
create type public.checkin_status as enum ('scheduled', 'sent', 'answered');

create table public.impact_checkins (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  day smallint not null check (day in (30, 60, 90)),
  due_on date not null,
  status public.checkin_status not null default 'scheduled',
  sent_at timestamptz,
  people_reached integer check (people_reached >= 0),
  views integer check (views >= 0),
  outcome text,
  story text,
  link text check (link is null or link ~* '^https://'),
  answered_at timestamptz,
  answered_by uuid references public.people (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (project_id, day)
);
create index impact_checkins_due_idx on public.impact_checkins (due_on) where status = 'scheduled';

do $$
declare t text;
begin
  foreach t in array array['project_feedback','impact_checkins'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit()', t, t);
  end loop;
end $$;

-- Admins, OAZI people on the project and the client; not partner editors.
create or replace function public.can_see_impact(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_project_client(p_project)
      or (public.is_project_crew(p_project) and coalesce(public.current_app_role() <> 'editor', false))
$$;

alter table public.project_feedback enable row level security;
alter table public.impact_checkins enable row level security;
create policy "read feedback" on public.project_feedback for select to authenticated using (public.can_see_impact(project_id));
create policy "read check-ins" on public.impact_checkins for select to authenticated using (public.can_see_impact(project_id));

-- ---------------------------------------------------------------- actions

-- Lead marks a deliverable delivered with its download link. Once all are
-- delivered: project to Delivered, client emailed, check-ins scheduled.
create or replace function public.deliver(p_deliverable uuid, p_url text)
returns boolean language plpgsql security definer set search_path = public as $$
declare d deliverables; pr projects; c people; remaining int;
begin
  select * into d from deliverables where id = p_deliverable;
  if d.id is null or not public.is_project_lead(d.project_id) then
    raise exception 'Only an admin or the project lead can deliver files' using errcode = '42501';
  end if;
  if coalesce(trim(p_url), '') !~* '^https://' then
    raise exception 'Paste the download link (it must start with https://)' using errcode = '22023';
  end if;
  update deliverables set final_url = trim(p_url), status = 'delivered', delivered_at = coalesce(delivered_at, now())
   where id = d.id;

  select count(*) into remaining from deliverables where project_id = d.project_id and status <> 'delivered';
  if remaining > 0 then
    return false;
  end if;

  select * into pr from projects where id = d.project_id;
  if pr.stage in (4, 5) then
    perform public.system_move_stage(pr.id, pr.stage, 6::smallint, 'All files delivered');
  end if;
  insert into impact_checkins (project_id, day, due_on)
  select pr.id, dd, ((now() at time zone 'Africa/Lagos')::date + dd)
  from unnest(array[30, 60, 90]) as dd
  on conflict (project_id, day) do nothing;
  for c in select x.* from people x where x.organisation_id = pr.organisation_id and x.role = 'client' and x.active loop
    perform public.queue_email('files_ready', c, jsonb_build_object('project_id', pr.id));
  end loop;
  return true;
end $$;

-- The client rates the project (and may change their rating).
create or replace function public.rate_project(p_project uuid, p_rating smallint, p_comment text, p_testimonial_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
declare l people;
begin
  if not public.is_project_client(p_project) then
    raise exception 'Only the client can rate this project' using errcode = '42501';
  end if;
  if not exists (select 1 from projects where id = p_project and stage >= 6) then
    raise exception 'You can rate the work once it is delivered' using errcode = '22023';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars' using errcode = '22023';
  end if;
  insert into project_feedback (project_id, person_id, rating, comment, testimonial_ok)
  values (p_project, public.current_person_id(), p_rating, nullif(trim(p_comment), ''), coalesce(p_testimonial_ok, false))
  on conflict (project_id) do update
    set person_id = excluded.person_id, rating = excluded.rating, comment = excluded.comment, testimonial_ok = excluded.testimonial_ok;
  for l in select * from public.project_leads(p_project) loop
    perform public.queue_email('feedback_received', l, jsonb_build_object('project_id', p_project, 'rating', p_rating));
  end loop;
end $$;

-- The client (or the lead, after a call) answers a check-in.
create or replace function public.answer_checkin(p_checkin uuid, p_reached integer, p_views integer, p_outcome text, p_story text, p_link text)
returns void language plpgsql security definer set search_path = public as $$
declare ci impact_checkins; l people;
begin
  select * into ci from impact_checkins where id = p_checkin;
  if ci.id is null or not (public.is_project_client(ci.project_id) or public.is_project_lead(ci.project_id)) then
    raise exception 'Check-in not found' using errcode = '42501';
  end if;
  if ci.status = 'scheduled' and ci.due_on > (now() at time zone 'Africa/Lagos')::date + 7 then
    raise exception 'This check-in opens closer to day %', ci.day using errcode = '22023';
  end if;
  if p_reached < 0 or p_views < 0 then
    raise exception 'Numbers cannot be negative' using errcode = '22023';
  end if;
  if coalesce(trim(p_link), '') <> '' and p_link !~* '^https://' then
    raise exception 'Links must start with https://' using errcode = '22023';
  end if;
  if p_reached is null and p_views is null and coalesce(trim(p_outcome), '') = '' and coalesce(trim(p_story), '') = '' then
    raise exception 'Add at least one number or a few words' using errcode = '22023';
  end if;
  update impact_checkins
     set status = 'answered', people_reached = p_reached, views = p_views,
         outcome = nullif(trim(p_outcome), ''), story = nullif(trim(p_story), ''), link = nullif(trim(p_link), ''),
         answered_at = now(), answered_by = public.current_person_id()
   where id = ci.id;
  if public.is_project_client(ci.project_id) then
    for l in select * from public.project_leads(ci.project_id) loop
      perform public.queue_email('impact_answered', l, jsonb_build_object('project_id', ci.project_id, 'day', ci.day));
    end loop;
  end if;
end $$;

-- Daily: email check-ins that are due. The first one moves the project to
-- Aftercare. Runs from pg_cron; never called by browsers.
create or replace function public.send_due_checkins() returns int
language plpgsql security definer set search_path = public as $$
declare ci impact_checkins; pr projects; c people; n int := 0;
begin
  for ci in select * from impact_checkins
             where status = 'scheduled' and due_on <= (now() at time zone 'Africa/Lagos')::date
             for update skip locked loop
    select * into pr from projects where id = ci.project_id;
    for c in select x.* from people x where x.organisation_id = pr.organisation_id and x.role = 'client' and x.active loop
      perform public.queue_email('impact_checkin', c, jsonb_build_object('project_id', pr.id, 'day', ci.day, 'checkin_id', ci.id));
    end loop;
    update impact_checkins set status = 'sent', sent_at = now() where id = ci.id;
    if pr.stage = 6 then
      perform public.system_move_stage(pr.id, 6::smallint, 7::smallint, format('Day %s impact check-in sent', ci.day));
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- However a project reaches Delivered (all files delivered, or moved by
-- hand), its check-ins are scheduled.
create or replace function public.schedule_checkins() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stage >= 6 and old.stage < 6 then
    insert into impact_checkins (project_id, day, due_on)
    select new.id, dd, ((now() at time zone 'Africa/Lagos')::date + dd)
    from unnest(array[30, 60, 90]) as dd
    on conflict (project_id, day) do nothing;
  end if;
  return new;
end $$;
create trigger projects_schedule_checkins after update of stage on public.projects
  for each row execute function public.schedule_checkins();
revoke execute on function public.schedule_checkins() from public, anon, authenticated;

-- ---------------------------------------------------------------- grants

revoke execute on function public.can_see_impact(uuid), public.deliver(uuid, text),
  public.rate_project(uuid, smallint, text, boolean), public.answer_checkin(uuid, integer, integer, text, text, text),
  public.send_due_checkins() from public, anon;
revoke execute on function public.send_due_checkins() from authenticated;
grant execute on function public.can_see_impact(uuid), public.deliver(uuid, text),
  public.rate_project(uuid, smallint, text, boolean), public.answer_checkin(uuid, integer, integer, text, text, text) to authenticated;

-- 08:00 in Lagos (07:00 UTC) every day.
select cron.schedule('sia-impact-checkins', '0 7 * * *', 'select public.send_due_checkins()');
