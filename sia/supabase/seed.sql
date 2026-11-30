-- Local sample data only. Never runs against staging or production.
-- Team accounts are created by `npm run seed:users`, which links them to
-- these people rows by email.

insert into public.people (email, full_name, role, title) values
  ('zion@oaziimagery.org',  'Zion Odeh',  'admin',     'Founder'),
  ('amina@oaziimagery.org', 'Amina B.',   'team_lead', 'Team lead'),
  ('grace@oaziimagery.org', 'Grace E.',   'member',    'Producer'),
  ('david@oaziimagery.org', 'David M.',   'member',    'Camera operator'),
  ('tunde@editors.example', 'Tunde O.',   'editor',    'Partner editor');

insert into public.enquiries
  (status, contact_name, organisation_name, email, phone, sector, services, budget_range, message,
   requested_call_at, requested_call_label, whatsapp_opt_in, created_at)
values
  ('new', 'Esther A.', 'Delta Women Farmers Network', 'esther@deltawomenfarmers.example', '+234 803 555 0142',
   'NGOs & Development', '{Documentary or brand film,Campaign delivery}', '₦4m–₦6m',
   'We train 1,200 women farmers in Delta State. Our funders read the reports, but they have never seen the women. We want a short documentary for our 2027 funding round.',
   '2026-12-03 11:00', 'Thu 3 Dec at 11:00', true, now() - interval '2 hours'),
  ('new', 'Bello A.', 'Sahel Learning Hub', 'bello@sahellearning.example', '+234 806 555 0199',
   'NGOs & Development', '{Documentary or brand film}', '₦8m–₦10m',
   'We would like a documentary series on our community schools, filmed across Q1 2027.',
   '2026-12-04 14:00', 'Fri 4 Dec at 14:00', false, now() - interval '1 day'),
  ('call_booked', 'Chinedu O.', 'Brightway Foods', 'chinedu@brightwayfoods.example', '+234 809 555 0110',
   'Corporate & Private Sector', '{Campaign delivery,Digital content}', '₦10m+',
   'Brand campaign for our new range, with content for social and retail screens.',
   '2026-11-29 14:00', 'Sun 29 Nov at 14:00', true, now() - interval '3 days'),
  ('call_booked', 'Ruth D.', 'Jos Arts Collective', 'ruth@josarts.example', null,
   'Media & Entertainment', '{Photography}', '₦1m–₦2m',
   'A photo series on our artists for an exhibition in March.',
   '2026-12-02 10:00', 'Wed 2 Dec at 10:00', false, now() - interval '4 days'),
  ('closed', 'Programme lead', 'Kaduna Youth Fund', 'programmes@kadunayouth.example', null,
   'NGOs & Development', '{Communications advisory}', null,
   'Advisory support for our youth programme communications.',
   null, null, false, now() - interval '9 days');

update public.enquiries set closed_reason = 'Outside our scope for now' where status = 'closed';
update public.enquiries e set confirmed_call_at = (e.requested_call_at at time zone 'Africa/Lagos'),
  owner_id = (select id from public.people where email = 'zion@oaziimagery.org')
 where status = 'call_booked';

-- ---------------------------------------------------------------- sample pipeline (phase 2)
-- Projects across the journey, as in the pipeline design. Delta Women Farmers
-- stays a new enquiry, so confirming it can be tried end to end.
do $$
declare
  zion uuid := (select id from public.people where email = 'zion@oaziimagery.org');
  amina uuid := (select id from public.people where email = 'amina@oaziimagery.org');
  grace uuid := (select id from public.people where email = 'grace@oaziimagery.org');
  david uuid := (select id from public.people where email = 'david@oaziimagery.org');
  tunde uuid := (select id from public.people where email = 'tunde@editors.example');
  r record; org uuid; proj uuid;
begin
  for r in select * from (values
    ('Brightway Foods',           'Chinedu O.', 'chinedu@brightwayfoods.example', 'Brightway Foods brand campaign', 'Campaign delivery',         1, 700000000::bigint, false, false, 'zion'),
    ('Northstar Bank',            'Ifeoma N.',  'ifeoma@northstar.example',        'Banking on Tomorrow',            'Documentary or brand film', 2, 950000000, false, false, 'zion'),
    ('FCT Environment Board',     'Musa K.',    'musa@fcteb.example',              'Clean Streets campaign',         'Campaign delivery',         3, 390000000, true,  false, 'amina'),
    ('Kano Textiles',             'Hauwa S.',   'hauwa@kanotextiles.example',      'People Power films',             'Documentary or brand film', 4, 730000000, true,  true,  'grace'),
    ('Plateau Health Alliance',   'Dr Nanle P.','nanle@plateauhealth.example',     'Clinics Close to Home',          'Documentary or brand film', 5, 620000000, true,  true,  'amina'),
    ('Abuja Water Trust',         'Kemi A.',    'kemi@abujawater.example',         'Every Drop Counts',              'Photography',               6, 240000000, true,  true,  'david')
  ) as t(org_name, contact, email, title, service, stage, fee, signed, paid, lead_key) loop
    insert into public.organisations (name, sector) values (r.org_name, 'NGOs & Development') returning id into org;
    insert into public.people (email, full_name, role, organisation_id) values (r.email, r.contact, 'client', org);
    insert into public.projects (organisation_id, title, service, brief, stage, lead_id, due_on, agreement_signed_at, deposit_paid_at)
    values (org, r.title, r.service, 'Sample project for local testing.', r.stage,
            case r.lead_key when 'zion' then zion when 'amina' then amina when 'grace' then grace else david end,
            current_date + 30,
            case when r.signed then now() - interval '20 days' end,
            case when r.paid then now() - interval '15 days' end)
    returning id into proj;
    insert into public.project_finance (project_id, fee_kobo) values (proj, r.fee);
    insert into public.project_members (project_id, person_id, role) values
      (proj, case r.lead_key when 'zion' then zion when 'amina' then amina when 'grace' then grace else david end, 'lead');
    if r.stage >= 4 then
      insert into public.project_members (project_id, person_id, role) values (proj, tunde, 'editor') on conflict do nothing;
    end if;
    insert into public.stage_events (project_id, from_stage, to_stage, note) values (proj, 0, r.stage, 'Sample data');
    if r.stage >= 2 then
      insert into public.proposals (project_id, version, status, title, summary, deliverables, shoot_days, shoot_location,
                                    fee_kobo, deposit_percent, sent_at, first_viewed_at, view_count, responded_at)
      values (proj, 1, case when r.stage = 2 then 'sent' else 'accepted' end::public.proposal_status, r.title,
              'Sample proposal.', '{"One 3-minute film","20 edited photographs"}', 2, 'Abuja', r.fee, 50,
              now() - interval '6 days', now() - interval '5 days', 2,
              case when r.stage > 2 then now() - interval '4 days' end);
    end if;
  end loop;
end $$;

-- The Brightway Foods enquiry already became this project.
update public.enquiries e set project_id = p.id
  from public.projects p where p.title = 'Brightway Foods brand campaign' and e.organisation_name = 'Brightway Foods';
