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
