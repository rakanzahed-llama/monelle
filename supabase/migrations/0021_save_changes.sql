-- One save, all or nothing.
--
-- Some changes have several parts: putting money towards a goal updates the goal and adds a
-- record of it. Sent one by one, the first could be saved and the second not, and trying again
-- counted it twice. This saves every part in one transaction, and, for a card from Ask Monelle,
-- marks the card in that same transaction, so "Confirmed" always means it was saved.
--
-- It runs with her own rights (security invoker), so Row-Level Security, the two-step rule and
-- every check on the tables apply exactly as they do to a single change. It only accepts the tables
-- the screens change, and only ever updates or deletes her own rows.
--
-- p_ops: a list of {kind, table, ...}:
--   insert {row}, update {id, patch}, put {rows} (insert or replace by id), remove {ids}, profile {patch}
-- Returns false, with nothing saved, if the card was already decided.

create function public.save_changes(p_ops jsonb, p_thread uuid default null, p_proposal text default null, p_status text default null) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  op jsonb;
  item jsonb;
  kind text;
  tbl text;
  cols text;
  sets text;
  changed integer;
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if jsonb_typeof(p_ops) is distinct from 'array' then
    raise exception 'Unknown change' using errcode = '22023';
  end if;

  if p_thread is not null then
    if p_status is null or p_status not in ('confirmed', 'undone') then
      raise exception 'Unknown status' using errcode = '22023';
    end if;
    if not public.set_proposal_status(p_thread, p_proposal, p_status) then return false; end if;
  end if;

  for op in select value from jsonb_array_elements(p_ops) loop
    kind := op ->> 'kind';
    tbl := case when kind = 'profile' then 'profiles' else op ->> 'table' end;
    if kind is null or tbl is null or (kind <> 'profile' and tbl not in (
      'income_sources', 'budget_categories', 'financial_accounts', 'debts', 'transactions', 'savings_goals', 'goal_contributions',
      'shared_child_costs', 'support_receipts', 'arrangements', 'arrangement_payments', 'big_sums', 'bank_items', 'bank_rules'
    )) then
      raise exception 'Unknown change' using errcode = '22023';
    end if;

    if kind in ('insert', 'put') then
      for item in select value from jsonb_array_elements(case when kind = 'insert' then jsonb_build_array(op -> 'row') else op -> 'rows' end) loop
        -- Only the columns she sent, so the others get their defaults.
        select string_agg(format('%I', k), ', '), string_agg(format('%1$I = excluded.%1$I', k), ', ') filter (where k <> 'id')
        into cols, sets from jsonb_object_keys(item) as k;
        execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1)', tbl, cols)
          || case when kind = 'insert' then '' when sets is null then ' on conflict (id) do nothing' else ' on conflict (id) do update set ' || sets end
          using item;
      end loop;

    elsif kind in ('update', 'profile') then
      item := op -> 'patch';
      select string_agg(format('%I', k), ', ') into cols from jsonb_object_keys(item) as k;
      continue when cols is null;
      execute format('update public.%1$I set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where user_id = $2', tbl, cols)
        || case when kind = 'profile' then '' else ' and id = $3' end
        using item, uid, (op ->> 'id')::uuid;
      get diagnostics changed = row_count;
      -- Deleted on another device: say so, instead of "Saved".
      if changed = 0 then raise exception 'Nothing to update' using errcode = 'P0002'; end if;

    elsif kind = 'remove' then
      for item in select value from jsonb_array_elements(op -> 'ids') loop
        begin
          execute format('delete from public.%I where user_id = $1 and id = $2', tbl) using uid, (item #>> '{}')::uuid;
        exception when foreign_key_violation or restrict_violation then
          -- A category with spending from earlier months can't be deleted; hide it instead.
          if tbl <> 'budget_categories' then raise; end if;
          update public.budget_categories set archived = true where user_id = uid and id = (item #>> '{}')::uuid;
        end;
      end loop;

    else
      raise exception 'Unknown change' using errcode = '22023';
    end if;
  end loop;
  return true;
end $$;

revoke all on function public.save_changes(jsonb, uuid, text, text) from public, anon;
grant execute on function public.save_changes(jsonb, uuid, text, text) to authenticated;
