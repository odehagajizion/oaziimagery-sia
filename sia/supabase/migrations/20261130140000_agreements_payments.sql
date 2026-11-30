-- SIA phase 3: service agreements, e-signing, invoices and payments.
--
-- Flow (as in the UI/UX journey, steps 5 and 6):
--   1. The accepted proposal becomes a draft agreement, built from the
--      clause templates. Clauses stay editable until it is sent.
--   2. An admin signs and sends it. The content is locked and fingerprinted
--      (SHA-256); OAZI's signature is recorded.
--   3. The client opens it, types their name, draws a signature, ticks
--      consent and signs. Gate 1 clears, the project moves to Contracted
--      and the deposit invoice is raised automatically.
--   4. The client pays by Paystack. A verified webhook records the payment;
--      Gate 2 clears and the project moves to In production.
--
-- Signatures and payments are written ONLY by server code holding the
-- service key (the signing server action and the Paystack webhook), so the
-- IP address, device and amounts can't be forged from a browser.

create type public.contract_status as enum ('draft', 'sent', 'signed', 'void');
create type public.signing_party as enum ('oazi', 'client');
create type public.invoice_kind as enum ('deposit', 'balance', 'other');
create type public.invoice_status as enum ('draft', 'sent', 'paid', 'void');

-- ---------------------------------------------------------------- clause templates
-- Placeholders filled from the accepted proposal:
--   {{client}} {{project}} {{deliverables}} {{fee}} {{deposit_percent}}
--   {{deposit}} {{balance}} {{shoot}}
create table public.agreement_clauses (
  id uuid primary key default gen_random_uuid(),
  position smallint not null,
  heading text not null,
  body text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

-- ---------------------------------------------------------------- agreements
create sequence public.contract_number_seq;
create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default 'OAZI-AGR-' || to_char(now() at time zone 'Africa/Lagos', 'YYYY') || '-' || lpad(nextval('public.contract_number_seq')::text, 3, '0'),
  project_id uuid not null references public.projects (id) on delete cascade,
  proposal_id uuid references public.proposals (id) on delete set null,
  status public.contract_status not null default 'draft',
  title text not null,
  sections jsonb not null default '[]',          -- [{heading, body, from_template}]
  fee_kobo bigint not null check (fee_kobo >= 0),
  deposit_percent smallint not null check (deposit_percent between 0 and 100),
  doc_sha256 text,                                 -- fingerprint of exactly what was signed
  sent_at timestamptz,
  opened_at timestamptz,
  opened_device text,
  completed_at timestamptz,
  pdf_path text,
  pdf_sha256 text,
  void_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index contracts_project_idx on public.contracts (project_id, created_at desc);

create table public.signatures (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.contracts (id) on delete cascade,
  person_id uuid not null references public.people (id),
  party public.signing_party not null,
  typed_name text not null,
  signature_svg text,                              -- the drawn signature, as SVG path data
  consent boolean not null,
  signed_at timestamptz not null default now(),
  ip inet,
  user_agent text,
  device text,
  verified_by text not null default 'email_code',
  doc_sha256 text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  unique (contract_id, party)
);

-- ---------------------------------------------------------------- invoices and payments
create sequence public.invoice_number_seq;
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default 'OAZI-INV-' || to_char(now() at time zone 'Africa/Lagos', 'YYYY') || '-' || lpad(nextval('public.invoice_number_seq')::text, 3, '0'),
  project_id uuid not null references public.projects (id) on delete cascade,
  contract_id uuid references public.contracts (id) on delete set null,
  kind public.invoice_kind not null,
  label text not null,
  amount_kobo bigint not null check (amount_kobo > 0),
  status public.invoice_status not null default 'sent',
  due_on date,
  due_label text,
  paystack_ref text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);
create index invoices_project_idx on public.invoices (project_id, created_at desc);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete restrict,
  provider text not null check (provider in ('paystack', 'manual')),
  reference text not null unique,
  amount_kobo bigint not null check (amount_kobo > 0),
  channel text,
  paid_at timestamptz not null,
  note text,
  raw jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid
);

do $$
declare t text;
begin
  foreach t in array array['agreement_clauses','contracts','signatures','invoices','payments'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function public.touch_updated_at()', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers

create or replace function public.person_for_user(p_user uuid) returns public.people
language sql stable security definer set search_path = public as $$
  select * from people where user_id = p_user and active
$$;

-- The exact content that is signed, in a fixed form, and its fingerprint.
create or replace function public.contract_fingerprint(c public.contracts) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(jsonb_build_object(
    'reference', c.reference, 'project_id', c.project_id, 'title', c.title,
    'sections', c.sections, 'fee_kobo', c.fee_kobo, 'deposit_percent', c.deposit_percent)::text, 'UTF8')), 'hex')
$$;

-- Moves a project forward from inside a signing or payment step (no role
-- check: callers have already checked, and only server code can call them).
create or replace function public.system_move_stage(p_project uuid, p_from smallint, p_to smallint, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update projects set stage = p_to where id = p_project and stage = p_from;
  if found then
    insert into stage_events (project_id, from_stage, to_stage, note) values (p_project, p_from, p_to, p_note);
    insert into outbox (event, channel, to_email, to_person, template, payload)
    select 'stage_changed', 'email', c.email, c.id, 'stage_update',
           jsonb_build_object('project_id', p_project, 'from', p_from, 'to', p_to)
    from people c join projects x on x.organisation_id = c.organisation_id
    where x.id = p_project and c.role = 'client' and c.active;
  end if;
end $$;

-- ---------------------------------------------------------------- agreement actions

-- Build a draft from the accepted proposal and the active clauses.
create or replace function public.generate_contract(p_project uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare pr projects; p proposals; org text; secs jsonb; new_id uuid;
  fee text; dep text; bal text;
begin
  if not public.is_project_lead(p_project) then
    raise exception 'Only an admin or the project lead can prepare agreements' using errcode = '42501';
  end if;
  select * into pr from projects where id = p_project;
  if not found then raise exception 'Project not found'; end if;
  select * into p from proposals where project_id = p_project and status = 'accepted' order by version desc limit 1;
  if not found then raise exception 'The client has not accepted a proposal yet'; end if;
  if exists (select 1 from contracts where project_id = p_project and status in ('draft', 'sent', 'signed')) then
    raise exception 'This project already has an agreement';
  end if;
  select name into org from organisations where id = pr.organisation_id;

  fee := '₦' || to_char(p.fee_kobo / 100.0, 'FM999,999,999,990.00');
  dep := '₦' || to_char(round(p.fee_kobo * p.deposit_percent / 100.0) / 100.0, 'FM999,999,999,990.00');
  bal := '₦' || to_char((p.fee_kobo - round(p.fee_kobo * p.deposit_percent / 100.0)) / 100.0, 'FM999,999,999,990.00');

  select coalesce(jsonb_agg(jsonb_build_object('heading', c.heading, 'from_template', true, 'body',
           replace(replace(replace(replace(replace(replace(replace(replace(c.body,
             '{{client}}', org), '{{project}}', p.title),
             '{{deliverables}}', array_to_string(p.deliverables, '; ')),
             '{{fee}}', fee), '{{deposit_percent}}', p.deposit_percent::text),
             '{{deposit}}', dep), '{{balance}}', bal),
             '{{shoot}}', coalesce(p.shoot_days::text || ' shoot day(s)' || coalesce(' in ' || p.shoot_location, ''), 'as agreed')))
         order by c.position), '[]')
    into secs from agreement_clauses c where c.active;

  insert into contracts (project_id, proposal_id, title, sections, fee_kobo, deposit_percent, created_by)
  values (p_project, p.id, p.title, secs, p.fee_kobo, p.deposit_percent, auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- SERVER ONLY. An admin signs for OAZI and sends. Locks and fingerprints the content.
create or replace function public.sign_and_send_contract(
  p_contract uuid, p_user uuid, p_typed_name text, p_signature_svg text, p_ip inet, p_user_agent text, p_device text
) returns text language plpgsql security definer set search_path = public as $$
declare c contracts; me people; hash text;
begin
  me := public.person_for_user(p_user);
  if me.id is null or me.role <> 'admin' then raise exception 'Only an admin can sign for OAZI' using errcode = '42501'; end if;
  select * into c from contracts where id = p_contract for update;
  if not found then raise exception 'Agreement not found'; end if;
  if c.status <> 'draft' then raise exception 'Only a draft can be sent'; end if;
  if coalesce(trim(p_typed_name), '') = '' then raise exception 'Type your full name to sign'; end if;
  if jsonb_array_length(c.sections) = 0 then raise exception 'The agreement has no terms'; end if;
  if not exists (select 1 from people x join projects pr on pr.organisation_id = x.organisation_id
                 where pr.id = c.project_id and x.role = 'client' and x.active) then
    raise exception 'This project has no client contact to send to';
  end if;

  hash := public.contract_fingerprint(c);
  update contracts set status = 'sent', sent_at = now(), doc_sha256 = hash where id = c.id;
  insert into signatures (contract_id, person_id, party, typed_name, signature_svg, consent, ip, user_agent, device, doc_sha256, created_by)
  values (c.id, me.id, 'oazi', trim(p_typed_name), p_signature_svg, true, p_ip, p_user_agent, p_device, hash, p_user);

  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'contract_sent', ch, x.email, x.id, 'contract_sent',
         jsonb_build_object('contract_id', c.id, 'reference', c.reference, 'project_id', c.project_id)
  from people x join projects pr on pr.organisation_id = x.organisation_id
  cross join (values ('email'), ('whatsapp'), ('in_app')) as chans(ch)
  where pr.id = c.project_id and x.role = 'client' and x.active and (ch <> 'whatsapp' or x.whatsapp_opt_in);
  return hash;
end $$;

-- The client opened the agreement (first open recorded with the device).
create or replace function public.record_contract_open(p_contract uuid, p_device text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update contracts c set opened_at = now(), opened_device = left(p_device, 80)
   where c.id = p_contract and c.status = 'sent' and c.opened_at is null and public.is_project_client(c.project_id);
end $$;

-- SERVER ONLY. The client signs. Completes the agreement, clears Gate 1,
-- moves the project to Contracted and raises the deposit invoice.
create or replace function public.client_sign_contract(
  p_contract uuid, p_user uuid, p_typed_name text, p_signature_svg text, p_consent boolean,
  p_ip inet, p_user_agent text, p_device text
) returns uuid language plpgsql security definer set search_path = public as $$
declare c contracts; me people; deposit bigint; inv uuid;
begin
  me := public.person_for_user(p_user);
  select * into c from contracts where id = p_contract for update;
  if not found then raise exception 'Agreement not found'; end if;
  if me.id is null or me.role <> 'client' or not exists (
       select 1 from projects pr where pr.id = c.project_id and pr.organisation_id = me.organisation_id) then
    raise exception 'Only the client can sign this agreement' using errcode = '42501';
  end if;
  if c.status <> 'sent' then raise exception 'This agreement is not open for signing'; end if;
  if not coalesce(p_consent, false) then raise exception 'Tick the box to agree to the terms'; end if;
  if coalesce(trim(p_typed_name), '') = '' then raise exception 'Type your full name to sign'; end if;
  if coalesce(length(p_signature_svg), 0) < 20 then raise exception 'Draw your signature in the box'; end if;
  if public.contract_fingerprint(c) <> c.doc_sha256 then
    raise exception 'This agreement changed after it was sent and cannot be signed. Please contact OAZI.';
  end if;

  insert into signatures (contract_id, person_id, party, typed_name, signature_svg, consent, ip, user_agent, device, doc_sha256, created_by)
  values (c.id, me.id, 'client', trim(p_typed_name), p_signature_svg, true, p_ip, p_user_agent, p_device, c.doc_sha256, p_user);
  update contracts set status = 'signed', completed_at = now() where id = c.id;
  update projects set agreement_signed_at = now() where id = c.project_id and agreement_signed_at is null;
  perform public.system_move_stage(c.project_id, 2::smallint, 3::smallint, 'Agreement ' || c.reference || ' fully signed');

  deposit := round(c.fee_kobo * c.deposit_percent / 100.0);
  if deposit > 0 then
    insert into invoices (project_id, contract_id, kind, label, amount_kobo, status, due_on, due_label)
    values (c.project_id, c.id, 'deposit', c.deposit_percent || '% deposit · ' || c.title, deposit, 'sent',
            (now() at time zone 'Africa/Lagos')::date + 7, 'Before production starts')
    returning id into inv;
  end if;

  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'contract_signed', 'email', x.email, x.id, 'contract_signed',
         jsonb_build_object('contract_id', c.id, 'reference', c.reference, 'invoice_id', inv)
  from people x
  where x.active and (x.id = me.id or x.role = 'admin');
  if inv is not null then
    insert into outbox (event, channel, to_email, to_person, template, payload)
    values ('invoice_sent', 'email', me.email, me.id, 'invoice_sent', jsonb_build_object('invoice_id', inv, 'project_id', c.project_id));
  end if;
  return inv;
end $$;

-- SERVER ONLY. Stores where the signed PDF is and its fingerprint.
create or replace function public.set_contract_pdf(p_contract uuid, p_path text, p_sha256 text)
returns void language sql security definer set search_path = public as $$
  update contracts set pdf_path = p_path, pdf_sha256 = p_sha256 where id = p_contract and status = 'signed';
$$;

-- Admin cancels an agreement that is not signed yet (for example, to fix terms).
create or replace function public.void_contract(p_contract uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can cancel an agreement' using errcode = '42501'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Say why the agreement is being cancelled'; end if;
  update contracts set status = 'void', void_reason = trim(p_reason) where id = p_contract and status in ('draft', 'sent');
  if not found then raise exception 'Only a draft or sent agreement can be cancelled'; end if;
end $$;

-- ---------------------------------------------------------------- payment actions

-- SERVER ONLY. Records a payment once (idempotent on the reference). For a
-- deposit, clears Gate 2 and moves the project to In production.
create or replace function public.record_payment(
  p_invoice uuid, p_provider text, p_reference text, p_amount_kobo bigint, p_channel text,
  p_paid_at timestamptz, p_note text, p_raw jsonb, p_recorded_by uuid
) returns boolean language plpgsql security definer set search_path = public as $$
declare i invoices;
begin
  if exists (select 1 from payments where reference = p_reference) then return false; end if;
  select * into i from invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found'; end if;
  if i.status = 'void' then raise exception 'This invoice was cancelled'; end if;
  if p_amount_kobo < i.amount_kobo then raise exception 'The amount paid is less than the invoice'; end if;

  insert into payments (invoice_id, provider, reference, amount_kobo, channel, paid_at, note, raw, created_by)
  values (i.id, p_provider, p_reference, p_amount_kobo, p_channel, p_paid_at, p_note, p_raw, p_recorded_by);
  if i.status <> 'paid' then
    update invoices set status = 'paid', paid_at = p_paid_at where id = i.id;
    if i.kind = 'deposit' then
      update projects set deposit_paid_at = p_paid_at where id = i.project_id and deposit_paid_at is null;
      perform public.system_move_stage(i.project_id, 3::smallint, 4::smallint, 'Deposit ' || i.reference || ' paid');
    end if;
  end if;

  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'payment_received', ch, x.email, x.id, case when x.role = 'client' then 'payment_receipt' else 'payment_alert' end,
         jsonb_build_object('invoice_id', i.id, 'reference', i.reference, 'amount_kobo', p_amount_kobo)
  from people x join projects pr on pr.id = i.project_id
  cross join (values ('email'), ('in_app')) as chans(ch)
  where x.active and ((x.role = 'client' and x.organisation_id = pr.organisation_id) or x.role = 'admin');
  return true;
end $$;

-- Admin records a payment made outside Paystack (for example, a direct transfer).
create or replace function public.record_manual_payment(p_invoice uuid, p_reference text, p_note text)
returns boolean language plpgsql security definer set search_path = public as $$
declare i invoices;
begin
  if not public.is_admin() then raise exception 'Only an admin can record payments' using errcode = '42501'; end if;
  if coalesce(trim(p_reference), '') = '' or coalesce(trim(p_note), '') = '' then
    raise exception 'Add the bank reference and a note';
  end if;
  select * into i from invoices where id = p_invoice;
  if not found then raise exception 'Invoice not found'; end if;
  return public.record_payment(i.id, 'manual', 'manual:' || trim(p_reference), i.amount_kobo, 'bank_transfer',
                               now(), trim(p_note), null, auth.uid());
end $$;

-- SERVER ONLY. Remembers the Paystack reference started for an invoice.
create or replace function public.set_invoice_paystack_ref(p_invoice uuid, p_reference text)
returns void language sql security definer set search_path = public as $$
  update invoices set paystack_ref = p_reference where id = p_invoice and status = 'sent';
$$;

-- Admin raises another invoice (for example, the balance on delivery).
create or replace function public.create_invoice(p_project uuid, p_kind invoice_kind, p_label text, p_amount_kobo bigint, p_due_on date)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not public.is_admin() then raise exception 'Only an admin can raise invoices' using errcode = '42501'; end if;
  if p_amount_kobo is null or p_amount_kobo <= 0 then raise exception 'Enter the amount'; end if;
  insert into invoices (project_id, kind, label, amount_kobo, status, due_on, created_by)
  values (p_project, p_kind, coalesce(nullif(trim(p_label), ''), 'Invoice'), p_amount_kobo, 'sent', p_due_on, auth.uid())
  returning id into new_id;
  insert into outbox (event, channel, to_email, to_person, template, payload)
  select 'invoice_sent', 'email', x.email, x.id, 'invoice_sent', jsonb_build_object('invoice_id', new_id, 'project_id', p_project)
  from people x join projects pr on pr.organisation_id = x.organisation_id
  where pr.id = p_project and x.role = 'client' and x.active;
  return new_id;
end $$;

-- ---------------------------------------------------------------- row level security

alter table public.agreement_clauses enable row level security;
alter table public.contracts enable row level security;
alter table public.signatures enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;

create policy "staff read clauses" on public.agreement_clauses for select to authenticated using (public.is_staff());
create policy "admin writes clauses" on public.agreement_clauses for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Agreements: admin and the project lead; the client once it is sent.
create policy "read contracts" on public.contracts for select to authenticated
  using (public.is_project_lead(project_id) or (public.is_project_client(project_id) and status <> 'draft'));
create policy "lead edits draft contracts" on public.contracts for update to authenticated
  using (status = 'draft' and public.is_project_lead(project_id))
  with check (status = 'draft' and public.is_project_lead(project_id));

create policy "read signatures" on public.signatures for select to authenticated
  using (exists (select 1 from contracts c where c.id = contract_id
                 and (public.is_project_lead(c.project_id) or public.is_project_client(c.project_id))));

-- Invoices and payments: admin and the client (the design keeps them from leads and members).
create policy "read invoices" on public.invoices for select to authenticated
  using (public.is_admin() or (public.is_project_client(project_id) and status <> 'draft'));
create policy "read payments" on public.payments for select to authenticated
  using (exists (select 1 from invoices i where i.id = invoice_id
                 and (public.is_admin() or public.is_project_client(i.project_id))));

revoke all on public.agreement_clauses, public.contracts, public.signatures, public.invoices, public.payments from anon;
revoke update on public.contracts from authenticated;
grant update (sections, title) on public.contracts to authenticated;
revoke insert, update, delete on public.signatures, public.invoices, public.payments from authenticated;

revoke execute on function public.person_for_user(uuid), public.contract_fingerprint(public.contracts),
  public.system_move_stage(uuid, smallint, smallint, text), public.generate_contract(uuid),
  public.sign_and_send_contract(uuid, uuid, text, text, inet, text, text), public.record_contract_open(uuid, text),
  public.client_sign_contract(uuid, uuid, text, text, boolean, inet, text, text), public.set_contract_pdf(uuid, text, text),
  public.void_contract(uuid, text), public.record_payment(uuid, text, text, bigint, text, timestamptz, text, jsonb, uuid),
  public.record_manual_payment(uuid, text, text), public.set_invoice_paystack_ref(uuid, text),
  public.create_invoice(uuid, invoice_kind, text, bigint, date)
  from public, anon, authenticated;
-- Signed-in people may call these; each checks the caller's role itself.
grant execute on function public.generate_contract(uuid), public.record_contract_open(uuid, text),
  public.void_contract(uuid, text), public.record_manual_payment(uuid, text, text),
  public.create_invoice(uuid, invoice_kind, text, bigint, date) to authenticated;
-- Server code only.
grant execute on function public.person_for_user(uuid), public.contract_fingerprint(public.contracts),
  public.system_move_stage(uuid, smallint, smallint, text),
  public.sign_and_send_contract(uuid, uuid, text, text, inet, text, text),
  public.client_sign_contract(uuid, uuid, text, text, boolean, inet, text, text), public.set_contract_pdf(uuid, text, text),
  public.record_payment(uuid, text, text, bigint, text, timestamptz, text, jsonb, uuid),
  public.set_invoice_paystack_ref(uuid, text) to service_role;

-- ---------------------------------------------------------------- signed PDFs
-- Private bucket. Files are only ever handed out as short-lived signed links
-- created by the server after checking the person may see the agreement.
insert into storage.buckets (id, name, public) values ('contracts', 'contracts', false)
on conflict (id) do nothing;

-- ---------------------------------------------------------------- starting clauses
-- A plain-language starting point, written for review by a Nigerian lawyer
-- before real clients sign. Edit in Templates.
insert into public.agreement_clauses (position, heading, body) values
 (1, 'Scope and deliverables',
  'OAZI IMAGERY will produce {{project}} for {{client}}: {{deliverables}}. Filming: {{shoot}}. Anything not listed here is outside this agreement and needs a written change agreed by both parties.'),
 (2, 'Fees and payment',
  'The total fee is {{fee}}. A {{deposit_percent}}% deposit of {{deposit}} is due before production starts. The balance of {{balance}} is due on delivery. Invoices are payable within 7 days. Production starts once the deposit is received.'),
 (3, 'Revisions',
  'Each cut includes two rounds of changes, requested in writing within 5 working days of receiving it. Further changes, or changes to the agreed scope, are charged separately with the client''s written approval.'),
 (4, 'Consent and safeguarding',
  'OAZI IMAGERY obtains written consent from every person filmed or photographed, and from a parent or guardian for anyone under 18. No identifying details of minors or at-risk people are published without that consent. The client shares any safeguarding rules that apply to its programmes before filming.'),
 (5, 'Usage rights',
  'Once paid in full, the client may use all final deliverables worldwide, in any medium, without time limit. OAZI IMAGERY keeps copyright and may show the work in its own portfolio and showreels unless the client asks otherwise in writing. Raw footage is not included and is deleted 90 days after delivery unless archiving is agreed.'),
 (6, 'Cancellation and data protection',
  'Either party may end this agreement in writing. Work already done is paid for; the deposit covers pre-production and is not refundable once filming is booked. Both parties handle personal data in line with the Nigeria Data Protection Act 2023. This agreement is governed by the laws of the Federal Republic of Nigeria.');
