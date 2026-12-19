-- Apply after daily.sql. Only raises graph-size limits; byte limits and account policies stay the same.
begin;
alter table public.workflow_snapshots drop constraint snapshot_shape;
alter table public.workflow_snapshots add constraint snapshot_shape check ((
    octet_length(document::text) <= 131072
    and document ->> 'format' = 'flowforge/1'
    and (document - 'format' - 'graph') = '{}'::jsonb
    and ((document -> 'graph') - array['name','steps','links','example','custom']) = '{}'::jsonb
    and jsonb_typeof(document #> '{graph,name}') = 'string'
    and char_length(document #>> '{graph,name}') between 1 and 54
    and jsonb_array_length(document #> '{graph,steps}') between 1 and 100
    and jsonb_array_length(document #> '{graph,links}') <= 160
  ) is true);
alter table public.daily_workflows drop constraint bounded_daily_input;
alter table public.daily_workflows add constraint bounded_daily_input check ((
    octet_length(payload::text) <= 196608
    and jsonb_typeof(payload)='object'
    and (payload - array['nodes','links','columns','rows'])='{}'::jsonb
    and jsonb_array_length(payload->'nodes') between 1 and 100
    and jsonb_array_length(payload->'links') <= 160
    and jsonb_array_length(payload->'columns') between 1 and 40
    and jsonb_array_length(payload->'rows') between 1 and 2000
  ) is true);
commit;
