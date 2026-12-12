-- Monelle: pay days, bill days and whether there is a former partner.
--
-- 1. Setup used to guess the day she is paid and the day each bill is due, without
--    telling her. day_checked says whether she has told us the real day. Guessed days
--    are shown as "day not checked" and never cause a phone reminder.
-- 2. Pay can arrive weekly or every two weeks. income_sources.amount is still the
--    monthly amount (finance.ts works it out); pay_amount is what arrives each time
--    and next_pay_on is one of her pay days, to count from.
-- 3. has_former_partner: asked when her situation is "Starting fresh" or "Prefer not
--    to say". Null means she wasn't asked (src/lib/kids.ts decides what to show).
--
-- No new tables, so the existing row-level security covers these columns.
-- Older versions of the app don't send the new values: the function fills them in.

alter table profiles add column has_former_partner boolean;

alter table income_sources
  add column pay_amount numeric(12,2) check (pay_amount >= 0),
  add column next_pay_on date,
  add column day_checked boolean not null default true,
  add constraint income_sources_frequency_check check (frequency in ('monthly', 'two_weeks', 'weekly')),
  add constraint income_sources_support_monthly check (not is_support or frequency = 'monthly');

alter table budget_categories add column day_checked boolean not null default true;

-- People who already set up: rows made by setup that still have the guessed day.
-- Setup saves everything in one transaction, so created_at equals onboarded_at.
update income_sources i set day_checked = false
from profiles p
where p.user_id = i.user_id and i.created_at = p.onboarded_at and not i.is_support and i.pay_day = 1;

update budget_categories c set day_checked = false
from profiles p
where p.user_id = c.user_id and c.created_at = p.onboarded_at and c.bucket = 'fixed'
  and (c.system_key = 'debt_minimums' and c.due_day = 22
    or (c.name, c.due_day) in (('Rent or mortgage', 1), ('Utilities', 12), ('Insurance', 15), ('Phone', 20), ('Streaming and apps', 15), ('Childcare', 1), ('Child support I pay', 1)));

-- complete_onboarding() is the 0018 function, also saving the new values.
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

  insert into public.budget_categories (user_id, name, bucket, monthly_limit, due_day, owner, sort_order, system_key, day_checked)
  select me, x.name, x.bucket, x.monthly_limit, x.due_day, x.owner, x.sort_order, x.system_key, coalesce(x.day_checked, x.due_day is null)
  from jsonb_to_recordset(p_categories) as x(name text, bucket public.bucket, monthly_limit numeric, due_day int, owner public.owner_tag, sort_order int, system_key text, day_checked boolean);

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
