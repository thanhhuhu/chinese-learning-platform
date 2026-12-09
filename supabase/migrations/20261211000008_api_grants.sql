-- Explicit table privileges for the Supabase API roles.
-- Newer Supabase projects no longer grant anon/authenticated access to tables in
-- public by default, so without this every query fails with 42501 (permission denied).
-- Row Level Security (enabled on every table) still decides which rows each user sees.
grant usage on schema public to anon, authenticated, service_role;

grant select on all tables in schema public to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- Tables created by later migrations get the same privileges.
alter default privileges in schema public grant select on tables to anon;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
