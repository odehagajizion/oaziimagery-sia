-- Delivery, rating and impact check-ins. Everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into public.organisations (id, name) values
  ('a6000000-0000-0000-0000-0000000000a6', 'D Org A'), ('b6000000-0000-0000-0000-0000000000b6', 'D Org B');
insert into public.people (id, email, full_name, role, organisation_id) values
  ('16000000-0000-0000-0000-000000000002', 'd.lead@test.example',    'D Lead',     'team_lead', null),
  ('16000000-0000-0000-0000-000000000003', 'd.member@test.example',  'D Member',   'member',    null),
  ('16000000-0000-0000-0000-000000000004', 'd.editor@test.example',  'D Editor',   'editor',    null),
  ('16000000-0000-0000-0000-000000000005', 'd.clienta@test.example', 'D Client A', 'client',    'a6000000-0000-0000-0000-0000000000a6'),
  ('16000000-0000-0000-0000-000000000006', 'd.clientb@test.example', 'D Client B', 'client',    'b6000000-0000-0000-0000-0000000000b6');
insert into auth.users (id, email, aud, role, instance_id)
select ('26000000-0000-0000-0000-00000000000' || n)::uuid, e, 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'
from (values (2, 'd.lead@test.example'), (3, 'd.member@test.example'), (4, 'd.editor@test.example'),
             (5, 'd.clienta@test.example'), (6, 'd.clientb@test.example')) v(n, e);
insert into public.projects (id, organisation_id, title, stage) values
  ('36000000-0000-0000-0000-0000000000a6', 'a6000000-0000-0000-0000-0000000000a6', 'D Project A', 5);
insert into public.project_members (project_id, person_id, role) values
  ('36000000-0000-0000-0000-0000000000a6', '16000000-0000-0000-0000-000000000002', 'lead'),
  ('36000000-0000-0000-0000-0000000000a6', '16000000-0000-0000-0000-000000000003', 'member'),
  ('36000000-0000-0000-0000-0000000000a6', '16000000-0000-0000-0000-000000000004', 'editor');
insert into public.deliverables (id, project_id, title, status) values
  ('46000000-0000-0000-0000-000000000001', '36000000-0000-0000-0000-0000000000a6', 'Main film', 'approved'),
  ('46000000-0000-0000-0000-000000000002', '36000000-0000-0000-0000-0000000000a6', 'Photos', 'approved');

create function pg_temp.as_user(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '26000000-0000-0000-0000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(int) to authenticated, service_role;
create function pg_temp.stage() returns int language sql security definer as $$
  select stage::int from public.projects where id = '36000000-0000-0000-0000-0000000000a6'
$$;
grant execute on function pg_temp.stage() to authenticated;

-- ------------------------------------------------------------ delivery
set local role authenticated;
select pg_temp.as_user(3);
select throws_ok($$ select public.deliver('46000000-0000-0000-0000-000000000001', 'https://files.example/film') $$, '42501', null, 'a member cannot deliver');
select pg_temp.as_user(5);
select throws_ok($$ select public.rate_project('36000000-0000-0000-0000-0000000000a6', 5::smallint, 'x', true) $$, '22023', null, 'no rating before delivery');
select pg_temp.as_user(2);
select throws_ok($$ select public.deliver('46000000-0000-0000-0000-000000000001', 'ftp://files.example/film') $$, '22023', null, 'download links must be https');
select is(public.deliver('46000000-0000-0000-0000-000000000001', 'https://files.example/film'), false, 'one of two delivered: not finished yet');
select is(pg_temp.stage(), 5, 'the project stays in Review');
select is(public.deliver('46000000-0000-0000-0000-000000000002', 'https://files.example/photos'), true, 'both delivered');
select is(pg_temp.stage(), 6, 'the project moves to Delivered');
select is((select count(*)::int from public.impact_checkins), 3, 'check-ins are scheduled for day 30, 60 and 90');
reset role;
select is((select count(*)::int from public.outbox where template = 'files_ready' and payload->>'project_id' = '36000000-0000-0000-0000-0000000000a6'), 1,
  'the client is told the files are ready');
set local role authenticated;

-- ------------------------------------------------------------ who sees what
select pg_temp.as_user(4);
select is((select count(*)::int from public.impact_checkins), 0, 'partner editors do not see impact');
select pg_temp.as_user(3);
select is((select count(*)::int from public.impact_checkins), 3, 'OAZI crew do');
select pg_temp.as_user(6);
select is((select count(*)::int from public.impact_checkins), 0, 'another client does not');
select pg_temp.as_user(5);
select is((select count(*) filter (where final_url is not null)::int from public.deliverables), 2, 'the client sees the download links');

-- ------------------------------------------------------------ rating
select throws_ok($$ select public.rate_project('36000000-0000-0000-0000-0000000000a6', 6::smallint, null, false) $$, '22023', null, 'ratings are 1 to 5');
select lives_ok($$ select public.rate_project('36000000-0000-0000-0000-0000000000a6', 5::smallint, 'Our board loved it.', true) $$, 'the client rates the work');
select lives_ok($$ select public.rate_project('36000000-0000-0000-0000-0000000000a6', 4::smallint, 'Changed my mind slightly.', false) $$, 'and can change the rating');
select is((select rating::int from public.project_feedback), 4, 'one rating per project, the latest kept');
select pg_temp.as_user(6);
select throws_ok($$ select public.rate_project('36000000-0000-0000-0000-0000000000a6', 1::smallint, null, false) $$, '42501', null, 'another client cannot rate it');

-- ------------------------------------------------------------ check-ins
select pg_temp.as_user(5);
select throws_ok($$ select public.answer_checkin((select id from public.impact_checkins where day = 30), 10, 10, 'x', null, null) $$,
  '22023', null, 'a check-in cannot be answered weeks early');
select throws_ok($$ select public.send_due_checkins() $$, '42501', null, 'browsers cannot run the daily job');
reset role;
update public.impact_checkins set due_on = current_date - 1 where day = 30;
select is(public.send_due_checkins(), 1, 'the daily job sends the due check-in');
select is(pg_temp.stage(), 7, 'and the project moves to Aftercare');
set local role authenticated;
select pg_temp.as_user(5);
select lives_ok($$ select public.answer_checkin((select id from public.impact_checkins where day = 30), 1200, 5400, 'Two new funders asked for meetings.', null, null) $$,
  'the client answers it');
reset role;
select is((select count(*)::int from public.outbox where template = 'impact_answered' and payload->>'project_id' = '36000000-0000-0000-0000-0000000000a6'), 1,
  'the lead hears about it');

-- A project moved to Delivered by hand also gets its check-ins.
insert into public.projects (id, organisation_id, title, stage) values
  ('36000000-0000-0000-0000-0000000000b6', 'b6000000-0000-0000-0000-0000000000b6', 'D Project B', 5);
update public.projects set stage = 6 where id = '36000000-0000-0000-0000-0000000000b6';
select is((select count(*)::int from public.impact_checkins where project_id = '36000000-0000-0000-0000-0000000000b6'), 3,
  'moving to Delivered by hand schedules check-ins too');

select * from finish();
rollback;
