-- Tempus Standalone — Public Website Visitor Counter (Supabase Free Plan)
-- Review carefully before running manually in Supabase Dashboard -> SQL Editor.
-- DO NOT execute automatically from local tooling.
--
-- Security & Privacy:
-- - Stores ONLY a single aggregate counter row (zero IP addresses, zero personal data).
-- - Does NOT modify or weaken existing public_feedback tables or RLS policies.
-- - Direct INSERT/UPDATE/DELETE by anon/authenticated roles is revoked.
-- - Increments happen strictly through the atomic SECURITY DEFINER RPC function.

create table if not exists public.site_visit_counter (
  id text primary key check (id = 'tempus-landing'),
  visit_count bigint not null default 0 check (visit_count >= 0),
  updated_at timestamptz not null default now()
);

-- Initialize the single counter row at 0 if it does not yet exist
insert into public.site_visit_counter (id, visit_count)
values ('tempus-landing', 0)
on conflict (id) do nothing;

-- Enable Row Level Security (RLS)
alter table public.site_visit_counter enable row level security;

-- Public visitors can read the shared aggregate count
drop policy if exists "Public can read visit counter" on public.site_visit_counter;
create policy "Public can read visit counter"
  on public.site_visit_counter
  for select
  to anon, authenticated
  using (true);

-- Explicit protection: clients cannot directly INSERT, UPDATE, or DELETE counter rows
revoke insert, update, delete on table public.site_visit_counter from anon, authenticated;
grant select on table public.site_visit_counter to anon, authenticated;

-- Atomic server-side increment RPC function
create or replace function public.increment_website_visit()
returns bigint
language sql
security definer
set search_path = ''
as $$
  insert into public.site_visit_counter (id, visit_count, updated_at)
  values ('tempus-landing', 1, pg_catalog.now())
  on conflict (id) do update
    set visit_count = public.site_visit_counter.visit_count + 1,
        updated_at = pg_catalog.now()
  returning visit_count;
$$;

revoke all on function public.increment_website_visit() from public;
grant execute on function public.increment_website_visit() to anon, authenticated;
