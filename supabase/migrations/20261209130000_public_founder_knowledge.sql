create table if not exists public.founder_knowledge (
  id text primary key,
  category text not null,
  title text not null check (length(btrim(title)) > 0),
  content text not null check (length(btrim(content)) > 0),
  tags text[] not null default '{}',
  visibility text not null check (visibility in ('public', 'private')),
  updated_at timestamptz not null default now()
);

alter table public.founder_knowledge enable row level security;

revoke all on table public.founder_knowledge from public, anon, authenticated;
grant select on table public.founder_knowledge to anon, authenticated;
grant select, insert, update, delete on table public.founder_knowledge to service_role;

drop policy if exists "Public founder knowledge is readable by everyone"
  on public.founder_knowledge;
create policy "Public founder knowledge is readable by everyone"
  on public.founder_knowledge
  for select
  to anon, authenticated
  using (visibility = 'public');

create or replace function public.set_founder_knowledge_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.set_founder_knowledge_updated_at()
  from public, anon, authenticated;
grant execute on function public.set_founder_knowledge_updated_at()
  to service_role;

drop trigger if exists founder_knowledge_updated_at
  on public.founder_knowledge;
create trigger founder_knowledge_updated_at
  before update on public.founder_knowledge
  for each row execute function public.set_founder_knowledge_updated_at();

insert into public.founder_knowledge (id, category, title, content, tags, visibility)
values
  (
    'founder-identity',
    'founder',
    'Founder identity',
    'Ibrahim Alula Makokha, nicknamed Sigon, is Kenyan. He is from Mumias, Kakamega County, and is currently based in Eldoret, Uasin Gishu County. Ibrahim is the founder and original creator of SIGON AI.',
    array['founder', 'creator', 'developer', 'owner', 'identity', 'origin'],
    'public'
  ),
  (
    'founder-education',
    'founder',
    'Education',
    'Ibrahim studied at the University of Eldoret and graduated in 2026 with a Bachelor of Information Technology. He attended Wamukoya Muslim Primary School and St. Mathias Kholera Boys Secondary School.',
    array['education', 'university', 'degree', 'school', 'graduation'],
    'public'
  ),
  (
    'founder-professional-background',
    'founder',
    'Professional background',
    'Ibrahim has approximately two years of cyber-café experience, including Microsoft Word, Excel, Access and Publisher; data entry; document preparation; typing and formatting; online research; customer support; and uploading, downloading, printing and scanning documents. He is interested in artificial intelligence, AI training and data annotation.',
    array['work', 'career', 'experience', 'skills', 'cyber cafe', 'data annotation'],
    'public'
  ),
  (
    'sigon-ai-origin',
    'history',
    'SIGON AI origin and timeline',
    'SIGON is the founder''s personal nickname. Ibrahim created SIGON AI on 15 October 2026, and it was first published on 18 October 2026. He was motivated by his passion for artificial intelligence and technology and wanted to create a powerful AI platform.',
    array['origin', 'name', 'meaning', 'creation', 'created', 'publication', 'inspiration', 'history'],
    'public'
  ),
  (
    'sigon-ai-vision',
    'vision',
    'SIGON AI vision',
    'The vision for SIGON AI is to develop an intelligent, useful and capable AI platform that can serve users across different needs and languages.',
    array['vision', 'mission', 'goals', 'languages', 'ambition'],
    'public'
  ),
  (
    'sigon-pay',
    'project',
    'SIGON PAY',
    'SIGON PAY is a separate digital payment project associated with the founder. No claim about its operational or launch status is made by this record.',
    array['project', 'payment', 'SIGON PAY'],
    'public'
  ),
  (
    'sigon-online-services',
    'project',
    'SIGON Online Services',
    'SIGON Online Services is an associated technology and digital services brand founded by Ibrahim Alula Makokha. It is a distinct brand and should not be confused with SIGON PAY.',
    array['project', 'brand', 'digital services', 'technology', 'SIGON Online Services'],
    'public'
  )
on conflict (id) do update
set category = excluded.category,
    title = excluded.title,
    content = excluded.content,
    tags = excluded.tags,
    visibility = excluded.visibility,
    updated_at = now();
