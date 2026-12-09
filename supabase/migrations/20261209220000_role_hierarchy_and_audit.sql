create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'super_admin'),
    false
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin', false);
$$;

revoke all on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated;

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  target_user_id uuid references auth.users (id) on delete set null,
  event_type text not null check (event_type in (
    'user_signed_in',
    'class_results_viewed',
    'class_state_changed',
    'admin_access_requested',
    'admin_access_approved',
    'admin_access_rejected',
    'admin_account_invited'
  )),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now()
);

create index audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_id_idx on public.audit_logs (actor_id);

alter table public.audit_logs enable row level security;
revoke all on table public.audit_logs from public, anon, authenticated;
grant select on table public.audit_logs to authenticated;
grant insert on table public.audit_logs to service_role;
grant usage, select on sequence public.audit_logs_id_seq to service_role;

create policy "Admins can view audit logs"
on public.audit_logs
for select
to authenticated
using ((select public.is_admin()));

create table public.admin_access_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz
);

create unique index admin_access_requests_one_pending_per_user_idx
on public.admin_access_requests (user_id)
where status = 'pending';

create index admin_access_requests_pending_idx
on public.admin_access_requests (requested_at)
where status = 'pending';

alter table public.admin_access_requests enable row level security;
revoke all on table public.admin_access_requests from public, anon, authenticated;
grant select on table public.admin_access_requests to authenticated;

create policy "Only super admins can view access requests"
on public.admin_access_requests
for select
to authenticated
using ((select public.is_super_admin()));

drop policy "Only admins can read the full shared class" on public.class_state;
drop policy "Only admins can create the shared class" on public.class_state;
drop policy "Only admins can update the shared class" on public.class_state;
drop policy "Only admins can delete the shared class" on public.class_state;

create policy "Only super admins can read the full shared class"
on public.class_state
for select
to authenticated
using ((select public.is_super_admin()));

create policy "Only super admins can create the shared class"
on public.class_state
for insert
to authenticated
with check ((select public.is_super_admin()));

create policy "Only super admins can update the shared class"
on public.class_state
for update
to authenticated
using ((select public.is_super_admin()))
with check ((select public.is_super_admin()));

create policy "Only super admins can delete the shared class"
on public.class_state
for delete
to authenticated
using ((select public.is_super_admin()));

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

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"user"}'::jsonb
  where id = new.id;

  if coalesce(new.raw_user_meta_data ->> 'request_admin_access', 'false') = 'true' then
    insert into public.admin_access_requests (user_id)
    values (new.id);

    insert into public.audit_logs (actor_id, target_user_id, event_type)
    values (new.id, new.id, 'admin_access_requested');
  end if;

  return new;
end;
$$;

create or replace function public.log_class_state_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (actor_id, event_type, details)
  values (
    auth.uid(),
    'class_state_changed',
    jsonb_build_object('operation', lower(tg_op))
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.log_class_state_change() from public, anon, authenticated;

create trigger audit_class_state_changes
after insert or update or delete on public.class_state
for each row execute function public.log_class_state_change();

create or replace function public.log_user_sign_in()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null
    or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'user' then
    raise exception 'A signed-in user account is required.';
  end if;

  insert into public.audit_logs (actor_id, event_type)
  values (current_user_id, 'user_signed_in');
end;
$$;

revoke all on function public.log_user_sign_in() from public, anon;
grant execute on function public.log_user_sign_in() to authenticated;

create or replace function public.get_shared_class_for_user()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  shared_state jsonb;
  safe_students jsonb;
begin
  if current_user_id is null
    or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'user' then
    raise exception 'A signed-in user account is required.';
  end if;

  insert into public.audit_logs (actor_id, event_type)
  values (current_user_id, 'class_results_viewed');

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

create or replace function public.review_admin_access_request(
  p_request_id uuid,
  p_decision text,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.admin_access_requests%rowtype;
  target_email_confirmed_at timestamptz;
  resulting_status text;
  audit_event text;
begin
  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Invalid review decision.';
  end if;

  if not exists (
    select 1
    from auth.users
    where id = p_actor_id
      and raw_app_meta_data ->> 'role' = 'super_admin'
  ) then
    raise exception 'Only a super admin can review admin access requests.';
  end if;

  select * into request_row
  from public.admin_access_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Admin access request not found.';
  end if;
  if request_row.status <> 'pending' then
    raise exception 'Admin access request has already been reviewed.';
  end if;

  if p_decision = 'approve' then
    select email_confirmed_at into target_email_confirmed_at
    from auth.users
    where id = request_row.user_id;

    if target_email_confirmed_at is null then
      raise exception 'The account email must be confirmed before approval.';
    end if;

    update auth.users
    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
    where id = request_row.user_id;

    resulting_status := 'approved';
    audit_event := 'admin_access_approved';
  else
    resulting_status := 'rejected';
    audit_event := 'admin_access_rejected';
  end if;

  update public.admin_access_requests
  set status = resulting_status,
      reviewed_by = p_actor_id,
      reviewed_at = now()
  where id = p_request_id;

  insert into public.audit_logs (actor_id, target_user_id, event_type)
  values (p_actor_id, request_row.user_id, audit_event);

  return jsonb_build_object(
    'request_id', p_request_id,
    'user_id', request_row.user_id,
    'status', resulting_status
  );
end;
$$;

revoke all on function public.review_admin_access_request(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.review_admin_access_request(uuid, text, uuid) to service_role;

create or replace function public.prune_audit_logs()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.audit_logs
  where created_at < now() - interval '90 days';
$$;

revoke all on function public.prune_audit_logs() from public, anon, authenticated;
grant execute on function public.prune_audit_logs() to service_role;

create extension if not exists pg_cron with schema pg_catalog;

do $$
declare
  existing_job_id bigint;
begin
  for existing_job_id in
    select jobid
    from cron.job
    where jobname = 'student-performance-prune-audit-logs'
  loop
    perform cron.unschedule(existing_job_id);
  end loop;

  perform cron.schedule(
    'student-performance-prune-audit-logs',
    '0 3 * * *',
    'select public.prune_audit_logs();'
  );
end;
$$;
