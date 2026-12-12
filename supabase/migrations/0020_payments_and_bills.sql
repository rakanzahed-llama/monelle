-- Monelle: support days, debt payments and bills that don't come every month.
--
-- 1. Support days: when she wasn't sure, setup saved the 28th as if she had told us.
--    Mark those as not checked, so nothing is called late (or printed for a lawyer)
--    from a guess.
-- 2. debts.payment_checked: false when she hasn't said what she pays each month. A blank
--    used to be saved as $0, which made her spending money look too high.
-- 3. Bills every 3, 6 or 12 months: monthly_limit is still the monthly amount
--    (finance.ts works it out); bill_amount is the whole bill and next_due_on is one of
--    its due dates, to count from.
--
-- No new tables, so the existing row-level security covers these columns.
-- Older versions of the app don't send the new values: the function fills them in.

update income_sources i set day_checked = false
from profiles p
where p.user_id = i.user_id and i.created_at = p.onboarded_at and i.is_support and i.pay_day = 28;

alter table debts add column payment_checked boolean not null default true;
update debts set payment_checked = false where minimum_payment = 0 and balance > 0;

alter table budget_categories
  add column every_months int not null default 1,
  add column bill_amount numeric(12,2) check (bill_amount >= 0),
  add column next_due_on date,
  add constraint budget_categories_every_months_check check (every_months in (1, 3, 6, 12)),
  add constraint budget_categories_not_monthly_check check (every_months = 1 or (bucket = 'fixed' and bill_amount is not null));

-- complete_onboarding() is the 0019 function, also saving the new values.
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
    has_former_partner = (p_profile->>'has_former_partner')::boolean,
    child_cost_share_pct = (p_profile->>'child_cost_share_pct')::int,
    onboarded_at = now()
  where user_id = me;

  insert into public.income_sources (user_id, name, amount, pay_day, owner, is_support, frequency, pay_amount, next_pay_on, day_checked)
  select me, x.name, x.amount, x.pay_day, x.owner, x.is_support, coalesce(x.frequency, 'monthly'), x.pay_amount, x.next_pay_on, coalesce(x.day_checked, x.is_support)
  from jsonb_to_recordset(p_income) as x(name text, amount numeric, pay_day int, owner public.owner_tag, is_support boolean, frequency text, pay_amount numeric, next_pay_on date, day_checked boolean);

  insert into public.budget_categories (user_id, name, bucket, monthly_limit, due_day, owner, sort_order, system_key, day_checked, every_months, bill_amount, next_due_on)
  select me, x.name, x.bucket, x.monthly_limit, x.due_day, x.owner, x.sort_order, x.system_key, coalesce(x.day_checked, x.due_day is null), coalesce(x.every_months, 1), x.bill_amount, x.next_due_on
  from jsonb_to_recordset(p_categories) as x(name text, bucket public.bucket, monthly_limit numeric, due_day int, owner public.owner_tag, sort_order int, system_key text, day_checked boolean, every_months int, bill_amount numeric, next_due_on date);

  insert into public.financial_accounts (user_id, name, account_type, balance, owner)
  select me, x.name, x.account_type, x.balance, x.owner
  from jsonb_to_recordset(p_accounts) as x(name text, account_type text, balance numeric, owner public.owner_tag);

  insert into public.debts (user_id, name, balance, interest_rate, minimum_payment, owner, payment_checked)
  select me, x.name, x.balance, x.interest_rate, x.minimum_payment, x.owner, coalesce(x.payment_checked, x.minimum_payment > 0 or x.balance = 0)
  from jsonb_to_recordset(p_debts) as x(name text, balance numeric, interest_rate numeric, minimum_payment numeric, owner public.owner_tag, payment_checked boolean);

  insert into public.savings_goals (user_id, title, is_emergency_fund, target_amount, current_amount, monthly_contribution)
  select me, x.title, x.is_emergency_fund, x.target_amount, coalesce(x.current_amount, 0), x.monthly_contribution
  from jsonb_to_recordset(p_goals) as x(title text, is_emergency_fund boolean, target_amount numeric, current_amount numeric, monthly_contribution numeric);
end $$;
