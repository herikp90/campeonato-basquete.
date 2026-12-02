-- Rode no Supabase: SQL Editor > New query > colar > Run.

create table if not exists public.tournaments (
  id          text primary key,
  mode        text not null check (mode in ('copa', 'br')),
  data        jsonb not null,               -- o torneio inteiro (grupos, jogos, placares...)
  version     integer not null default 1,   -- trava otimista: evita duas requisições sobrescreverem uma à outra
  champion    integer,                      -- id do time campeão (null enquanto não termina)
  done        boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists tournaments_mode_created_idx
  on public.tournaments (mode, created_at desc);

-- Segurança: RLS ligado e SEM policies = ninguém acessa pela chave pública (anon).
-- Só o servidor, com a service_role key, consegue ler/escrever.
alter table public.tournaments enable row level security;
