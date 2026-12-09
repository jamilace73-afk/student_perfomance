create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z0-9._-]{3,30}$'),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;

create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create policy "Users can view their own profile and admins can view all profiles"
on public.profiles
for select
to authenticated
using ((select auth.uid()) = id or (select public.is_admin()));

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_username text;
begin
  normalized_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));

  if normalized_username !~ '^[a-z0-9._-]{3,30}$' then
    raise exception 'Username must be 3 to 30 characters and use letters, numbers, dots, underscores, or hyphens.';
  end if;

  insert into public.profiles (id, username)
  values (new.id, normalized_username);

  if coalesce(new.raw_app_meta_data ->> 'role', '') <> 'admin' then
    update auth.users
    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"user"}'::jsonb
    where id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

create table public.class_state (
  id smallint primary key default 1 check (id = 1),
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.class_state enable row level security;
revoke all on table public.class_state from public, anon, authenticated;
grant select, insert, update, delete on table public.class_state to authenticated;

create policy "Only admins can read the full shared class"
on public.class_state
for select
to authenticated
using ((select public.is_admin()));

create policy "Only admins can create the shared class"
on public.class_state
for insert
to authenticated
with check ((select public.is_admin()));

create policy "Only admins can update the shared class"
on public.class_state
for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy "Only admins can delete the shared class"
on public.class_state
for delete
to authenticated
using ((select public.is_admin()));

create or replace function public.get_shared_class_for_user()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  shared_state jsonb;
  safe_students jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required.';
  end if;

  select state into shared_state
  from public.class_state
  where id = 1;

  if shared_state is null then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', student.value -> 'id',
        'name', student.value -> 'name',
        'scores', (
          select jsonb_build_array(round(avg(score.value::numeric), 1))
          from jsonb_array_elements_text(
            coalesce(student.value -> 'scores', '[]'::jsonb)
          ) as score(value)
          having count(*) > 0
        )
      )
      order by student.ordinality
    ),
    '[]'::jsonb
  )
  into safe_students
  from jsonb_array_elements(
    coalesce(shared_state -> 'students', '[]'::jsonb)
  ) with ordinality as student(value, ordinality);

  return jsonb_set(shared_state, '{students}', safe_students);
end;
$$;

revoke all on function public.get_shared_class_for_user() from public, anon;
grant execute on function public.get_shared_class_for_user() to authenticated;

create table public.username_login_attempts (
  key_hash text primary key,
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);

create index username_login_attempts_window_idx
on public.username_login_attempts (window_started_at);

alter table public.username_login_attempts enable row level security;
revoke all on table public.username_login_attempts from public, anon, authenticated;
grant all on table public.username_login_attempts to service_role;

create or replace function public.check_username_login_rate_limit(p_key_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_attempts integer;
begin
  delete from public.username_login_attempts
  where window_started_at < now() - interval '1 day';

  insert into public.username_login_attempts as current_window
    (key_hash, window_started_at, attempts)
  values (p_key_hash, now(), 1)
  on conflict (key_hash) do update
  set window_started_at = case
        when current_window.window_started_at <= now() - interval '15 minutes' then now()
        else current_window.window_started_at
      end,
      attempts = case
        when current_window.window_started_at <= now() - interval '15 minutes' then 1
        else current_window.attempts + 1
      end
  returning attempts into current_attempts;

  return current_attempts <= 10;
end;
$$;

revoke all on function public.check_username_login_rate_limit(text) from public, anon, authenticated;
grant execute on function public.check_username_login_rate_limit(text) to service_role;
