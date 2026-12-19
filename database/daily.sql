-- Apply after workspace.sql and scheduling.sql. No service-role key is required.
begin;
create schema flowforge_jobs;
revoke all on schema flowforge_jobs from public, anon, authenticated;
grant usage on schema flowforge_jobs to anon;

create table flowforge_jobs.runner (
  singleton boolean primary key default true check(singleton),
  verifier bytea not null check (octet_length(verifier)=32)
);
revoke all on flowforge_jobs.runner from public, anon, authenticated;
alter table flowforge_jobs.runner enable row level security;

create table public.daily_workflows (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  name text not null check(char_length(trim(name)) between 1 and 54),
  payload jsonb not null,
  claimed_on date,
  completed_at timestamptz,
  last_result jsonb,
  constraint bounded_daily_input check ((
    octet_length(payload::text) <= 196608
    and jsonb_typeof(payload)='object'
    and (payload - array['nodes','links','columns','rows'])='{}'::jsonb
    and jsonb_array_length(payload->'nodes') between 1 and 24
    and jsonb_array_length(payload->'links') < 24
    and jsonb_array_length(payload->'columns') between 1 and 40
    and jsonb_array_length(payload->'rows') between 1 and 2000
  ) is true)
);
alter table public.daily_workflows enable row level security;
revoke all on public.daily_workflows from public, anon, authenticated;
grant select, delete on public.daily_workflows to authenticated;
grant insert(owner_id,name,payload) on public.daily_workflows to authenticated;
create policy own_daily on public.daily_workflows for all to authenticated
  using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));

-- Keep work per invocation bounded. Serialize concurrent reservations at the limit.
create function flowforge_jobs.capacity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(983721005);
  if exists (select 1 from public.daily_workflows offset 19) then
    raise exception 'Daily slots full';
  end if;
  return new;
end;
$$;
revoke all on function flowforge_jobs.capacity() from public, anon, authenticated;
create trigger daily_capacity before insert on public.daily_workflows
  for each row execute function flowforge_jobs.capacity();

-- PostgREST supplies lower-case headers. Deny missing keys and unprovisioned installations.
create function flowforge_jobs.authorized() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from flowforge_jobs.runner where verifier =
      sha256(convert_to(nullif(current_setting('request.headers',true),'')::jsonb ->> 'x-flowforge-runner','UTF8'))
  );
$$;
revoke all on function flowforge_jobs.authorized() from public, anon, authenticated;
grant execute on function flowforge_jobs.authorized() to anon;

-- Only the runner can claim inputs. Concurrent or repeated calls skip existing claims.
create function flowforge_jobs.claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  batch jsonb;
begin
  if not flowforge_jobs.authorized() then raise insufficient_privilege; end if;
  with picked as (
    select id from public.daily_workflows
      where claimed_on is distinct from today order by created_at limit 4 for update skip locked
  ), claimed as (
    update public.daily_workflows w set claimed_on=today,completed_at=null,last_result=null
    from picked where w.id=picked.id returning w.id,w.payload,w.claimed_on
  )
  select coalesce(jsonb_agg(to_jsonb(c)),'[]'::jsonb) into batch from claimed c;
  return batch;
end;
$$;
create function flowforge_jobs.finish(results jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare
  item jsonb;
  job public.daily_workflows%rowtype;
  recorded integer := 0;
begin
  if not flowforge_jobs.authorized() then raise insufficient_privilege; end if;
  if jsonb_array_length(results)>4 then raise exception 'Batch too large'; end if;
  for item in select jsonb_array_elements(results) loop
    update public.daily_workflows set completed_at=clock_timestamp(),
      last_result=jsonb_build_object('success',(item->>'success')::boolean, 'counts',item->'counts')
      where id=(item->>'id')::uuid and completed_at is null
        and claimed_on=(item->>'claimed_on')::date returning * into job;
    if found then
      insert into public.run_summaries(owner_id,name,rows,success,scheduled)
        values(job.owner_id,job.name,jsonb_array_length(job.payload->'rows'),(item->>'success')::boolean,true);
      recorded := recorded+1;
    end if;
  end loop;
  return recorded;
end;
$$;
revoke all on function flowforge_jobs.claim(), flowforge_jobs.finish(jsonb) from public, anon, authenticated;
grant execute on function flowforge_jobs.claim(), flowforge_jobs.finish(jsonb) to anon;

-- Only invoker wrappers are exposed through the Data API.
create function public.daily_ready() returns boolean language sql stable security invoker set search_path=''
  as $$ select flowforge_jobs.authorized() $$;
create function public.daily_claim() returns jsonb language sql security invoker set search_path=''
  as $$ select flowforge_jobs.claim() $$;
create function public.daily_finish(results jsonb) returns integer language sql security invoker set search_path=''
  as $$ select flowforge_jobs.finish(results) $$;
revoke all on function public.daily_ready(), public.daily_claim(), public.daily_finish(jsonb) from public, anon, authenticated;
grant execute on function public.daily_ready(), public.daily_claim(), public.daily_finish(jsonb) to anon;
commit;
