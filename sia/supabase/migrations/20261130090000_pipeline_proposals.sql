-- SIA phase 2: pipeline and proposals.
-- Templates hold standard scopes. A proposal belongs to a project, is built
-- from a template, edited as a draft, then sent to the client, who views it
-- in their space and accepts it or asks for changes. Signing the agreement
-- (Gate 1) arrives in phase 3.
--
-- Who sees what (fees are money, so they follow can_see_fee):
--   templates  staff read; admin writes
--   proposals  admin and the project lead: everything, edit drafts
--              client of the organisation: sent, accepted or declined ones
--              members and editors: nothing (they never see fees)

create type public.proposal_status as enum ('draft', 'sent', 'accepted', 'declined', 'withdrawn');

-- ---------------------------------------------------------------- templates

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  service text,
  summary text,
  deliverables text[] not null default '{}',
  shoot_days smallint check (shoot_days >= 0),
  fee_kobo bigint check (fee_kobo >= 0),           -- a starting point; every proposal sets its own
  deposit_percent smallint not null default 50 check (deposit_percent between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

-- ---------------------------------------------------------------- proposals

create sequence public.proposal_number_seq;

create table public.proposals (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default 'OAZI-PRP-' || to_char(now() at time zone 'Africa/Lagos', 'YYYY') || '-' || lpad(nextval('public.proposal_number_seq')::text, 3, '0'),
  project_id uuid not null references public.projects (id) on delete cascade,
  template_id uuid references public.templates (id) on delete set null,
  version smallint not null default 1,
  status public.proposal_status not null default 'draft',
  title text not null,
  summary text,
  deliverables text[] not null default '{}',
  shoot_days smallint check (shoot_days >= 0),
  shoot_location text,
  fee_kobo bigint check (fee_kobo >= 0),
  deposit_percent smallint not null default 50 check (deposit_percent between 0 and 100),
  valid_until date,
  sent_at timestamptz,
  first_viewed_at timestamptz,
  view_count int not null default 0,
  responded_at timestamptz,
  responded_by uuid references public.people (id) on delete set null,
  client_note text,                                  -- the client's reason when asking for changes
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (project_id, version)
);
create index proposals_project_idx on public.proposals (project_id, version desc);

create trigger templates_touch before update on public.templates for each row execute function public.touch_updated_at();
create trigger proposals_touch before update on public.proposals for each row execute function public.touch_updated_at();
create trigger templates_audit after insert or update or delete on public.templates for each row execute function public.audit();
create trigger proposals_audit after insert or update or delete on public.proposals for each row execute function public.audit();

-- ---------------------------------------------------------------- helpers

-- Admin, or the lead of this project.
create or replace function public.is_project_lead(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from project_members m
    where m.project_id = p_project and m.person_id = public.current_person_id() and m.role = 'lead')
$$;

-- A client contact of the organisation that owns this project.
create or replace function public.is_project_client(p_project uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from projects pr join people p on p.organisation_id = pr.organisation_id
                 where pr.id = p_project and p.user_id = auth.uid() and p.active and p.role = 'client')
$$;

-- ---------------------------------------------------------------- actions

-- Start a draft from a template (or blank). Admin or the project lead.
create or replace function public.create_proposal(p_project uuid, p_template uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare t templates; pr projects; next_version smallint; new_id uuid;
begin
  if not public.is_project_lead(p_project) then
    raise exception 'Only an admin or the project lead can write proposals' using errcode = '42501';
  end if;
  select * into pr from projects where id = p_project;
  if not found then raise exception 'Project not found'; end if;
  if exists (select 1 from proposals where project_id = p_project and status = 'draft') then
    raise exception 'This project already has a draft proposal. Edit that one.';
  end if;
  if p_template is not null then
    select * into t from templates where id = p_template and active;
    if not found then raise exception 'Template not found'; end if;
  end if;
  select coalesce(max(version), 0) + 1 into next_version from proposals where project_id = p_project;

  insert into proposals (project_id, template_id, version, title, summary, deliverables, shoot_days,
                         fee_kobo, deposit_percent, valid_until, created_by)
  values (p_project, t.id, next_version, pr.title, coalesce(t.summary, pr.brief),
          coalesce(t.deliverables, '{}'), t.shoot_days, t.fee_kobo, coalesce(t.deposit_percent, 50),
          (now() at time zone 'Africa/Lagos')::date + 30, auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- Send a draft to the client. Withdraws any earlier sent version, sets the
-- project's fee, moves the project to Proposal and queues the email.
create or replace function public.send_proposal(p_proposal uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p proposals; pr projects;
begin
  select * into p from proposals where id = p_proposal for update;
  if not found then raise exception 'Proposal not found'; end if;
  if not public.is_project_lead(p.project_id) then
    raise exception 'Only an admin or the project lead can send proposals' using errcode = '42501';
  end if;
  if p.status <> 'draft' then raise exception 'Only a draft can be sent'; end if;
  if p.fee_kobo is null or p.fee_kobo <= 0 then raise exception 'Add the fee before sending'; end if;
  if coalesce(array_length(p.deliverables, 1), 0) = 0 then raise exception 'Add at least one deliverable before sending'; end if;
  if not exists (select 1 from people c join projects x on x.organisation_id = c.organisation_id
                 where x.id = p.project_id and c.role = 'client' and c.active) then
    raise exception 'This project has no client contact to send to';
  end if;

  update proposals set status = 'withdrawn' where project_id = p.project_id and status = 'sent';
  update proposals set status = 'sent', sent_at = now() where id = p.id;

  insert into project_finance (project_id, fee_kobo, created_by) values (p.project_id, p.fee_kobo, auth.uid())
  on conflict (project_id) do update set fee_kobo = excluded.fee_kobo;

  -- The project takes the proposal's title, as clients and the pipeline know it.
  update projects set title = p.title where id = p.project_id and title is distinct from p.title;

  select * into pr from projects where id = p.project_id for update;
  if pr.stage < 2 then
    update projects set stage = 2 where id = pr.id;
    insert into stage_events (project_id, from_stage, to_stage, note, created_by)
    values (pr.id, pr.stage, 2, 'Proposal ' || p.reference || ' sent', auth.uid());
  end if;

  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'proposal_sent', ch, c.email, c.id, 'proposal_sent',
         jsonb_build_object('proposal_id', p.id, 'reference', p.reference, 'project_id', p.project_id, 'title', p.title)
  from people c join projects x on x.organisation_id = c.organisation_id
  cross join (values ('email'), ('in_app')) as chans(ch)
  where x.id = p.project_id and c.role = 'client' and c.active;
end $$;

-- The client opened the proposal. First view alerts the lead.
create or replace function public.record_proposal_view(p_proposal uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p proposals;
begin
  select * into p from proposals where id = p_proposal for update;
  if not found or p.status = 'draft' then return; end if;
  if not public.is_project_client(p.project_id) then return; end if;  -- only clients count as views
  update proposals set view_count = view_count + 1, first_viewed_at = coalesce(first_viewed_at, now())
   where id = p.id;
  if p.first_viewed_at is null then
    insert into outbox (event, channel, to_email, to_person, template, payload)
    select 'proposal_opened', 'in_app', lead.email, lead.id, 'proposal_opened',
           jsonb_build_object('proposal_id', p.id, 'reference', p.reference, 'project_id', p.project_id)
    from project_members m join people lead on lead.id = m.person_id
    where m.project_id = p.project_id and m.role = 'lead';
  end if;
end $$;

-- The client accepts the proposal or asks for changes.
create or replace function public.respond_to_proposal(p_proposal uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p proposals;
begin
  select * into p from proposals where id = p_proposal for update;
  if not found then raise exception 'Proposal not found'; end if;
  if not public.is_project_client(p.project_id) then
    raise exception 'Only the client can respond to this proposal' using errcode = '42501';
  end if;
  if p.status <> 'sent' then raise exception 'This proposal is no longer open'; end if;
  if not p_accept and coalesce(trim(p_note), '') = '' then
    raise exception 'Tell us what you would like changed';
  end if;

  update proposals set status = case when p_accept then 'accepted'::proposal_status else 'declined'::proposal_status end,
         responded_at = now(), responded_by = public.current_person_id(), client_note = nullif(trim(p_note), '')
   where id = p.id;

  insert into outbox (event, channel, to_email, to_person, template, payload)
  select case when p_accept then 'proposal_accepted' else 'proposal_changes_requested' end,
         ch, staff.email, staff.id,
         case when p_accept then 'proposal_accepted' else 'proposal_changes_requested' end,
         jsonb_build_object('proposal_id', p.id, 'reference', p.reference, 'project_id', p.project_id, 'note', p_note)
  from people staff
  cross join (values ('email'), ('in_app')) as chans(ch)
  where staff.active and (staff.role = 'admin' or staff.id in
        (select person_id from project_members where project_id = p.project_id and role = 'lead'));
end $$;

-- Until e-signing and Paystack arrive (phase 3), agreements and deposits
-- happen outside SIA. An admin records that here, with a note, so the gates
-- can open. Every use is in stage_events and the audit log.
create or replace function public.record_gate_offline(p_project uuid, p_gate smallint, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare pr projects;
begin
  if not public.is_admin() then
    raise exception 'Only an admin can record this' using errcode = '42501';
  end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Add a note saying how it was done'; end if;
  select * into pr from projects where id = p_project for update;
  if not found then raise exception 'Project not found'; end if;
  if p_gate = 1 then
    if pr.agreement_signed_at is not null then raise exception 'The agreement is already recorded as signed'; end if;
    update projects set agreement_signed_at = now() where id = p_project;
    insert into stage_events (project_id, from_stage, to_stage, note, created_by)
    values (p_project, pr.stage, pr.stage, 'Gate 1 recorded outside SIA: ' || trim(p_note), auth.uid());
  elsif p_gate = 2 then
    if pr.agreement_signed_at is null then raise exception 'Record the signed agreement first'; end if;
    if pr.deposit_paid_at is not null then raise exception 'The deposit is already recorded as paid'; end if;
    update projects set deposit_paid_at = now() where id = p_project;
    insert into stage_events (project_id, from_stage, to_stage, note, created_by)
    values (p_project, pr.stage, pr.stage, 'Gate 2 recorded outside SIA: ' || trim(p_note), auth.uid());
  else
    raise exception 'Gate must be 1 or 2';
  end if;
end $$;

-- ---------------------------------------------------------------- row level security

alter table public.templates enable row level security;
alter table public.proposals enable row level security;

create policy "staff read templates" on public.templates for select to authenticated
  using (public.is_staff());
create policy "admin writes templates" on public.templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy "read proposals" on public.proposals for select to authenticated
  using (public.is_project_lead(project_id)
         or (public.is_project_client(project_id) and status <> 'draft'));
-- Drafts only, by admin or the lead. Sending and responding go through functions.
create policy "lead edits draft proposals" on public.proposals for update to authenticated
  using (status = 'draft' and public.is_project_lead(project_id))
  with check (status = 'draft' and public.is_project_lead(project_id));
create policy "lead deletes draft proposals" on public.proposals for delete to authenticated
  using (status = 'draft' and public.is_project_lead(project_id));

revoke all on public.templates, public.proposals from anon;
revoke usage on sequence public.proposal_number_seq from anon;
revoke execute on function public.is_project_lead(uuid), public.is_project_client(uuid),
  public.create_proposal(uuid, uuid), public.send_proposal(uuid), public.record_proposal_view(uuid),
  public.respond_to_proposal(uuid, boolean, text), public.record_gate_offline(uuid, smallint, text) from public, anon;
grant execute on function public.is_project_lead(uuid), public.is_project_client(uuid),
  public.create_proposal(uuid, uuid), public.send_proposal(uuid), public.record_proposal_view(uuid),
  public.respond_to_proposal(uuid, boolean, text), public.record_gate_offline(uuid, smallint, text) to authenticated;

-- Columns a lead may change on a draft. Status, views and responses are
-- only ever set by the functions above.
revoke update on public.proposals from authenticated;
grant update (title, summary, deliverables, shoot_days, shoot_location, fee_kobo, deposit_percent, valid_until, template_id)
  on public.proposals to authenticated;

-- ---------------------------------------------------------------- starter templates
-- Standard scopes to start from. No prices: each is set per proposal.
insert into public.templates (name, service, summary, deliverables, shoot_days, deposit_percent) values
  ('Impact documentary', 'Documentary or brand film',
   'A short documentary that shows funders and partners the people and change behind the programme, told in their own words.',
   '{"One 6–8 minute documentary film","Three 60-second cutdowns for social media","40 edited photographs","Two rounds of changes on each cut"}', 3, 50),
  ('Brand campaign', 'Campaign delivery',
   'A campaign that tells your organisation''s story across film, photography and social content.',
   '{"One 60–90 second brand film","Five short social videos","30 edited photographs","Campaign plan and content calendar"}', 2, 50),
  ('Photo series', 'Photography',
   'A documentary photo series for reports, exhibitions and campaigns.',
   '{"40 edited photographs","Captions and consent records for every person photographed","Print-ready selection of 10"}', 1, 50),
  ('Communications advisory', 'Communications advisory',
   'Strategic communications support: audience, message and channels, ending in a plan your team can use.',
   '{"Discovery workshop with your team","Communications strategy document","Message guide","Three follow-up advisory sessions"}', 0, 50);
