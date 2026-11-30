-- Tidy-ups from the security advisor after phase 4.
-- 1. require_production is only used inside the insert guard.
revoke execute on function public.require_production(uuid) from authenticated;

-- 2. Keep pg_net out of the public schema. Its functions live in the "net"
--    schema either way, so kick_outbox() is unaffected.
drop extension if exists pg_net;
create extension pg_net with schema extensions;
