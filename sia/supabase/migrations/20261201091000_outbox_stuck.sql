-- An email whose send run was killed (for example by the Edge Function time
-- limit) stays claimed with no result. After its 5-minute lock it is tried
-- again; after 5 such tries it is marked failed instead of looping forever.
create or replace function public.claim_outbox(p_limit int default 20)
returns setof public.outbox language plpgsql security definer set search_path = public as $$
begin
  update outbox set status = 'skipped', last_error = 'Too old to send (queued over 3 days ago)'
   where status = 'queued' and channel = 'email' and created_at < now() - interval '3 days';
  update outbox set status = 'failed', locked_until = null,
                    last_error = coalesce(last_error, 'The send was interrupted 5 times')
   where status = 'queued' and channel = 'email' and attempts >= 5 and locked_until < now();
  return query
    update outbox o set locked_until = now() + interval '5 minutes', attempts = o.attempts + 1
     where o.id in (
       select id from outbox
        where status = 'queued' and channel = 'email' and next_attempt_at <= now()
          and (locked_until is null or locked_until < now())
        order by created_at
        limit greatest(1, least(p_limit, 50))
        for update skip locked)
    returning o.*;
end $$;
revoke execute on function public.claim_outbox(int) from public, anon, authenticated;
grant execute on function public.claim_outbox(int) to service_role;
