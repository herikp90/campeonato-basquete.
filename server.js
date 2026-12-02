const express = require('express');
const path = require('path');
const crypto = require('crypto');
const E = require('./engine');
const { createMemoryStore } = require('./store-memory');
const L = require('./league');
const SEA = require('./season');
const CAR = require('./career');
const MKT = require('./market');

const TEAMS = require('./teams.json');
const TEAM_BY_ID = new Map(TEAMS.map(t => [t.id, t]));
const PORT = process.env.PORT || 3000;
const MAX_TOURNAMENTS = +process.env.MAX_TOURNAMENTS || 200;

// Com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env, tudo é gravado no Supabase:
// campeonatos (tabela tournaments), temporadas (seasons) e liga + saves (game_state).
// Sem elas, fica em memória (some ao fechar o servidor).
const USE_SUPABASE = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
let store, seasonStore, stateStore = null;
if (USE_SUPABASE) {
  const { createSupabaseStore, makeClient } = require('./store-supabase');
  const client = makeClient();
  store = createSupabaseStore({ client });
  seasonStore = createSupabaseStore({ client, table: 'seasons', isDone: SEA.isDone });
  stateStore = require('./state-supabase').createStateStore({ client });
} else {
  store = createMemoryStore({ max: MAX_TOURNAMENTS });
  seasonStore = createMemoryStore({ max: 100 });
}
let league = L.newLeague();
let saves = [];   // saves anteriores (registro enquanto o servidor está aberto)
const keepSave = (lg, reason) => { saves.push({ id: crypto.randomBytes(5).toString('hex'), reason, startYear: lg.config.startYear, endYear: lg.year, finishedAt: new Date().toISOString(), league: JSON.parse(JSON.stringify(lg)) }); if (saves.length > 20) saves.shift(); };

const httpError = (status, message) => Object.assign(new Error(message), { status });
const MODES = ['copa', 'br'];
const checkMode = mode => { if (!MODES.includes(mode)) throw httpError(400, 'mode deve ser copa ou br'); };

const summary = t => ({
  id: t.id, mode: t.mode, createdAt: t.createdAt, updatedAt: t.updatedAt || t.createdAt,
  done: E.isDone(t), champion: t.champion,
  championName: t.champion == null ? null : (TEAM_BY_ID.get(t.champion)?.n ?? null),
});

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));

// Liga e saves ficam em variáveis; depois de cada requisição que altera algo, grava no Supabase
// (só o que mudou, e uma gravação por vez, na ordem).
const lastSaved = {};
let persistChain = Promise.resolve();
const persistState = () => {
  if (!stateStore) return persistChain;
  persistChain = persistChain.then(async () => {
    for (const [key, value] of [['league', league], ['saves', saves]]) {
      const json = JSON.stringify(value);
      if (lastSaved[key] === json) continue;
      await stateStore.save(key, value);
      lastSaved[key] = json;
    }
  }).catch(e => console.error('[estado] falha ao gravar no Supabase:', e.message));
  return persistChain;
};
if (stateStore) app.use('/api', (req, res, next) => {
  if (req.method !== 'GET') {
    // espera a gravação terminar antes de responder: o front nunca vê algo que não foi salvo
    const end = res.end.bind(res);
    res.end = (...args) => { persistState().then(() => end(...args)); return res; };
  }
  next();
});

// Handlers podem ser async; qualquer erro cai no middleware de erro (JSON) no fim.
const wrap = fn => (req, res, next) => Promise.resolve().then(() => fn(req, res)).catch(next);
const load = async req => {
  const t = await store.get(req.params.id);
  if (!t) throw httpError(404, 'Torneio não encontrado');
  return t;
};

app.get('/api/health', (_, res) => res.json({ ok: true }));
app.get('/api/teams', (_, res) => res.json(TEAMS));

// ---------- liga: jogadores, treinadores, estilos, configuração da temporada ----------
app.get('/api/league', (_, res) => res.json(league));
app.get('/api/league/meta', (_, res) => res.json({ positions: L.POSITIONS, traits: L.TRAIT_LABELS, styles: L.STYLES, config: league.config }));
app.post('/api/league/new', (_, res) => {
  if (league.history.length) keepSave(league, 'novo save');   // não perde a liga anterior enquanto o servidor está aberto
  league = L.newLeague(); res.status(201).json(league);
});
app.patch('/api/league/players/:id/number', (req, res) => {
  res.json(L.setJerseyNumber(league, +req.params.id, req.body && req.body.num));
});

app.get('/api/tournaments', wrap(async (req, res) => {
  if (req.query.mode) checkMode(req.query.mode);
  const l = await store.list({ mode: req.query.mode, limit: +req.query.limit || 50 });
  res.json(l.map(summary));
}));

// Último torneio do formato (o front usa para retomar de onde parou).
// Precisa ficar ANTES de /:id.
app.get('/api/tournaments/latest', wrap(async (req, res) => {
  checkMode(req.query.mode);
  const t = await store.latest(req.query.mode);
  if (!t) throw httpError(404, 'Nenhum torneio ainda');
  res.json(t);
}));

app.post('/api/tournaments', wrap(async (req, res) => {
  const mode = req.body && req.body.mode;
  checkMode(mode);
  const t = E.newTournament(mode, TEAMS.map(x => x.id), crypto.randomBytes(6).toString('hex'));
  res.status(201).json(await store.create(t));
}));

app.get('/api/tournaments/:id', wrap(async (req, res) => res.json(await load(req))));

app.get('/api/tournaments/:id/pending', wrap(async (req, res) => res.json(E.pending(await load(req)))));

app.get('/api/tournaments/:id/standings', wrap(async (req, res) => {
  const t = await load(req);
  const rows = (teams, ms) => E.standings(teams, ms, t.tb);
  if (t.mode === 'copa') {
    return res.json(t.groups.map((g, i) => ({ group: 'ABCDEFGH'[i], rows: rows(g.teams, g.ms) })));
  }
  res.json(t.L.map(l => ({ name: l.name, rows: rows(l.teams, l.rounds.slice(0, t.played).flat()) })));
}));

app.post('/api/tournaments/:id/step', wrap(async (req, res) => {
  const t = await load(req); E.step(t); res.json(await store.save(t));
}));

app.post('/api/tournaments/:id/simulate', wrap(async (req, res) => {
  const t = await load(req); E.simulateAll(t); res.json(await store.save(t));
}));

// Salva o placar de uma partida assistida no front.
app.post('/api/tournaments/:id/matches/:matchId/result', wrap(async (req, res) => {
  const t = await load(req); E.setResult(t, req.params.matchId, req.body); res.json(await store.save(t));
}));

app.delete('/api/tournaments/:id', wrap(async (req, res) => {
  if (!(await store.remove(req.params.id))) throw httpError(404, 'Torneio não encontrado');
  res.status(204).end();
}));

// ---------- temporada: Liga (62 rodadas) + Copa intercaladas + playoffs (melhor de 5) ----------
const seasonSummary = s => ({
  id: s.id, year: s.year, createdAt: s.createdAt, updatedAt: s.updatedAt || s.createdAt, done: SEA.isDone(s),
  next: SEA.nextEvent(s), champion: s.champion, championName: s.champion == null ? null : (TEAM_BY_ID.get(s.champion)?.n ?? null),
  runnerUp: s.runnerUp, cupChampion: s.cupChampion,
});
const loadSeason = async req => {
  const s = await seasonStore.get(req.params.id);
  if (!s) throw httpError(404, 'Temporada não encontrada');
  return s;
};
app.get('/api/seasons', wrap(async (req, res) => res.json((await seasonStore.list({ limit: +req.query.limit || 50 })).map(seasonSummary))));
app.get('/api/seasons/latest', wrap(async (_, res) => {
  const s = await seasonStore.latest('temporada');
  if (!s) throw httpError(404, 'Nenhuma temporada ainda');
  res.json(s);
}));
app.post('/api/seasons', wrap(async (_, res) => {
  if (seasonArchived()) throw httpError(409, `A temporada de ${league.year} já terminou; avance o ano antes de criar outra`);
  const confOf = {}; league.teams.forEach(t => { confOf[t.id] = t.conference; });
  const s = SEA.newSeason({ year: league.year, teamIds: league.teams.map(t => t.id), confOf, config: league.config, id: crypto.randomBytes(6).toString('hex'), rosters: L.rostersOf(league) });
  res.status(201).json(await seasonStore.create(s));
}));
app.get('/api/seasons/:id', wrap(async (req, res) => res.json(await loadSeason(req))));
app.get('/api/seasons/:id/summary', wrap(async (req, res) => res.json(seasonSummary(await loadSeason(req)))));
app.get('/api/seasons/:id/pending', wrap(async (req, res) => res.json(SEA.pending(await loadSeason(req)))));
app.get('/api/seasons/:id/standings', wrap(async (req, res) => res.json(SEA.standings(await loadSeason(req)))));
app.post('/api/seasons/:id/step', wrap(async (req, res) => { const s = await loadSeason(req); SEA.step(s); res.json(await seasonStore.save(s)); }));
app.post('/api/seasons/:id/simulate', wrap(async (req, res) => { const s = await loadSeason(req); SEA.simulateAll(s); res.json(await seasonStore.save(s)); }));
app.post('/api/seasons/:id/matches/:matchId/result', wrap(async (req, res) => {
  const s = await loadSeason(req); SEA.setResult(s, req.params.matchId, req.body); res.json(await seasonStore.save(s));
}));
// Estatísticas individuais (scope: liga | copa | playoffs | all) e prêmios (3 candidatos cada; o usuário escolhe)
app.get('/api/seasons/:id/stats', wrap(async (req, res) => {
  const scope = req.query.scope || 'liga';
  if (!['liga', 'copa', 'playoffs', 'all'].includes(scope)) throw httpError(400, 'scope inválido');
  res.json(SEA.playerStats(await loadSeason(req), scope).filter(p => p.g > 0).sort((a, b) => b.pts - a.pts));
}));
app.get('/api/seasons/:id/awards', wrap(async (req, res) => res.json((await loadSeason(req)).awards || null)));
app.post('/api/seasons/:id/awards/:kind', wrap(async (req, res) => {
  const s = await loadSeason(req);
  SEA.pickAward(s, req.params.kind, req.body && req.body.id);
  SEA.archive(league, s);
  res.json(await seasonStore.save(s));
}));
// ---------- mercado, conflitos de camisa, virada de ano e saves ----------
const seasonArchived = () => league.history.some(h => h.year === league.year);
app.get('/api/league/conflicts', (_, res) => res.json(CAR.numberConflicts(league)));
app.get('/api/league/market', (_, res) => res.json(league.market && league.market.year === league.year ? league.market : null));
app.post('/api/league/market', (req, res) => {
  if (!seasonArchived()) throw httpError(409, 'O mercado abre quando a temporada termina e os prêmios são escolhidos');
  const i = req.body && req.body.intensity;
  if (i !== undefined && !(typeof i === 'number' && i >= .05 && i <= 1)) throw httpError(400, 'intensity deve ser um número entre 0,05 e 1');
  res.status(201).json(MKT.generateMarket(league, { intensity: i }));
});
app.post('/api/league/market/proposals/:id/approve', (req, res) => {
  const pr = MKT.approve(league, req.params.id);
  res.json({ proposal: pr, conflicts: CAR.numberConflicts(league) });
});
app.post('/api/league/market/proposals/:id/reject', (req, res) => res.json({ proposal: MKT.reject(league, req.params.id) }));
app.post('/api/league/market/close', (_, res) => res.json(MKT.closeMarket(league)));
app.get('/api/league/trades', (_, res) => res.json(league.trades));
app.post('/api/league/advance', (_, res) => {
  if (!seasonArchived()) throw httpError(409, 'Termine a temporada e escolha os 4 prêmios antes de avançar o ano');
  if (league.market && league.market.year === league.year && !league.market.closed) throw httpError(409, 'Decida as propostas do mercado ou feche o mercado antes de avançar');
  const conflicts = CAR.numberConflicts(league);
  if (conflicts.length) throw httpError(409, 'Há camisas repetidas no mesmo time; corrija antes de avançar (' + conflicts.map(c => `${c.teamName} #${c.num}`).join(', ') + ')');
  const out = CAR.advanceYear(league);
  if (out.cycleEnded) { keepSave(league, 'ciclo encerrado'); const saved = saves[saves.length - 1]; league = L.newLeague(); return res.json({ ...out, savedAs: saved.id, newLeagueYear: league.year }); }
  res.json(out);
});
app.get('/api/saves', (_, res) => res.json(saves.map(({ league: lg, ...m }) => ({ ...m, seasons: lg.history.length, champions: lg.history.map(h => ({ year: h.year, champion: h.champion.name })) }))));
app.get('/api/saves/:id', (req, res) => {
  const sv = saves.find(x => x.id === req.params.id);
  if (!sv) throw httpError(404, 'Save não encontrado');
  res.json(sv);
});
app.get('/api/league/history', (_, res) => res.json(league.history));
app.delete('/api/seasons/:id', wrap(async (req, res) => {
  if (!(await seasonStore.remove(req.params.id))) throw httpError(404, 'Temporada não encontrada');
  res.status(204).end();
}));

app.use('/api', (_, res) => res.status(404).json({ error: 'Rota não encontrada' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (_, res) => res.sendFile(path.join(__dirname, 'public', 'Campeonato_Basquete_Elencos_Atualizados.html')));

// Erros sempre em JSON (JSON malformado, corpo grande demais, bugs...).
// O front depende disso: resposta que não é JSON o faria cair no modo offline.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  const msg = err.type === 'entity.parse.failed' ? 'JSON inválido'
    : err.type === 'entity.too.large' ? 'Corpo da requisição grande demais'
    : status >= 500 ? 'Erro interno do servidor' : err.message;
  res.status(status).json({ error: msg });
});

// Carrega liga e saves do Supabase (se houver) antes de aceitar requisições.
async function init() {
  if (!stateStore) return;
  const lg = await stateStore.load('league');
  const sv = await stateStore.load('saves');
  if (lg) league = lg;
  if (Array.isArray(sv)) saves = sv;
  lastSaved.league = JSON.stringify(league); lastSaved.saves = JSON.stringify(saves);
  if (!lg) await persistState();   // primeira vez: grava a liga inicial
}
app.ready = init();

if (require.main === module) {
  app.ready.then(() => app.listen(PORT, () => console.log(`Campeonato de Basquete rodando em http://localhost:${PORT} (${USE_SUPABASE ? 'gravando no Supabase' : 'em memória'})`)))
  .catch(e => { console.error('Falha ao iniciar:', e.message); process.exit(1); });
}
module.exports = app;
