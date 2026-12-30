-- Pneumorest requests storage (Supabase / PostgreSQL)
-- Run this whole file once in: Supabase Dashboard > SQL Editor > New query.
-- Security model:
--   * Anonymous visitors (anon role) may ONLY insert a new request.
--     Column-level grants + RLS + a trigger guarantee they cannot read
--     orders, cannot set status/notes, and cannot fake created_at.
--   * Authenticated users whose email is in public.team_members
--     (and active = true) may read requests and update follow-up fields.
--   * No public read. No delete via API. No service_role key is needed
--     by the front-end; never put one in the site or this repo.
-- Team logins themselves are Supabase Auth users created in the dashboard
-- (Authentication > Users). This schema does not create any accounts.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Team allowlist: one row per person allowed to see/follow up orders.
-- ---------------------------------------------------------------------
create table if not exists public.team_members (
  email        text primary key check (email = lower(email) and email like '%@%'),
  user_id      uuid not null unique references auth.users (id) on delete cascade,
  display_name text,
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

alter table public.team_members enable row level security;

create or replace function public.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.user_id = auth.uid() and tm.active
  );
$$;

revoke all on public.team_members from anon;
revoke all on public.team_members from public;
grant select (email, user_id, display_name, active) on public.team_members to authenticated;

drop policy if exists team_members_select_own on public.team_members;
create policy team_members_select_own
  on public.team_members
  for select
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Requests: every field of the two public forms, plus follow-up state.
-- ---------------------------------------------------------------------
create table if not exists public.requests (
  id                uuid primary key default gen_random_uuid(),
  kind              text not null check (kind in ('service', 'device')),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  status            text not null default 'new'
                      check (status in ('new', 'contacted', 'in_progress', 'waiting', 'done', 'cancelled')),
  followup_notes    text,
  updated_by        uuid references auth.users (id) on delete set null,
  -- contact fields present in both forms
  contact_name      text,
  phone             text not null check (btrim(phone) <> ''),
  email             text,
  area              text,
  address           text,
  notes             text,
  source_page       text,
  -- service form (request-service.html)
  services          text[] not null default '{}',
  problems          text[] not null default '{}',
  patient_name      text,
  age               integer,
  medical_history   text,
  timing            text,
  specific_date     timestamptz,
  timing_notes      text,
  whatsapp_same     boolean not null default false,
  -- device form (devices.html)
  purpose           text,
  device_types      text[] not null default '{}',
  model             text,
  duration          text,
  prescription      text,
  needed_date       date,
  -- raw snapshot of the submitted form (future-proof for new fields)
  details           jsonb not null default '{}'::jsonb
);

alter table public.requests enable row level security;

-- ---------------------------------------------------------------------
-- Guards: force server-side values on insert; stamp updates by team.
-- ---------------------------------------------------------------------
create or replace function public.sanitize_request_insert()
returns trigger
language plpgsql
as $$
begin
  new.id := gen_random_uuid();
  new.created_at := now();
  new.updated_at := now();
  new.status := 'new';
  new.followup_notes := null;
  new.updated_by := null;
  return new;
end;
$$;

drop trigger if exists requests_sanitize_insert on public.requests;
create trigger requests_sanitize_insert
  before insert on public.requests
  for each row execute function public.sanitize_request_insert();

create or replace function public.stamp_request_update()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.uid(), old.updated_by);
  -- follow-up edits must never rewrite the original request facts
  new.kind := old.kind;
  new.created_at := old.created_at;
  new.phone := old.phone;
  new.contact_name := old.contact_name;
  new.email := old.email;
  new.area := old.area;
  new.address := old.address;
  new.notes := old.notes;
  new.services := old.services;
  new.problems := old.problems;
  new.patient_name := old.patient_name;
  new.age := old.age;
  new.medical_history := old.medical_history;
  new.timing := old.timing;
  new.specific_date := old.specific_date;
  new.timing_notes := old.timing_notes;
  new.whatsapp_same := old.whatsapp_same;
  new.purpose := old.purpose;
  new.device_types := old.device_types;
  new.model := old.model;
  new.duration := old.duration;
  new.prescription := old.prescription;
  new.needed_date := old.needed_date;
  new.details := old.details;
  new.source_page := old.source_page;
  return new;
end;
$$;

drop trigger if exists requests_stamp_update on public.requests;
create trigger requests_stamp_update
  before update on public.requests
  for each row execute function public.stamp_request_update();

-- ---------------------------------------------------------------------
-- Row Level Security policies.
-- ---------------------------------------------------------------------
drop policy if exists requests_anon_insert on public.requests;
create policy requests_anon_insert
  on public.requests
  for insert
  to anon
  with check (true);

drop policy if exists requests_team_select on public.requests;
create policy requests_team_select
  on public.requests
  for select
  to authenticated
  using (public.is_team_member());

drop policy if exists requests_team_update on public.requests;
create policy requests_team_update
  on public.requests
  for update
  to authenticated
  using (public.is_team_member())
  with check (public.is_team_member());

-- No SELECT/UPDATE/DELETE policy for anon, and no DELETE policy at all:
-- the public can never read orders through the API.

-- ---------------------------------------------------------------------
-- Column privileges (defense in depth on top of RLS):
-- anon may insert only the request fields, never status/follow-up/audit.
-- authenticated team members may update only follow-up fields.
-- ---------------------------------------------------------------------
revoke all on public.requests from anon;
revoke all on public.requests from authenticated;
revoke all on public.requests from public;

grant insert (
  id, kind,
  contact_name, phone, email, area, address, notes, source_page,
  services, problems, patient_name, age, medical_history,
  timing, specific_date, timing_notes, whatsapp_same,
  purpose, device_types, model, duration, prescription, needed_date,
  details
) on public.requests to anon;

grant select on public.requests to authenticated;
grant update (status, followup_notes, updated_at, updated_by)
  on public.requests to authenticated;

create index if not exists requests_created_at_idx
  on public.requests (created_at desc);
create index if not exists requests_status_idx
  on public.requests (status);
create index if not exists requests_kind_idx
  on public.requests (kind);

-- ---------------------------------------------------------------------
-- After creating each team member in Authentication > Users, run a
-- snippet like the one below (replace the emails with the real team
-- emails approved by Osama). Do NOT commit real emails/passwords here.
-- ---------------------------------------------------------------------
-- insert into public.team_members (email, user_id, display_name)
-- select lower(u.email), u.id, null
-- from auth.users u
-- where lower(u.email) in (
--   'team-member-1@example.com',
--   'team-member-2@example.com'
-- )
-- on conflict (email) do update
--   set user_id = excluded.user_id, active = true;
