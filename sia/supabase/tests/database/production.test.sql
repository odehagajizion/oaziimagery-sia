-- Production workspace and email sending. Everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- ------------------------------------------------------------ fixtures
insert into public.organisations (id, name) values
  ('a4000000-0000-0000-0000-0000000000a4', 'P Org A'), ('b4000000-0000-0000-0000-0000000000b4', 'P Org B');
insert into public.people (id, email, full_name, role, organisation_id) values
  ('14000000-0000-0000-0000-000000000001', 'p.admin@test.example',   'P Admin',    'admin',     null),
  ('14000000-0000-0000-0000-000000000002', 'p.lead@test.example',    'P Lead',     'team_lead', null),
  ('14000000-0000-0000-0000-000000000003', 'p.member@test.example',  'P Member',   'member',    null),
  ('14000000-0000-0000-0000-000000000004', 'p.editor@test.example',  'P Editor',   'editor',    null),
  ('14000000-0000-0000-0000-000000000007', 'p.other@test.example',   'P Other',    'member',    null),
  ('14000000-0000-0000-0000-000000000005', 'p.clienta@test.example', 'P Client A', 'client',    'a4000000-0000-0000-0000-0000000000a4'),
  ('14000000-0000-0000-0000-000000000006', 'p.clientb@test.example', 'P Client B', 'client',    'b4000000-0000-0000-0000-0000000000b4');
insert into auth.users (id, email, aud, role, instance_id)
select ('24000000-0000-0000-0000-00000000000' || n)::uuid, e, 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'
from (values (1, 'p.admin@test.example'), (2, 'p.lead@test.example'), (3, 'p.member@test.example'), (4, 'p.editor@test.example'),
             (5, 'p.clienta@test.example'), (6, 'p.clientb@test.example'), (7, 'p.other@test.example')) v(n, e);
insert into public.projects (id, organisation_id, title, stage) values
  ('34000000-0000-0000-0000-0000000000a4', 'a4000000-0000-0000-0000-0000000000a4', 'P Project A', 4),
  ('34000000-0000-0000-0000-0000000000b4', 'b4000000-0000-0000-0000-0000000000b4', 'P Project B', 2);
insert into public.project_members (project_id, person_id, role) values
  ('34000000-0000-0000-0000-0000000000a4', '14000000-0000-0000-0000-000000000002', 'lead'),
  ('34000000-0000-0000-0000-0000000000b4', '14000000-0000-0000-0000-000000000002', 'lead');

create function pg_temp.as_user(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '24000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(int) to authenticated, service_role;

-- ------------------------------------------------------------ team
set local role authenticated;
select pg_temp.as_user(2);
select lives_ok($$ select public.add_project_member('34000000-0000-0000-0000-0000000000a4', '14000000-0000-0000-0000-000000000003', 'member') $$,
  'the lead adds a member');
select lives_ok($$ select public.add_project_member('34000000-0000-0000-0000-0000000000a4', '14000000-0000-0000-0000-000000000004', 'editor') $$,
  'and a partner editor');
select throws_ok($$ select public.add_project_member('34000000-0000-0000-0000-0000000000a4', '14000000-0000-0000-0000-000000000007', 'lead') $$,
  '42501', null, 'only an admin can choose the lead');
select throws_ok($$ select public.add_project_member('34000000-0000-0000-0000-0000000000a4', '14000000-0000-0000-0000-000000000005', 'member') $$,
  '22023', null, 'a client cannot join the crew');
select throws_ok($$ select public.add_project_member('34000000-0000-0000-0000-0000000000a4', '14000000-0000-0000-0000-000000000004', 'member') $$,
  '22023', null, 'an editor joins as an editor');
select ok((select bool_and(role <> 'client') and bool_or(full_name = 'P Editor') from public.assignable_people('34000000-0000-0000-0000-0000000000a4')),
  'the lead can list people to add: staff and editors, never clients');
select pg_temp.as_user(3);
select throws_ok($$ select public.add_project_member('34000000-0000-0000-0000-0000000000a4', '14000000-0000-0000-0000-000000000007', 'member') $$,
  '42501', null, 'a member cannot change the team');

-- ------------------------------------------------------------ planning
select pg_temp.as_user(2);
insert into public.deliverables (project_id, title, format) values ('34000000-0000-0000-0000-0000000000a4', 'Main film', '6 min, 16:9');
insert into public.shoots (id, project_id, title, starts_at, location)
  values ('44000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-0000000000a4', 'Day 1', '2027-01-12 07:00+01', 'Asaba');
insert into public.tasks (id, project_id, title, assignee_id)
  values ('54000000-0000-0000-0000-000000000001', '34000000-0000-0000-0000-0000000000a4', 'Charge batteries', '14000000-0000-0000-0000-000000000003');
insert into public.costs (project_id, label, category, amount_kobo) values ('34000000-0000-0000-0000-0000000000a4', 'Van hire', 'transport', 4500000);
select is((select count(*)::int from public.deliverables), 1, 'the lead plans deliverables');
select is((select logged_by from public.costs), '14000000-0000-0000-0000-000000000002'::uuid, 'a cost records who logged it');
select throws_ok($$ insert into public.shoots (project_id, title, starts_at) values ('34000000-0000-0000-0000-0000000000b4', 'Too soon', now()) $$,
  '22023', null, 'no production planning before the agreement is signed');
select throws_ok($$ insert into public.tasks (project_id, title, assignee_id) values ('34000000-0000-0000-0000-0000000000a4', 'x', '14000000-0000-0000-0000-000000000007') $$,
  '22023', null, 'tasks go to people on the team');

reset role;
select is((select count(*)::int from public.outbox where template = 'shoot_scheduled' and payload->>'shoot_id' = '44000000-0000-0000-0000-000000000001'), 3,
  'a new shoot emails the member, the editor and the client (not the lead who added it)');
select is((select count(*)::int from public.outbox where template = 'task_assigned' and to_person = '14000000-0000-0000-0000-000000000003'), 1,
  'the assignee is told about their task');
select is((select count(*)::int from public.outbox where template = 'added_to_project' and payload->>'project_id' = '34000000-0000-0000-0000-0000000000a4'), 2, 'new crew are told they were added');

-- ------------------------------------------------------------ who sees what
set local role authenticated;
select pg_temp.as_user(3);
select is((select count(*)::int from public.tasks), 1, 'the member sees the tasks');
select is((select count(*)::int from public.costs), 0, 'but not the costs');
select throws_ok($$ update public.tasks set done_at = now() $$, '42501', null, 'a member cannot set done fields directly');
select lives_ok($$ select public.set_task_done('54000000-0000-0000-0000-000000000001', true) $$, 'the member ticks the task');
select is((select done_by from public.tasks), '14000000-0000-0000-0000-000000000003'::uuid, 'and it records who did it');
select throws_ok($$ insert into public.deliverables (project_id, title) values ('34000000-0000-0000-0000-0000000000a4', 'Sneaky') $$,
  '42501', null, 'a member cannot add deliverables');

select pg_temp.as_user(5);
select is((select count(*)::int from public.shoots), 1, 'the client sees the shoot days');
select is((select count(*)::int from public.deliverables), 1, 'and the deliverables');
select is((select count(*)::int from public.tasks) + (select count(*)::int from public.costs), 0, 'but no tasks or costs');
select throws_ok($$ select public.set_task_done('54000000-0000-0000-0000-000000000001', false) $$, '42501', null, 'the client cannot tick tasks');

select pg_temp.as_user(6);
select is((select count(*)::int from public.shoots) + (select count(*)::int from public.deliverables), 0, 'another client sees nothing');

-- ------------------------------------------------------------ sending
select throws_ok($$ select * from public.claim_outbox(5) $$, '42501', null, 'browsers cannot claim emails');
reset role;
insert into public.outbox (id, event, channel, to_email, template, created_at)
  values ('64000000-0000-0000-0000-000000000001', 'old', 'email', 'x@test.example', 'stage_update', now() - interval '4 days');
set local role service_role;
select ok((select count(*) >= 5 from public.claim_outbox(50)), 'the sender claims due emails');
select is((select status::text from public.outbox where id = '64000000-0000-0000-0000-000000000001'), 'skipped', 'emails older than 3 days are skipped');
select is((select count(*)::int from public.claim_outbox(50)), 0, 'claimed emails are not handed out twice');
select public.finish_outbox((select id from public.outbox where template = 'task_assigned' and to_person = '14000000-0000-0000-0000-000000000003'), false, 'timeout');
select ok((select status = 'queued' and next_attempt_at > now() from public.outbox where template = 'task_assigned' and to_person = '14000000-0000-0000-0000-000000000003'),
  'a failed send is retried later');

select * from finish();
rollback;
