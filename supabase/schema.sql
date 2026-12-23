create table if not exists public.user_store_data (
  user_id uuid not null references auth.users (id) on delete cascade,
  store_key text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, store_key)
);

alter table public.user_store_data enable row level security;

drop policy if exists "Users can read their own shop data" on public.user_store_data;
create policy "Users can read their own shop data"
  on public.user_store_data for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own shop data" on public.user_store_data;
create policy "Users can insert their own shop data"
  on public.user_store_data for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own shop data" on public.user_store_data;
create policy "Users can update their own shop data"
  on public.user_store_data for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own shop data" on public.user_store_data;
create policy "Users can delete their own shop data"
  on public.user_store_data for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.ai_usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null default current_date,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, usage_date)
);

alter table public.ai_usage_daily enable row level security;

create or replace function public.consume_ai_request()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  if auth.uid() is null then
    return false;
  end if;

  insert into public.ai_usage_daily (user_id, usage_date, request_count)
  values (auth.uid(), current_date, 1)
  on conflict (user_id, usage_date)
  do update
    set request_count = public.ai_usage_daily.request_count + 1
    where public.ai_usage_daily.request_count < 20
  returning request_count into updated_count;

  return updated_count is not null;
end;
$$;

revoke all on function public.consume_ai_request() from public;
grant execute on function public.consume_ai_request() to authenticated;

create table if not exists public.live_voice_trials (
  user_id uuid primary key references auth.users (id) on delete cascade,
  used_at timestamptz not null default now()
);

alter table public.live_voice_trials enable row level security;

create or replace function public.has_used_live_voice_trial()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return false;
  end if;

  return exists (
    select 1
    from public.live_voice_trials
    where user_id = auth.uid()
  );
end;
$$;

create or replace function public.consume_live_voice_trial()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_user_id uuid;
begin
  if auth.uid() is null then
    return false;
  end if;

  insert into public.live_voice_trials (user_id)
  values (auth.uid())
  on conflict (user_id) do nothing
  returning user_id into inserted_user_id;

  return inserted_user_id is not null;
end;
$$;

revoke all on function public.has_used_live_voice_trial() from public;
revoke all on function public.consume_live_voice_trial() from public;
grant execute on function public.has_used_live_voice_trial() to authenticated;
grant execute on function public.consume_live_voice_trial() to authenticated;

grant select, insert, update, delete on public.user_store_data to authenticated;
