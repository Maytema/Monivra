-- The account's cloud copy of the data file, and the plan that decides about automatic copies.
-- Every row belongs to one account; the rules below let a person read and remove only their own rows.
-- Writes to the copy go through save_backup(), which checks the plan on the server.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  created_at timestamptz not null default now()
);

create table public.cloud_backups (
  user_id uuid primary key references auth.users (id) on delete cascade,
  payload text not null check (octet_length(payload) <= 20971520),
  automatic boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.cloud_backups enable row level security;

-- Read and delete only one's own rows. There is no insert or update policy: a row is written only by save_backup.
create policy "profile: read own" on public.profiles for select using (auth.uid() = user_id);
create policy "backup: read own" on public.cloud_backups for select using (auth.uid() = user_id);
create policy "backup: delete own" on public.cloud_backups for delete using (auth.uid() = user_id);

-- Every new account gets a free profile. The plan is changed only by the billing service, never by the app.
create function public.handle_new_account() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id);
  return new;
end $$;

create trigger on_account_created after insert on auth.users
  for each row execute function public.handle_new_account();

-- Saves the copy. Only subscribers keep a copy on the server (manual or automatic); the check happens here, so an
-- older app cannot skip it. Free accounts keep their data on the phone and in their own files.
create function public.save_backup(p_payload text, p_auto boolean) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_plan text;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  select plan into v_plan from public.profiles where user_id = auth.uid();
  if coalesce(v_plan, 'free') <> 'pro' then
    raise exception 'cloud copies need Pro' using errcode = '42501';
  end if;
  insert into public.cloud_backups (user_id, payload, automatic, updated_at)
  values (auth.uid(), p_payload, p_auto, v_now)
  on conflict (user_id) do update
    set payload = excluded.payload, automatic = excluded.automatic, updated_at = excluded.updated_at;
  return v_now;
end $$;

revoke all on function public.save_backup(text, boolean) from public;
grant execute on function public.save_backup(text, boolean) to authenticated;
