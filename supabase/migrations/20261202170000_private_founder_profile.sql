create table public.founder_profile (
  id text primary key check (id = 'founder'),
  profile jsonb not null check (jsonb_typeof(profile) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.founder_profile enable row level security;

revoke all on table public.founder_profile from public, anon, authenticated;
grant select, insert, update on table public.founder_profile to service_role;
