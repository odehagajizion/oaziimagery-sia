-- Hardening from the Supabase security advisor.
-- 1. Pin the search path on the updated_at trigger function.
-- 2. Trigger functions are never called directly: nobody gets EXECUTE.
--    (The RPC actions and role helpers stay callable by signed-in users on
--    purpose; each action checks the caller's role itself.)

alter function public.touch_updated_at() set search_path = public;

revoke execute on function public.touch_updated_at(), public.audit(),
  public.link_person_to_user(), public.on_enquiry_insert()
  from public, anon, authenticated;
