# OAZI IMAGERY SIA

Service Intelligence Architecture: the signed-in system at app.oaziimagery.org that runs every OAZI IMAGERY engagement, from first enquiry to aftercare. See `OAZI IMAGERY SIA System Design` and the `SIA · UI/UX journey` for the full plan.

This folder is **phase 1: foundation**.

| Built | What it does |
|---|---|
| Database | People and roles, organisations, enquiries, projects and their 8-stage journey, fees, the outbox for automations, and an audit log. |
| Access rules | Row Level Security on every table. `is_admin()`, `can_see_project()` and `can_see_fee()` keep the policies short. Fees live in `project_finance` so members and editors never see them. |
| Sign-in | Email code only (6 digits, 10 minutes). Public sign-up is off. Unknown emails get the same reply as invited ones. |
| Overview | Admin start screen: enquiries, active projects, pipeline value, journey funnel, what needs attention, team workload, queued automations. Other roles see their own projects. |
| Enquiries | Inbox and detail. **Confirm call and invite client** creates the organisation, client contact and a project at Discovery call, assigns the owner and lead, queues the confirmation and invitation, and creates the client's login. |
| `submit-enquiry` | Edge Function for the website's contact form: Turnstile check, honeypot, rate limits (3 per email, 5 per IP an hour), insert. |
| Tests | `supabase/tests/database/rls.test.sql` signs in as each role and checks what comes back. |

Not yet built: pipeline board, proposals, contracts and e-signing, invoices and Paystack, schedule, messages, editor jobs, client space, reports, and actually sending the queued emails and WhatsApp messages. Those menu items show **Soon**.

## Run it locally

Needs Node 20.9+ and Docker Desktop running.

```
cd sia
npm install
npm run db:start        # local Supabase on ports 55320–55329
npm run db:reset        # applies migrations and loads supabase/seed.sql
npm run seed:users      # creates sign-in accounts for the sample team
npm run dev             # http://localhost:3000
```

Two env files, neither committed:

- `.env.development.local`: the **local** stack, used by `npm run dev` and `npm run seed:users`. Fill it from `npx supabase status -o env` (API_URL, PUBLISHABLE_KEY, SECRET_KEY).
- `.env.local`: the hosted **oazi-sia** project, used by production builds and by `npm run dev:hosted` (http://localhost:3001), which runs beside the local server.

Sign in as `zion@oaziimagery.org` (admin). Codes don't leave your computer: open Mailpit at http://127.0.0.1:55324 to read them.

## Hosted project

`oazi-sia` (ref `yegopxtbwrgqdfjuuiog`) in the ceempodtechnologiesltd Supabase organisation, London. Both migrations are applied there and the access tests pass against it. It holds no sample data: real people are added by an admin, and clients arrive through enquiries. Auth settings (sign-up off, 10-minute codes, the code email template, site URL) are set in the Supabase dashboard, because `config.jsonc` only applies to the local stack.

Run the access-rule tests with `npm run test:db`.

## If sign-in emails aren't arriving

An admin with the server settings can print a code for an existing account without email:

```
npm run admin:code -- someone@example.org
```

Request a code on the sign-in screen **first**, then run this: each new code replaces the previous one. It refuses emails that aren't active SIA accounts and never creates accounts.

## Layout

| Where | What |
|---|---|
| `src/app/sign-in` | Email-code sign-in. |
| `src/app/(app)` | Signed-in screens. `layout.tsx` builds each role's menu. |
| `src/proxy.ts` | Refreshes the session and sends signed-out visitors to sign-in. (Next.js 16 renamed `middleware` to `proxy`.) |
| `src/lib/supabase` | Clients: `server.ts` (as the signed-in person), `admin.ts` (server only, bypasses RLS, used only to create accounts). |
| `supabase/migrations` | Every database change, in order. Never edit the database by hand. |
| `supabase/functions` | Edge Functions. Secrets go in `supabase/functions/.env` locally and `supabase secrets set` in production. |

## Going live (later)

1. Create staging and production Supabase projects in OAZI GROUP's name; link with `supabase link` and push migrations.
2. Create a Netlify site with base directory `sia/` for app.oaziimagery.org, with the three env vars.
3. Set `TURNSTILE_SECRET_KEY` and `ALLOWED_ORIGINS` for `submit-enquiry`, add Turnstile to the website form, and point `ENQUIRY_ENDPOINT` in `src/components/Contact.js` at the function.
4. Configure Resend as the auth email sender, using the sign-in code template in `supabase/templates`.
