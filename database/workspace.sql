-- Bootstrap an empty FlowForge project. A snapshot is immutable, even for its owner.
begin;
create schema if not exists flowforge_private;
revoke all on schema flowforge_private from public, anon, authenticated;

create table public.workflow_snapshots (
  id uuid primary key default gen_random_uuid(),
  ordinal bigint generated always as identity,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  document jsonb not null,
  constraint snapshot_shape check ((
    octet_length(document::text) <= 131072
    and document ->> 'format' = 'flowforge/1'
    and (document - 'format' - 'graph') = '{}'::jsonb
    and ((document -> 'graph') - array['name','steps','links','example','custom']) = '{}'::jsonb
    and jsonb_typeof(document #> '{graph,name}') = 'string'
    and char_length(document #>> '{graph,name}') between 1 and 54
    and jsonb_array_length(document #> '{graph,steps}') between 1 and 24
    and jsonb_array_length(document #> '{graph,links}') < 24
  ) is true)
);
create table public.run_summaries (
  id uuid primary key default gen_random_uuid(),
  ordinal bigint generated always as identity,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  name text not null check (char_length(name) between 1 and 54),
  rows integer not null check (rows between 1 and 2000),
  success boolean not null
);
create index workflow_snapshots_by_owner on public.workflow_snapshots (owner_id, created_at desc, ordinal desc);
create index run_summaries_by_owner on public.run_summaries (owner_id, created_at desc, ordinal desc);

alter table public.workflow_snapshots enable row level security;
alter table public.run_summaries enable row level security;
revoke all on public.workflow_snapshots, public.run_summaries from public, anon, authenticated;
grant select, delete on public.workflow_snapshots, public.run_summaries to authenticated;
grant insert (owner_id, document) on public.workflow_snapshots to authenticated;
grant insert (owner_id, name, rows, success) on public.run_summaries to authenticated;
create policy own_snapshots on public.workflow_snapshots for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_summaries on public.run_summaries for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- Serialize simultaneous writes for one account, never evict a saved workflow.
create function flowforge_private.bound_workspace() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 0));
  if tg_table_name = 'workflow_snapshots' then
    if exists (select 1 from public.workflow_snapshots where owner_id = new.owner_id offset 40) then
      raise exception 'Workflow limit reached. Remove a snapshot before saving another.';
    end if;
  else
    delete from public.run_summaries where owner_id = new.owner_id and id in (
      select id from public.run_summaries where owner_id = new.owner_id
      order by created_at desc, ordinal desc offset 30
    );
  end if;
  return new;
end;
$$;
revoke all on function flowforge_private.bound_workspace() from public, anon, authenticated;
create trigger bound_snapshots after insert on public.workflow_snapshots
  for each row execute function flowforge_private.bound_workspace();
create trigger trim_history after insert on public.run_summaries
  for each row execute function flowforge_private.bound_workspace();
commit;
