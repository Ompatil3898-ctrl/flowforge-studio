-- Apply once after workspace.sql. A share grants read access to one immutable version.
begin;
create unique index snapshot_identity on public.workflow_snapshots(id, owner_id);
create table public.snapshot_shares (
  snapshot_id uuid not null,
  owner_id uuid not null default auth.uid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  slot smallint not null check (slot between 1 and 10),
  primary key (snapshot_id, recipient_id),
  unique (snapshot_id, slot),
  foreign key (snapshot_id, owner_id) references public.workflow_snapshots(id, owner_id) on delete cascade,
  check (owner_id <> recipient_id)
);
create index shares_by_recipient on public.snapshot_shares(recipient_id, snapshot_id);
create index shares_by_owner on public.snapshot_shares(owner_id, snapshot_id);
alter table public.snapshot_shares enable row level security;
revoke all on public.snapshot_shares from public, anon, authenticated;
grant select, delete on public.snapshot_shares to authenticated;
grant insert(snapshot_id, owner_id, recipient_id, slot) on public.snapshot_shares to authenticated;
create policy read_share on public.snapshot_shares for select to authenticated
  using (owner_id = (select auth.uid()) or recipient_id = (select auth.uid()));
-- The composite FK guarantees the signed-in grantor actually owns this version.
create policy grant_share on public.snapshot_shares for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy revoke_share on public.snapshot_shares for delete to authenticated
  using (owner_id = (select auth.uid()) or recipient_id = (select auth.uid()));
create policy shared_snapshots on public.workflow_snapshots for select to authenticated
  using (id in (select snapshot_id from public.snapshot_shares where recipient_id = (select auth.uid())));
commit;
