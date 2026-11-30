-- Editing and review. Everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

-- ------------------------------------------------------------ fixtures
insert into public.organisations (id, name) values
  ('a5000000-0000-0000-0000-0000000000a5', 'R Org A'), ('b5000000-0000-0000-0000-0000000000b5', 'R Org B');
insert into public.people (id, email, full_name, role, organisation_id) values
  ('15000000-0000-0000-0000-000000000002', 'r.lead@test.example',    'R Lead',     'team_lead', null),
  ('15000000-0000-0000-0000-000000000003', 'r.member@test.example',  'R Member',   'member',    null),
  ('15000000-0000-0000-0000-000000000004', 'r.editor@test.example',  'R Editor',   'editor',    null),
  ('15000000-0000-0000-0000-000000000008', 'r.editor2@test.example', 'R Editor 2', 'editor',    null),
  ('15000000-0000-0000-0000-000000000005', 'r.clienta@test.example', 'R Client A', 'client',    'a5000000-0000-0000-0000-0000000000a5'),
  ('15000000-0000-0000-0000-000000000006', 'r.clientb@test.example', 'R Client B', 'client',    'b5000000-0000-0000-0000-0000000000b5');
insert into auth.users (id, email, aud, role, instance_id)
select ('25000000-0000-0000-0000-00000000000' || n)::uuid, e, 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'
from (values (2, 'r.lead@test.example'), (3, 'r.member@test.example'), (4, 'r.editor@test.example'),
             (5, 'r.clienta@test.example'), (6, 'r.clientb@test.example'), (8, 'r.editor2@test.example')) v(n, e);
insert into public.projects (id, organisation_id, title, stage) values
  ('35000000-0000-0000-0000-0000000000a5', 'a5000000-0000-0000-0000-0000000000a5', 'R Project A', 4);
insert into public.project_members (project_id, person_id, role) values
  ('35000000-0000-0000-0000-0000000000a5', '15000000-0000-0000-0000-000000000002', 'lead'),
  ('35000000-0000-0000-0000-0000000000a5', '15000000-0000-0000-0000-000000000003', 'member'),
  ('35000000-0000-0000-0000-0000000000a5', '15000000-0000-0000-0000-000000000004', 'editor'),
  ('35000000-0000-0000-0000-0000000000a5', '15000000-0000-0000-0000-000000000008', 'editor');
insert into public.deliverables (id, project_id, title) values
  ('45000000-0000-0000-0000-000000000001', '35000000-0000-0000-0000-0000000000a5', 'Main film'),
  ('45000000-0000-0000-0000-000000000002', '35000000-0000-0000-0000-0000000000a5', 'Cutdown');

create function pg_temp.as_user(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '25000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(int) to authenticated, service_role;
create function pg_temp.emails(t text) returns int language sql as $$
  select count(*)::int from public.outbox where template = t and payload->>'project_id' = '35000000-0000-0000-0000-0000000000a5'
$$;
grant execute on function pg_temp.emails(text) to authenticated, service_role;

-- ------------------------------------------------------------ briefing
set local role authenticated;
select pg_temp.as_user(3);
select throws_ok($$ select public.brief_editor('45000000-0000-0000-0000-000000000001', '15000000-0000-0000-0000-000000000004', 'Cut it', null, null) $$,
  '42501', null, 'a member cannot brief an editor');
select pg_temp.as_user(2);
select throws_ok($$ select public.brief_editor('45000000-0000-0000-0000-000000000001', '15000000-0000-0000-0000-000000000004', 'Cut it', 'http://x', null) $$,
  '22023', null, 'footage links must be https');
select lives_ok($$ select public.brief_editor('45000000-0000-0000-0000-000000000001', '15000000-0000-0000-0000-000000000004',
  'Six minutes, warm, farmers first.', 'https://drive.example/footage', '2027-01-20') $$, 'the lead briefs the editor');
select lives_ok($$ select public.brief_editor('45000000-0000-0000-0000-000000000002', '15000000-0000-0000-0000-000000000008', 'A 60s cutdown.', null, null) $$,
  'and a second editor on the cutdown');
select is((select status::text from public.deliverables where id = '45000000-0000-0000-0000-000000000001'), 'editing', 'the deliverable moves to Editing');

-- ------------------------------------------------------------ who sees jobs
select pg_temp.as_user(4);
select is((select count(*)::int from public.edit_jobs), 1, 'an editor sees only their own job');
select pg_temp.as_user(3);
select is((select count(*)::int from public.edit_jobs), 2, 'OAZI crew see every job on the project');
select pg_temp.as_user(5);
select is((select count(*)::int from public.edit_jobs), 0, 'the client never sees jobs');

-- ------------------------------------------------------------ versions
select pg_temp.as_user(8);
select throws_ok($$ select public.submit_version((select id from public.edit_jobs where deliverable_id = '45000000-0000-0000-0000-000000000001'), 'https://v.example/1', null) $$,
  '42501', null, 'another editor cannot send a version on this job');
select pg_temp.as_user(4);
select throws_ok($$ select public.submit_version((select id from public.edit_jobs limit 1), 'javascript:alert(1)', null) $$,
  '22023', null, 'review links must be https');
select lives_ok($$ select public.submit_version((select id from public.edit_jobs limit 1), 'https://v.example/1', 'First cut') $$, 'the editor sends v1');
select pg_temp.as_user(5);
select is((select count(*)::int from public.versions), 0, 'the client does not see a version before the lead sends it');

select pg_temp.as_user(4);
select throws_ok($$ select public.review_version((select id from public.versions limit 1), true, null) $$, '42501', null, 'the editor cannot send it to the client');
select pg_temp.as_user(2);
select throws_ok($$ select public.review_version((select id from public.versions limit 1), false, '') $$, '22023', null, 'changes need a note');
select lives_ok($$ select public.review_version((select id from public.versions limit 1), false, 'Tighten the opening') $$, 'the lead asks for changes');
select pg_temp.as_user(4);
select is((select note from public.version_notes), 'Tighten the opening', 'the editor reads the lead''s notes');
select lives_ok($$ select public.submit_version((select id from public.edit_jobs limit 1), 'https://v.example/2', 'Tighter') $$, 'the editor sends v2');
select is((select string_agg(number || ':' || status, ',' order by number) from public.versions), '1:changes_requested,2:submitted', 'versions are numbered');

select pg_temp.as_user(2);
select lives_ok($$ select public.review_version((select id from public.versions where number = 2), true, 'Looks good') $$, 'the lead sends v2 to the client');
reset role;
select is((select stage::int from public.projects where id = '35000000-0000-0000-0000-0000000000a5'), 5, 'the project moves to Review');
select is(pg_temp.emails('review_ready'), 1, 'the client is emailed');
set local role authenticated;

select pg_temp.as_user(5);
select is((select count(*)::int from public.versions), 1, 'the client sees only the version sent to them');
select is((select count(*)::int from public.version_notes), 0, 'the client cannot read the lead''s notes');
select pg_temp.as_user(6);
select throws_ok($$ select public.client_respond_version((select id from public.versions where number = 2), true, null) $$,
  '42501', null, 'another client cannot respond');
select pg_temp.as_user(5);
select throws_ok($$ select public.client_respond_version((select id from public.versions limit 1), false, ' ') $$, '22023', null, 'a change request needs a note');
select lives_ok($$ select public.client_respond_version((select id from public.versions limit 1), true, null) $$, 'the client approves');
reset role;
select is((select status::text from public.deliverables where id = '45000000-0000-0000-0000-000000000001'), 'approved', 'the deliverable is Approved');
select is(pg_temp.emails('version_approved'), 2, 'the editor and the lead hear about it');

select * from finish();
rollback;
