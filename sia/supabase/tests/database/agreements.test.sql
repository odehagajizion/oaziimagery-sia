-- Agreements, signatures, invoices and payments. Everything rolls back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- ------------------------------------------------------------ fixtures
insert into public.organisations (id, name) values
  ('a2000000-0000-0000-0000-0000000000a2', 'C Org A'), ('b2000000-0000-0000-0000-0000000000b2', 'C Org B');
insert into public.people (id, email, full_name, role, organisation_id) values
  ('12000000-0000-0000-0000-000000000001', 'c.admin@test.example',   'C Admin',    'admin',     null),
  ('12000000-0000-0000-0000-000000000002', 'c.lead@test.example',    'C Lead',     'team_lead', null),
  ('12000000-0000-0000-0000-000000000003', 'c.member@test.example',  'C Member',   'member',    null),
  ('12000000-0000-0000-0000-000000000005', 'c.clienta@test.example', 'C Client A', 'client',    'a2000000-0000-0000-0000-0000000000a2'),
  ('12000000-0000-0000-0000-000000000006', 'c.clientb@test.example', 'C Client B', 'client',    'b2000000-0000-0000-0000-0000000000b2');
insert into auth.users (id, email, aud, role, instance_id) values
  ('22000000-0000-0000-0000-000000000001', 'c.admin@test.example',   'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('22000000-0000-0000-0000-000000000002', 'c.lead@test.example',    'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('22000000-0000-0000-0000-000000000003', 'c.member@test.example',  'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('22000000-0000-0000-0000-000000000005', 'c.clienta@test.example', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'),
  ('22000000-0000-0000-0000-000000000006', 'c.clientb@test.example', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
insert into public.projects (id, organisation_id, title, stage) values
  ('32000000-0000-0000-0000-0000000000a2', 'a2000000-0000-0000-0000-0000000000a2', 'C Project A', 2),
  ('32000000-0000-0000-0000-0000000000b2', 'b2000000-0000-0000-0000-0000000000b2', 'C Project B', 2);
insert into public.project_members (project_id, person_id, role) values
  ('32000000-0000-0000-0000-0000000000a2', '12000000-0000-0000-0000-000000000002', 'lead'),
  ('32000000-0000-0000-0000-0000000000a2', '12000000-0000-0000-0000-000000000003', 'member');
insert into public.proposals (project_id, status, title, deliverables, fee_kobo, deposit_percent) values
  ('32000000-0000-0000-0000-0000000000a2', 'accepted', 'C Film', '{"One film"}', 480000000, 50);

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
grant execute on function pg_temp.as_user(uuid) to authenticated, service_role;

-- ------------------------------------------------------------ drafting
set local role authenticated;
select pg_temp.as_user('22000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.generate_contract('32000000-0000-0000-0000-0000000000a2') $$, 'the lead prepares the agreement from the accepted proposal');
select throws_ok($$ select public.generate_contract('32000000-0000-0000-0000-0000000000b2') $$, '42501', null, 'not for a project they do not lead');
select is((select jsonb_array_length(sections) from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'), 6,
  'the draft has every active clause');
select ok((select sections->1->>'body' like '%₦4,800,000.00%₦2,400,000.00%' from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'),
  'fee and deposit are filled in from the proposal');

select pg_temp.as_user('22000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.contracts), 0, 'the client cannot see a draft');
select pg_temp.as_user('22000000-0000-0000-0000-000000000003');
select is((select count(*)::int from public.contracts), 0, 'a member never sees agreements');

-- ------------------------------------------------------------ signing for OAZI (server only)
select throws_ok($$ select public.sign_and_send_contract((select id from public.contracts limit 1), '22000000-0000-0000-0000-000000000001', 'x', 'M0 0', null, null, null) $$,
  '42501', null, 'a browser session cannot call the signing function');

reset role;
set local role service_role;
select throws_ok($$ select public.sign_and_send_contract((select id from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'),
  '22000000-0000-0000-0000-000000000002', 'C Lead', 'M0 0 L10 10 L20 5 L30 15', '1.2.3.4', 'test', 'Laptop') $$,
  '42501', null, 'only an admin signs for OAZI');
select ok(length(public.sign_and_send_contract((select id from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'),
  '22000000-0000-0000-0000-000000000001', 'C Admin', 'M0 0 L10 10 L20 5 L30 15', '1.2.3.4', 'test', 'Laptop')) = 64,
  'the admin signs and sends; the agreement is fingerprinted');

-- ------------------------------------------------------------ after sending
reset role;
set local role authenticated;
select pg_temp.as_user('22000000-0000-0000-0000-000000000005');
select is((select status::text from public.contracts), 'sent', 'the client now sees the agreement');
select is((select count(*)::int from public.signatures), 1, 'and OAZI''s signature on it');
select pg_temp.as_user('22000000-0000-0000-0000-000000000002');
update public.contracts set sections = '[]' where project_id = '32000000-0000-0000-0000-0000000000a2';
select is((select jsonb_array_length(sections) from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'), 6,
  'a sent agreement cannot be edited');

-- Tampering behind the app's back is caught at signing.
reset role;
update public.contracts set sections = sections || '[{"heading":"Extra","body":"Sneaky"}]' where project_id = '32000000-0000-0000-0000-0000000000a2';
set local role service_role;
select throws_ok($$ select public.client_sign_contract((select id from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'),
  '22000000-0000-0000-0000-000000000005', 'C Client A', 'M0 0 L10 10 L20 5 L30 15', true, '5.6.7.8', 'test', 'iPhone') $$,
  'P0001', 'This agreement changed after it was sent and cannot be signed. Please contact OAZI.', 'a changed agreement cannot be signed');
reset role;
update public.contracts set sections = sections - 6 where project_id = '32000000-0000-0000-0000-0000000000a2';
set local role service_role;

select throws_ok($$ select public.client_sign_contract((select id from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'),
  '22000000-0000-0000-0000-000000000006', 'C Client B', 'M0 0 L10 10 L20 5 L30 15', true, null, null, null) $$,
  '42501', null, 'another client cannot sign');
select throws_ok($$ select public.client_sign_contract((select id from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'),
  '22000000-0000-0000-0000-000000000005', 'C Client A', '', true, null, null, null) $$,
  'P0001', 'Draw your signature in the box', 'the client must draw a signature');
select lives_ok($$ select public.client_sign_contract((select id from public.contracts where project_id = '32000000-0000-0000-0000-0000000000a2'),
  '22000000-0000-0000-0000-000000000005', 'C Client A', 'M0 0 L10 10 L20 5 L30 15', true, '5.6.7.8', 'test', 'iPhone') $$,
  'the client signs');

select is((select stage::int from public.projects where id = '32000000-0000-0000-0000-0000000000a2'), 3, 'signing moves the project to Contracted');
select is((select amount_kobo from public.invoices where project_id = '32000000-0000-0000-0000-0000000000a2' and kind = 'deposit'), 240000000::bigint,
  'the 50% deposit invoice is raised automatically');

-- ------------------------------------------------------------ who sees invoices
reset role;
set local role authenticated;
select pg_temp.as_user('22000000-0000-0000-0000-000000000002');
select is((select count(*)::int from public.invoices), 0, 'a lead does not see invoices');
select pg_temp.as_user('22000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.invoices), 1, 'the client sees their invoice');
select throws_ok($$ insert into public.payments (invoice_id, provider, reference, amount_kobo, paid_at)
  values ((select id from public.invoices limit 1), 'manual', 'fake', 1, now()) $$, '42501', null, 'nobody can write a payment from the app');

-- ------------------------------------------------------------ payment (server only, as the webhook does)
reset role;
set local role service_role;
select ok(public.record_payment((select id from public.invoices where project_id = '32000000-0000-0000-0000-0000000000a2'),
  'paystack', 'PSK-TEST-1', 240000000, 'card', now(), null, '{}'::jsonb, null), 'the verified payment is recorded');
select is((select stage::int from public.projects where id = '32000000-0000-0000-0000-0000000000a2'), 4,
  'paying the deposit moves the project to In production');
select is(public.record_payment((select id from public.invoices where project_id = '32000000-0000-0000-0000-0000000000a2'),
  'paystack', 'PSK-TEST-1', 240000000, 'card', now(), null, '{}'::jsonb, null), false,
  'a repeated webhook for the same payment changes nothing');

select * from finish();
rollback;
