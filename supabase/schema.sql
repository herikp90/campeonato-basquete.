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


-- ===== Parte 2: Temporada, liga e saves (rode também, em uma nova consulta) =====

create table if not exists public.seasons (
  id          text primary key,
  mode        text not null,                -- 'temporada'
  data        jsonb not null,
  version     integer not null default 1,
  champion    integer,
  done        boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists seasons_mode_created_idx
  on public.seasons (mode, created_at desc);
alter table public.seasons enable row level security;

-- liga atual (key = 'league') e saves anteriores (key = 'saves')
create table if not exists public.game_state (
  key         text primary key,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);
alter table public.game_state enable row level security;
