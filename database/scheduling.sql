-- Apply once after workspace.sql to distinguish scheduled runs in private history.
begin;
alter table public.run_summaries add column scheduled boolean not null default false;
grant insert (scheduled) on public.run_summaries to authenticated;
commit;
