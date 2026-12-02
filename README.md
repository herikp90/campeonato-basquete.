# Campeonato de Basquete

Simulador de campeonato (32 times) com dois formatos — **copa** (8 grupos + mata-mata) e **br**
(dois torneios de 16 em pontos corridos + grande final). Dá para simular tudo ou **assistir** a
partidas; o placar de cada partida assistida é salvo no servidor.

## Rodando

```bash
npm install
npm start        # http://localhost:3000
npm test         # motor, store, API e sincronia do motor embutido no front
```

Variáveis de ambiente: `PORT` (3000) e `MAX_TOURNAMENTS` (200).

> **Fase atual (INSTRUCOES_OFICIAIS):** só front + back, **sem banco**. O estado vive em memória e salva sozinho enquanto o servidor está aberto; ao fechar, nada fica no disco. O Supabase está fora do escopo até nova autorização (os arquivos `store-supabase.js`, `store.js` e `supabase/` ficam no repositório, mas não são usados).

## Estrutura

| Arquivo | O que faz |
|---|---|
| `engine.js` | Regras: sorteio, simulação, tabelas, avanço de fases, validação de placar |
| `league.js` | Liga: 32 times, jogadores (posição 1–5, camisa, idade, overall, 5 características), treinadores, estilos e config da temporada |
| `game.js` | Partida simulada com box score individual (mesmos números do jogo 2D), box a partir do placar e validação do box vindo do front |
| `career.js` | Evolução por idade, aposentadoria, virada de ano, camisas repetidas |
| `market.js` | Mercado de transferências (1 por 1, mesma posição, um par de times por janela) |
| `season.js` | Temporada: calendário Liga (62 rodadas) + Copa (7 etapas) intercalados, playoffs melhor de 5 |
| `store-memory.js` | Persistência em memória (a usada agora) |
| `store.js` / `store-supabase.js` | Não usados nesta fase |
| `supabase/schema.sql` | Tabela do banco |
| `server.js` | API Express + serve o front |
| `public/Campeonato_Basquete_Elencos_Atualizados.html` | Front (funciona sem servidor, em modo offline com `localStorage`, inclusive a Temporada) |
| `teams.json` | Os 32 times e elencos |

> O front traz uma cópia do `engine.js` para o modo offline. `test/sync.test.js` falha se as duas divergirem —
> se mexer no motor, copie a mudança para dentro do HTML.

## API

| Método | Rota | |
|---|---|---|
| GET | `/api/teams` | times e elencos |
| GET | `/api/tournaments?mode=copa\|br&limit=` | resumos |
| GET | `/api/tournaments/latest?mode=` | último torneio do formato (404 se não houver) |
| POST | `/api/tournaments` `{mode}` | cria e sorteia |
| GET | `/api/tournaments/:id` | torneio completo |
| GET | `/api/tournaments/:id/pending` | jogos da etapa atual (aceitam resultado) |
| GET | `/api/tournaments/:id/standings` | classificação |
| POST | `/api/tournaments/:id/step` | simula a etapa atual |
| POST | `/api/tournaments/:id/simulate` | simula até o fim |
| POST | `/api/tournaments/:id/matches/:matchId/result` `{ga,gb,ot}` | **salva o placar de uma partida** |
| DELETE | `/api/tournaments/:id` | apaga |
| GET | `/api/league` | liga atual: times, conferências, treinadores, estilos e jogadores |
| GET | `/api/league/meta` | posições, características, estilos e config da temporada |
| POST | `/api/league/new` | gera uma liga nova (ano 2000) |
| PATCH | `/api/league/players/:id/number` `{num}` | troca a camisa (0–99, única no time; Herik fica com a 10) |

### Temporada (modo `temporada`)

O front tem a aba **Temporada** (funciona também sem servidor, abrindo o HTML direto: o estado fica no `localStorage` do navegador): jogos assistíveis, classificação, Copa, playoffs, estatísticas, prêmios (os 4 de uma vez), mercado (todas as propostas de uma vez), camisas repetidas, virada de ano e histórico.

Liga de 62 rodadas (ida e volta contra os 31 adversários) com as 7 etapas da Copa intercaladas (uma a cada 8 rodadas; a Copa termina na rodada 56). Depois, playoffs com os 4 melhores de cada conferência, melhor de 5 (casa da melhor campanha, fora, casa, fora, casa): 1×4 e 2×3, final de conferência e final.

| Método | Rota | |
|---|---|---|
| POST | `/api/seasons` | cria a temporada do ano atual da liga |
| GET | `/api/seasons`, `/api/seasons/latest`, `/api/seasons/:id`, `/:id/summary` | consulta |
| GET | `/api/seasons/:id/pending` | jogos da etapa atual (aceitam resultado) |
| GET | `/api/seasons/:id/standings` | classificação por conferência |
| POST | `/api/seasons/:id/step` | simula a etapa atual (rodada, etapa da Copa ou jogo de playoffs) |
| POST | `/api/seasons/:id/simulate` | simula até o fim |
| POST | `/api/seasons/:id/matches/:matchId/result` `{ga,gb,ot}` | salva placar de jogo assistido |
| GET | `/api/seasons/:id/stats?scope=liga\|copa\|playoffs\|all` | estatísticas individuais (pontos, 2/3, rebotes, assistências, roubos, tocos, turnovers) |
| GET | `/api/seasons/:id/awards` | 3 candidatos de cada prêmio: `mvp`, `dpoy`, `coach` (treinador do ano), `scorer` (cestinha, pontos totais) |
| POST | `/api/seasons/:id/awards/:kind` `{id}` | você escolhe o vencedor entre os 3 candidatos; ao escolher os 4, a temporada vai pro histórico |
| GET | `/api/league/history` | campeão, vice, campeão da Copa e prêmios de cada temporada |
| DELETE | `/api/seasons/:id` | apaga |

### Fim de temporada: mercado, virada de ano e saves

Fluxo de cada ano: simular a temporada → escolher os 4 prêmios (a temporada vai pro histórico) → mercado → corrigir camisas repetidas → avançar o ano.

| Método | Rota | |
|---|---|---|
| POST | `/api/league/market` `{intensity?}` | abre a janela do ano (só depois dos prêmios). `intensity` de 0,05 a 1; padrão 0,35; 1 = reformulação total |
| GET | `/api/league/market` | propostas do ano (`pendente`, `aprovada`, `recusada`) |
| POST | `/api/league/market/proposals/:id/approve` \| `/reject` | você decide cada proposta; aprovar devolve também as camisas repetidas |
| POST | `/api/league/market/close` | fecha a janela (o que sobrou é recusado) |
| GET | `/api/league/conflicts` | camisas repetidas no mesmo time (corrija com o PATCH de número) |
| GET | `/api/league/trades` | trocas feitas |
| POST | `/api/league/advance` | aposenta, evolui e vira o ano. Bloqueia se a temporada não terminou, se há mercado aberto ou camisa repetida |
| GET | `/api/saves`, `/api/saves/:id` | saves anteriores (só leitura, enquanto o servidor está aberto) |

**Evolução.** A cada virada de ano cada jogador muda as 5 características por uma curva que depende só da idade (sobe até ~25, estabiliza até ~27 e cai depois), mais sorte própria do ano e de cada característica. O overall inicial não dá vantagem (testado: ganho médio igual para overall 70 e 82). O overall é sempre a média das características, entre 40 e 99.

**Aposentadoria e ciclo.** Quem termina a temporada com 38 anos se aposenta. Em 2022 (último ano do ciclo) toda a geração se aposenta, o save é guardado em `/api/saves` e começa uma liga nova em 2000. Se alguém se aposentar no meio do ciclo (não acontece no ciclo padrão), entra um novato de 16 anos na mesma posição.

**Mercado.** Trocas 1 por 1 entre jogadores da mesma posição (diferença de overall até 8). Cada par de times negocia no máximo uma vez por janela, então na reformulação total cada jogador negocia com um time diferente. O jogador que chega assume a vaga do que saiu e mantém a camisa; se repetir com alguém do novo time, você corrige à mão (Herik fica com a 10, então o outro jogador é que muda).

**Bola de 3 e estatísticas.** No jogo 2D e na simulação, ~38% das tentativas são de 3 (acerto ~35%; 2 pontos ~52%), com ~16 assistências, ~5 roubos e ~3 tocos por time. A característica de 3, a de 2, a defesa e o físico de cada jogador, a posição e o estilo do treinador mudam a decisão e o acerto. Não há lances livres. O jogo 2D devolve `box` junto com o placar (`{ga,gb,ot,box:{h,a}}`, 5 linhas por time na ordem do elenco); se o box não fechar com o placar, o servidor distribui as estatísticas a partir do placar.

**Prêmios.** Só a fase regular conta. MVP: produção por jogo (pontos, rebotes, assistências, roubos, tocos, menos turnovers e arremessos errados) ponderada pela campanha do time. DPOY: roubos, tocos e rebotes ponderados pela defesa do time. Treinador do ano: vitórias acima do esperado pelo elenco. Cestinha: pontos totais.

Erros sempre voltam em JSON `{ "error": "..." }` (o front depende disso).

## Supabase

Com `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no `.env` (copie de `.env.example`), tudo é gravado no Supabase:
campeonatos (`tournaments`), temporadas (`seasons`) e a liga + saves (`game_state`). Antes, rode `supabase/schema.sql`
inteiro no SQL Editor (as duas partes). Sem essas variáveis, tudo fica em memória.

## Deploy

`render.yaml` configura o serviço no Render (plano gratuito). Defina `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`
no painel do Render. O plano gratuito "dorme" após alguns minutos sem uso; como o estado fica no Supabase, nada se perde.
