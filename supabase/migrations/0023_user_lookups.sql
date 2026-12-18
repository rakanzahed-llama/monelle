-- Fast lookup of one person's rows. Every screen reads these tables by user_id (and every
-- "own rows" policy checks it), but they had no index that starts with user_id, so the
-- database read the whole table, everyone's rows, to find hers. Fine with a few users,
-- slow with many. The other user tables already have one (see 0001, 0007, 0009, 0010).
create index if not exists income_sources_user on public.income_sources (user_id);
create index if not exists financial_accounts_user on public.financial_accounts (user_id);
create index if not exists debts_user on public.debts (user_id);
create index if not exists shared_child_costs_user on public.shared_child_costs (user_id, incurred_on);
create index if not exists arrangements_user on public.arrangements (user_id);
create index if not exists arrangement_payments_user on public.arrangement_payments (user_id, month);
