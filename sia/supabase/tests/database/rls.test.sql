-- Access-rule tests: sign in as each role and check what comes back.
-- Run with `npm run test:db`. Everything here rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- ------------------------------------------------------------ fixtures (as postgres)
insert into public.organisations (id, name) values
  ('a0000000-0000-0000-0000-00000000000a', 'Test Org A'),
  ('b0000000-0000-0000-0000-00000000000b', 'Test Org B');

insert into public.people (id, email, full_name, role, organisation_id) values
  ('10000000-0000-0000-0000-000000000001', 't.admin@test.example',   'T Admin',   'admin',     null),
  ('10000000-0000-0000-0000-000000000002', 't.lead@test.example',    'T Lead',    'team_lead', null),
  ('10000000-0000-0000-0000-000000000003', 't.member@test.example',  'T Member',  'member',    null),
  ('10000000-0000-0000-0000-000000000004', 't.editor@test.example',  'T Editor',  'editor',    null),
  ('10000000-0000-0000-0000-000000000005', 't.clienta@test.example', 'T Client A','client',    'a0000000-0000-0000-0000-00000000000a'),
  ('10000000-0000-0000-0000-000000000006', 't.clientb@test.example', 'T Client B','client',    'b0000000-0000-0000-0000-00000000000b');

-- Accounts link to people by email through the trigger.
insert into auth.users (id, email, aud, role, instance_id) values
  ('20000000-0000-0000-0000-000000000001', 't.admin@test.example',   'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('20000000-0000-0000-0000-000000000002', 't.lead@test.example',    'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('20000000-0000-0000-0000-000000000003', 't.member@test.example',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('20000000-0000-0000-0000-000000000004', 't.editor@test.example',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('20000000-0000-0000-0000-000000000005', 't.clienta@test.example', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('20000000-0000-0000-0000-000000000006', 't.clientb@test.example', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');

select is((select count(*)::int from public.people where email like 't.%@test.example' and user_id is not null), 6,
  'new accounts link to their people rows by email');

insert into public.projects (id, organisation_id, title, stage) values
  ('30000000-0000-0000-0000-00000000000a', 'a0000000-0000-0000-0000-00000000000a', 'Project A', 2),
  ('30000000-0000-0000-0000-00000000000b', 'b0000000-0000-0000-0000-00000000000b', 'Project B', 2);
insert into public.project_finance (project_id, fee_kobo) values
  ('30000000-0000-0000-0000-00000000000a', 500000000),
  ('30000000-0000-0000-0000-00000000000b', 900000000);
insert into public.project_members (project_id, person_id, role) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'lead'),
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000003', 'member'),
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000004', 'editor');
insert into public.enquiries (contact_name, email, message) values ('Visitor', 'visitor@test.example', 'Hello');

create function pg_temp.sign_in(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- ------------------------------------------------------------ client A
set local role authenticated;
select pg_temp.sign_in('20000000-0000-0000-0000-000000000005');

select is((select count(*)::int from public.projects), 1, 'a client sees only their own organisation''s project');
select is((select count(*)::int from public.projects where id = '30000000-0000-0000-0000-00000000000b'), 0, 'a client can never read another client''s project');
select is((select count(*)::int from public.enquiries), 0, 'a client sees no enquiries');
select is((select count(*)::int from public.project_finance), 1, 'a client sees their own fee only');
select is((select count(*)::int from public.outbox), 0, 'a client sees no outbox messages');
update public.projects set title = 'Hacked' where id = '30000000-0000-0000-0000-00000000000a';
select is((select title from public.projects where id = '30000000-0000-0000-0000-00000000000a'), 'Project A', 'a client cannot edit a project');
select throws_ok($$ select public.advance_stage('30000000-0000-0000-0000-00000000000a', 3::smallint) $$, '42501', null,
  'a client cannot move a project''s stage');

-- ------------------------------------------------------------ client B
select pg_temp.sign_in('20000000-0000-0000-0000-000000000006');
select is((select count(*)::int from public.project_finance where project_id = '30000000-0000-0000-0000-00000000000a'), 0,
  'another client cannot read Project A''s fee');
select is((select count(*)::int from public.people where organisation_id = 'a0000000-0000-0000-0000-00000000000a'), 0,
  'another client cannot read Org A''s contacts');

-- ------------------------------------------------------------ team member
select pg_temp.sign_in('20000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.projects), 1, 'a member sees only assigned projects');
select is((select count(*)::int from public.project_finance), 0, 'a member never sees fees');
select is((select count(*)::int from public.enquiries), 0, 'a member sees no enquiries');

-- ------------------------------------------------------------ external editor
select pg_temp.sign_in('20000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.projects), 1, 'an editor sees only their assigned project');
select is((select count(*)::int from public.project_finance), 0, 'an editor never sees fees');
select is((select count(*)::int from public.people where role = 'client'), 0, 'an editor never sees client contacts');

-- ------------------------------------------------------------ team lead
select pg_temp.sign_in('20000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.project_finance), 1, 'a lead sees the fee of the project they lead');
select throws_ok($$ select public.advance_stage('30000000-0000-0000-0000-00000000000a', 3::smallint) $$, 'P0001',
  'Gate 1: the agreement must be fully signed before the project is Contracted',
  'gate 1 blocks Contracted until the agreement is signed');

-- ------------------------------------------------------------ admin
select pg_temp.sign_in('20000000-0000-0000-0000-000000000001');
select ok((select count(*)::int from public.enquiries) >= 1, 'an admin sees enquiries');
select is((select count(*)::int from public.project_finance where project_id in
  ('30000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000b')), 2, 'an admin sees all fees');

-- ------------------------------------------------------------ anonymous visitor
reset role;
set local role anon;
select throws_ok($$ select count(*) from public.enquiries $$, '42501', null, 'anonymous visitors cannot read enquiries');
select throws_ok($$ insert into public.enquiries (contact_name, email, message) values ('x', 'x@x.x', 'x') $$, '42501', null,
  'anonymous visitors cannot write enquiries directly');

select * from finish();
rollback;
