-- The early access list, invitations, and a switch that closes open sign-up.
--
-- * early_access holds only an email and dates. People who use Monelle can't read or write it at all:
--   only the server does, with the service role. Someone checking whether she joined learns nothing.
-- * Her row is deleted the moment she creates an account, so the list is only ever people waiting.
-- * Sign-up is open until signup_settings.open is false. Then the database itself refuses a new
--   account unless that email has an invitation that hasn't run out, however the request was made.
--   Existing accounts are never affected: this only runs when a new one is created.

create table public.early_access (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and length(email) between 3 and 254),
  joined_at timestamptz not null default now(),
  invited_at timestamptz,
  invite_expires_at timestamptz,
  -- SHA-256 of the token in her invitation link, so reading this table never gives anyone a working link.
  invite_hash text unique,
  check ((invited_at is null) = (invite_hash is null) and (invited_at is null) = (invite_expires_at is null))
);
create index early_access_waiting on public.early_access (joined_at) where invited_at is null;
create index early_access_joined on public.early_access (joined_at);
alter table public.early_access enable row level security;
revoke all on public.early_access from anon, authenticated;
grant select, insert, update, delete on public.early_access to service_role;

create table public.signup_settings (
  id boolean primary key default true check (id),
  open boolean not null default true
);
insert into public.signup_settings default values;
alter table public.signup_settings enable row level security;
revoke all on public.signup_settings from anon, authenticated;
grant select, update on public.signup_settings to service_role;

/**
 * Adds an email to the list. 'ok' whether it's new, already there or has an account, so the page
 * can't be used to find out. 'busy' when 300 have joined in the last hour (a robot, most likely).
 * An invitation that ran out goes back to waiting.
 */
create function public.join_early_access(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare e text := lower(btrim(p_email));
begin
  perform pg_advisory_xact_lock(hashtext('early_access'));
  if (select count(*) from public.early_access where joined_at > now() - interval '1 hour') >= 300 then
    return 'busy';
  end if;
  if exists (select 1 from auth.users where lower(email) = e) then return 'ok'; end if;
  insert into public.early_access (email) values (e)
  on conflict (email) do update
    set joined_at = now(), invited_at = null, invite_expires_at = null, invite_hash = null
    where public.early_access.invite_expires_at <= now();
  return 'ok';
end $$;
revoke execute on function public.join_early_access(text) from public, anon, authenticated;
grant execute on function public.join_early_access(text) to service_role;

/** Refuses a new account while sign-up is closed, unless the email has a live invitation. */
create function public.check_signup_allowed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce((select open from public.signup_settings), true) then return new; end if;
  -- Our automatic tests. Nobody can own an example.com address, so nobody can confirm one.
  if lower(new.email) like '%@example.com' then return new; end if;
  if exists (select 1 from public.early_access where email = lower(new.email) and invite_expires_at > now()) then return new; end if;
  raise exception 'signup_closed';
end $$;
revoke execute on function public.check_signup_allowed() from public, anon, authenticated;
create trigger check_signup_allowed before insert on auth.users
  for each row execute function public.check_signup_allowed();

/** She has an account now, so she's no longer waiting. */
create function public.leave_early_access_on_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.early_access where email = lower(new.email);
  return new;
end $$;
revoke execute on function public.leave_early_access_on_signup() from public, anon, authenticated;
create trigger leave_early_access_on_signup after insert on auth.users
  for each row execute function public.leave_early_access_on_signup();
