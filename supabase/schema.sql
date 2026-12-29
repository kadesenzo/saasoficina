-- AUREVON Auto SaaS — Schema inicial para Supabase (PostgreSQL)
-- Cole este arquivo inteiro no SQL Editor do seu projeto Supabase e clique em "Run".
-- Todas as tabelas ficam protegidas com Row Level Security (RLS) ativo e sem acesso público:
-- apenas o servidor backend usando SUPABASE_SERVICE_ROLE_KEY pode ler e gravar dados.

create table if not exists public.aurevon_state (
  id text primary key,
  payload jsonb not null,
  schema_version integer not null default 2,
  updated_at timestamptz not null default now()
);

create table if not exists public.aurevon_organizations (
  id text primary key,
  slug text unique not null,
  display_name text not null,
  legal_name text,
  cnpj text,
  status text not null,
  plan_code text not null,
  is_founder boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists idx_aurevon_organizations_status
  on public.aurevon_organizations (status);

create table if not exists public.aurevon_payments (
  id text primary key,
  organization_id text not null references public.aurevon_organizations(id) on delete cascade,
  kind text not null,
  status text not null,
  amount numeric(12,2) not null default 0,
  provider text,
  payment_method text,
  description text,
  due_date timestamptz,
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists idx_aurevon_payments_org
  on public.aurevon_payments (organization_id);

create index if not exists idx_aurevon_payments_status
  on public.aurevon_payments (status);

-- Segurança obrigatória: bloqueia acesso direto pela internet/navegador (anon/authenticated)
alter table public.aurevon_state enable row level security;
alter table public.aurevon_organizations enable row level security;
alter table public.aurevon_payments enable row level security;

revoke all on table public.aurevon_state from anon, authenticated;
revoke all on table public.aurevon_organizations from anon, authenticated;
revoke all on table public.aurevon_payments from anon, authenticated;
