-- Tempus Standalone — Public Feedback & Ratings Table (Supabase Free Plan)
-- Run this SQL in your Supabase Dashboard -> SQL Editor.
-- IMPORTANT: Only public feedback belongs in Supabase.
-- All private OJT records (attendance, journal, calendar, DTTR, profile, settings)
-- stay strictly local in the user's browser IndexedDB.

create extension if not exists pgcrypto;

create table if not exists public.public_feedback (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  rating integer not null check (rating between 1 and 5),
  message text not null check (char_length(btrim(message)) between 5 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists idx_public_feedback_created_at
  on public.public_feedback (created_at desc);

-- Enable Row Level Security (RLS)
alter table public.public_feedback enable row level security;

-- Public visitors can read published feedback
drop policy if exists "Public can read feedback" on public.public_feedback;
create policy "Public can read feedback"
  on public.public_feedback
  for select
  to anon, authenticated
  using (true);

-- Public visitors can insert validated feedback rows
-- NOTE: RLS alone does NOT prevent automated spam.
-- For production, consider routing inserts through a Supabase Edge Function
-- with Cloudflare Turnstile verification and IP-based rate limiting,
-- then revoking direct anon INSERT access.
drop policy if exists "Public can submit validated feedback" on public.public_feedback;
create policy "Public can submit validated feedback"
  on public.public_feedback
  for insert
  to anon, authenticated
  with check (
    char_length(btrim(display_name)) between 1 and 80
    and rating between 1 and 5
    and char_length(btrim(message)) between 5 and 1000
  );

-- Explicit protection: no UPDATE or DELETE policies are granted to anon/authenticated,
-- so visitors cannot modify or delete existing feedback.
revoke update, delete on table public.public_feedback from anon, authenticated;
grant select, insert on table public.public_feedback to anon, authenticated;
