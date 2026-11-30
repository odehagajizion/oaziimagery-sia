-- Proposal and template rules, signed in as each role. Everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- ------------------------------------------------------------ fixtures
insert into public.organisations (id, name) values
  ('a0000000-0000-0000-0000-0000000000a1', 'P Org A'), ('b0000000-0000-0000-0000-0000000000b1', 'P Org B');
insert into public.people (id, email, full_name, role, organisation_id) values
  ('11000000-0000-0000-0000-000000000002', 'p.lead@test.example',    'P Lead',     'team_lead', null),
  ('11000000-0000-0000-0000-000000000003', 'p.member@test.example',  'P Member',   'member',    null),
  ('11000000-0000-0000-0000-000000000004', 'p.editor@test.example',  'P Editor',   'editor',    null),
  ('11000000-0000-0000-0000-000000000005', 'p.clienta@test.example', 'P Client A', 'client',    'a0000000-0000-0000-0000-0000000000a1'),
  ('11000000-0000-0000-0000-000000000006', 'p.clientb@test.example', 'P Client B', 'client',    'b0000000-0000-0000-0000-0000000000b1');
insert into auth.users (id, email, aud, role, instance_id) values
  ('21000000-0000-0000-0000-000000000002', 'p.lead@test.example',    'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('21000000-0000-0000-0000-000000000003', 'p.member@test.example',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('21000000-0000-0000-0000-000000000004', 'p.editor@test.example',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('21000000-0000-0000-0000-000000000005', 'p.clienta@test.example', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('21000000-0000-0000-0000-000000000006', 'p.clientb@test.example', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.projects (id, organisation_id, title, stage) values
  ('31000000-0000-0000-0000-0000000000a1', 'a0000000-0000-0000-0000-0000000000a1', 'P Project A', 1);
insert into public.project_members (project_id, person_id, role) values
  ('31000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-000000000002', 'lead'),
  ('31000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-000000000003', 'member'),
  ('31000000-0000-0000-0000-0000000000a1', '11000000-0000-0000-0000-000000000004', 'editor');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(uuid) to authenticated;
set local role authenticated;

-- ------------------------------------------------------------ templates
select pg_temp.as_user('21000000-0000-0000-0000-000000000003');
select ok((select count(*) from public.templates) >= 4, 'team members can read templates');
select pg_temp.as_user('21000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.templates), 0, 'clients cannot read templates');
select pg_temp.as_user('21000000-0000-0000-0000-000000000002');
select throws_ok($$ insert into public.templates (name) values ('x') $$, '42501', null, 'a lead cannot write templates');

-- ------------------------------------------------------------ drafting
select pg_temp.as_user('21000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.create_proposal('31000000-0000-0000-0000-0000000000a1') $$, '42501', null,
  'a member cannot write a proposal');

select pg_temp.as_user('21000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.create_proposal('31000000-0000-0000-0000-0000000000a1',
  (select id from public.templates where name = 'Impact documentary')) $$, 'the lead starts a proposal from a template');
select is((select array_length(deliverables, 1) from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), 4,
  'the draft copies the template''s deliverables');
select throws_ok($$ select public.send_proposal((select id from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1')) $$,
  'P0001', 'Add the fee before sending', 'a proposal cannot be sent without a fee');
select throws_ok($$ update public.proposals set status = 'accepted' where project_id = '31000000-0000-0000-0000-0000000000a1' $$,
  '42501', null, 'nobody can set a proposal''s status directly');

select pg_temp.as_user('21000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.proposals), 0, 'a client cannot see a draft');

-- ------------------------------------------------------------ sending
select pg_temp.as_user('21000000-0000-0000-0000-000000000002');
update public.proposals set fee_kobo = 480000000 where project_id = '31000000-0000-0000-0000-0000000000a1';
select lives_ok($$ select public.send_proposal((select id from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1')) $$,
  'the lead sends the proposal');
select is((select stage::int from public.projects where id = '31000000-0000-0000-0000-0000000000a1'), 2,
  'sending moves the project to Proposal');
update public.proposals set fee_kobo = 1 where project_id = '31000000-0000-0000-0000-0000000000a1';
select is((select fee_kobo from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), 480000000::bigint,
  'a sent proposal cannot be edited');

-- ------------------------------------------------------------ who sees it
select pg_temp.as_user('21000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.proposals), 0, 'a member never sees proposals (they hold fees)');
select pg_temp.as_user('21000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.proposals), 0, 'an editor never sees proposals');
select pg_temp.as_user('21000000-0000-0000-0000-000000000006');
select is((select count(*)::int from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), 0,
  'another client cannot see it');

-- ------------------------------------------------------------ the client responds
select pg_temp.as_user('21000000-0000-0000-0000-000000000005');
select is((select status::text from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), 'sent',
  'the client sees the sent proposal');
select public.record_proposal_view((select id from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'));
select is((select view_count from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), 1,
  'opening it records a view');
select throws_ok($$ select public.respond_to_proposal((select id from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), false, '') $$,
  'P0001', 'Tell us what you would like changed', 'asking for changes needs a note');
select lives_ok($$ select public.respond_to_proposal((select id from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), true) $$,
  'the client accepts');
select throws_ok($$ select public.respond_to_proposal((select id from public.proposals where project_id = '31000000-0000-0000-0000-0000000000a1'), false, 'again') $$,
  'P0001', 'This proposal is no longer open', 'an accepted proposal cannot be answered again');

-- ------------------------------------------------------------ gates recorded outside SIA (until phase 3)
select pg_temp.as_user('21000000-0000-0000-0000-000000000002');
select throws_ok($$ select public.record_gate_offline('31000000-0000-0000-0000-0000000000a1', 1::smallint, 'Signed on paper') $$, '42501', null,
  'only an admin can record a gate outside SIA');
reset role;
insert into public.people (id, email, full_name, role) values ('11000000-0000-0000-0000-000000000001', 'p.admin@test.example', 'P Admin', 'admin');
insert into auth.users (id, email, aud, role, instance_id) values ('21000000-0000-0000-0000-000000000001', 'p.admin@test.example', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
set local role authenticated;
select pg_temp.as_user('21000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.record_gate_offline('31000000-0000-0000-0000-0000000000a1', 2::smallint, 'Paid by transfer') $$, 'P0001',
  'Record the signed agreement first', 'the deposit cannot be recorded before the agreement');
select lives_ok($$ select public.record_gate_offline('31000000-0000-0000-0000-0000000000a1', 1::smallint, 'Signed on paper 30 Nov');
                   select public.advance_stage('31000000-0000-0000-0000-0000000000a1', 3::smallint) $$,
  'with the agreement recorded, the project can move to Contracted');

select * from finish();
rollback;
