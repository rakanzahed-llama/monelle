-- Monelle: whether she has children.
--
-- Setup asks "Do you share costs for children with a former partner?" with three
-- answers: we share costs, I have children but we don't, I don't have children.
-- Until now only shares_child_costs was saved, so "no children" and "children,
-- not shared" looked the same. has_children is null for people who set up before
-- this; the app then works it out from what she has entered (src/lib/kids.ts).
-- She can change it on Your details. Child screens, Ask Monelle's suggestions and
-- Learn use it to leave out what doesn't apply to her.
--
-- complete_onboarding() is the 0004 function with one more line, saving it.

alter table profiles add column has_children boolean;

create or replace function public.complete_onboarding(
  p_profile jsonb,
  p_income jsonb,
  p_categories jsonb,
  p_accounts jsonb,
  p_debts jsonb,
  p_goals jsonb
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  -- Lock her profile row so two submissions can't both get through.
  perform 1 from public.profiles where user_id = me and onboarded_at is null for update;
  if not found then
    raise exception 'Onboarding is already complete' using errcode = 'P0001';
  end if;

  update public.profiles set
    first_name = coalesce(nullif(left(trim(p_profile->>'first_name'), 80), ''), first_name),
    situation = p_profile->>'situation',
    involvement = p_profile->>'involvement',
    shares_child_costs = (p_profile->>'shares_child_costs')::boolean,
    has_children = (p_profile->>'has_children')::boolean,
    child_cost_share_pct = (p_profile->>'child_cost_share_pct')::int,
    onboarded_at = now()
  where user_id = me;

  insert into public.income_sources (user_id, name, amount, pay_day, owner, is_support)
  select me, x.name, x.amount, x.pay_day, x.owner, x.is_support
  from jsonb_to_recordset(p_income) as x(name text, amount numeric, pay_day int, owner public.owner_tag, is_support boolean);

  insert into public.budget_categories (user_id, name, bucket, monthly_limit, due_day, owner, sort_order, system_key)
  select me, x.name, x.bucket, x.monthly_limit, x.due_day, x.owner, x.sort_order, x.system_key
  from jsonb_to_recordset(p_categories) as x(name text, bucket public.bucket, monthly_limit numeric, due_day int, owner public.owner_tag, sort_order int, system_key text);

  insert into public.financial_accounts (user_id, name, account_type, balance, owner)
  select me, x.name, x.account_type, x.balance, x.owner
  from jsonb_to_recordset(p_accounts) as x(name text, account_type text, balance numeric, owner public.owner_tag);

  insert into public.debts (user_id, name, balance, interest_rate, minimum_payment, owner)
  select me, x.name, x.balance, x.interest_rate, x.minimum_payment, x.owner
  from jsonb_to_recordset(p_debts) as x(name text, balance numeric, interest_rate numeric, minimum_payment numeric, owner public.owner_tag);

  insert into public.savings_goals (user_id, title, is_emergency_fund, target_amount, current_amount, monthly_contribution)
  select me, x.title, x.is_emergency_fund, x.target_amount, coalesce(x.current_amount, 0), x.monthly_contribution
  from jsonb_to_recordset(p_goals) as x(title text, is_emergency_fund boolean, target_amount numeric, current_amount numeric, monthly_contribution numeric);
end $$;
