-- Ask Monelle: only a confirmed card can be undone.
--
-- 0016 let a card that was still pending be marked 'undone' too, which would stop
-- her confirming it later. Pending cards go to confirmed, cancelled or failed, as
-- before; confirmed cards go to failed or undone.

create or replace function public.set_proposal_status(p_thread uuid, p_proposal text, p_status text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  current_status text;
begin
  if p_status not in ('confirmed', 'cancelled', 'failed', 'undone') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  select proposals -> p_proposal ->> 'status' into current_status
  from public.chat_threads where id = p_thread and user_id = (select auth.uid()) for update;
  if current_status is null then return false; end if;
  if not (
    (current_status = 'pending' and p_status in ('confirmed', 'cancelled', 'failed'))
    or (current_status = 'confirmed' and p_status in ('failed', 'undone'))
  ) then return false; end if;
  update public.chat_threads
  set proposals = jsonb_set(proposals, array[p_proposal, 'status'], to_jsonb(p_status)) #- array[p_proposal, 'noted']
  where id = p_thread and user_id = (select auth.uid());
  return true;
end $$;

revoke all on function public.set_proposal_status(uuid, text, text) from public, anon;
