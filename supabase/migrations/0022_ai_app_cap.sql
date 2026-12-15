-- Ask Monelle's stop for everyone together. Per-user limits don't stop someone who makes
-- many free accounts, and the daily alert email only tells; this stops. The server adds up
-- what Ask Monelle has cost since a time (all users) before each question.
-- Only the server (service role) can call it: it's a total across everyone.

create index if not exists ai_usage_time on public.ai_usage (created_at);

create or replace function public.ai_cost_since(p_since timestamptz)
returns numeric
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(cost_usd), 0) from public.ai_usage where created_at >= p_since;
$$;

revoke all on function public.ai_cost_since(timestamptz) from public, anon, authenticated;
grant execute on function public.ai_cost_since(timestamptz) to service_role;
