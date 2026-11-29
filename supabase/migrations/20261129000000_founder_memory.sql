create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  profile jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (char_length(category) between 1 and 60),
  title text not null check (char_length(title) between 1 and 120),
  category_key text generated always as (lower(btrim(category))) stored,
  title_key text generated always as (lower(btrim(title))) stored,
  content text not null check (char_length(content) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, category_key, title_key)
);

create index if not exists memories_user_updated_idx
  on public.memories (user_id, updated_at desc);

alter table public.user_profiles enable row level security;
alter table public.memories enable row level security;

create policy "Users can view their own profile"
  on public.user_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own profile"
  on public.user_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own profile"
  on public.user_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own profile"
  on public.user_profiles for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can view their own memories"
  on public.memories for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can create their own memories"
  on public.memories for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own memories"
  on public.memories for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own memories"
  on public.memories for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.user_profiles to authenticated;
grant select, insert, update, delete on public.memories to authenticated;
