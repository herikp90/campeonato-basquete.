// Temporada: calendário integrado de Liga (62 rodadas) + Copa (7 etapas) + playoffs (melhor de 5).
// Estado em JSON puro. A Copa é um torneio 'copa' do engine.js embutido na temporada.

const E = require('./engine');
const G = require('./game');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const CUP_STAGES = 7;              // 3 rodadas de grupos + oitavas, quartas, semi e final
const CUP_EVERY = 8;               // uma etapa da Copa a cada 8 rodadas da Liga
const ROUND_NAMES = ['Quartas de final', 'Final de conferência', 'Final'];

// Calendário: rodadas da Liga com etapas da Copa intercaladas. A Copa termina na rodada 56 de 62.
function buildCalendar(rounds) {
  const cal = []; let cup = 0;
  for (let r = 0; r < rounds; r++) {
    cal.push({ type: 'liga', round: r });
    if ((r + 1) % CUP_EVERY === 0 && cup < CUP_STAGES) cal.push({ type: 'copa', stage: cup++ });
  }
  while (cup < CUP_STAGES) cal.push({ type: 'copa', stage: cup++ }); // segurança para ligas curtas
  return cal;
}

// config: league.config; confOf: { teamId: 'A'|'B' }
function newSeason({ year, teamIds, confOf, config, id, rosters }) {
  if (!rosters || teamIds.some(t => !rosters[t])) throw new Error('Elencos ausentes');
  const order = shuffle(teamIds);
  const rounds = E.circle(order, 'r');           // 31 rodadas de ida + 31 de volta, todos os times jogam em todas
  if (rounds.length !== config.regularSeasonGames) throw new Error('Calendário não bate com o número de jogos da temporada');
  const tb = {}; teamIds.forEach(t => tb[t] = Math.random());
  const S = {
    id, mode: 'temporada', year, createdAt: new Date().toISOString(),
    teamIds: [...teamIds], conf: { ...confOf }, config, tb, rosters,
    cup: E.newTournament('copa', teamIds, id + '-copa'),
    rounds, calendar: buildCalendar(rounds.length), cursor: 0,
    po: null, champion: null, runnerUp: null, cupChampion: null, awards: null, awardsDone: false, archived: false,
  };
  settle(S);
  return S;
}

// ---- partidas com estatísticas individuais ----
function playGame(S, m) {
  const r = G.simulateGame(S.rosters[m.h], S.rosters[m.a]);
  m.res = { ga: r.ga, gb: r.gb, ot: r.ot }; m.box = r.box;
}

// ---- classificação da fase regular ----
function regularRows(S, ids, upTo) {
  const o = {}; ids.forEach(id => o[id] = { id, j: 0, v: 0, d: 0, gp: 0, gc: 0 });
  S.rounds.slice(0, upTo ?? S.rounds.length).flat().forEach(m => {
    if (!m.res) return;
    const h = o[m.h], a = o[m.a], { ga, gb } = m.res;
    if (!h || !a) return;
    h.j++; a.j++; h.gp += ga; h.gc += gb; a.gp += gb; a.gc += ga;
    if (ga > gb) { h.v++; a.d++; } else { a.v++; h.d++; }
  });
  return Object.values(o).sort((x, y) => y.v - x.v || (y.gp - y.gc) - (x.gp - x.gc) || y.gp - x.gp || S.tb[x.id] - S.tb[y.id]);
}
const regularDone = S => S.cursor >= S.calendar.length;
function roundsPlayed(S) { return S.calendar.slice(0, S.cursor).filter(e => e.type === 'liga').length; }
function standings(S) {
  const upTo = roundsPlayed(S);
  return ['A', 'B'].map(c => ({ conference: c, rows: regularRows(S, S.teamIds.filter(t => S.conf[t] === c), upTo) }));
}

// ---- playoffs ----
const winsOf = (s, id) => s.games.filter(g => g.res && E.winner(g) === id).length;
function newSeries(S, round, tag, hi, lo) {
  const s = { id: `p${round}-${tag}`, round, hi, lo, games: [], winner: null, wins: { [hi]: 0, [lo]: 0 } };
  addGame(S, s);
  return s;
}
function addGame(S, s) {
  const n = s.games.length, homeIsHi = S.config.playoffs.homePattern[n];
  s.games.push({ id: `${s.id}-g${n}`, day: n, h: homeIsHi ? s.hi : s.lo, a: homeIsHi ? s.lo : s.hi, res: null });
}
function startPlayoffs(S) {
  const rows = standings(S), top = c => rows.find(x => x.conference === c).rows.slice(0, S.config.playoffs.qualifiersPerConference).map(r => r.id);
  const seeds = { A: top('A'), B: top('B') };
  const series = [];
  ['A', 'B'].forEach(c => {
    const q = seeds[c];
    series.push(newSeries(S, 0, `${c}1`, q[0], q[3]), newSeries(S, 0, `${c}2`, q[1], q[2]));
  });
  S.po = { seeds, round: 0, day: 0, series };
}
const betterRecord = (S, a, b) => { const r = regularRows(S, S.teamIds), ia = r.findIndex(x => x.id === a), ib = r.findIndex(x => x.id === b); return ia < ib ? a : b; };
const rankIn = (S, c, id) => regularRows(S, S.teamIds.filter(t => S.conf[t] === c)).findIndex(x => x.id === id);

function settlePlayoffs(S) {
  const po = S.po;
  for (;;) {
    const cur = po.series.filter(s => s.round === po.round);
    // registra vencedores
    cur.forEach(s => {
      s.wins = { [s.hi]: winsOf(s, s.hi), [s.lo]: winsOf(s, s.lo) };
      const need = S.config.playoffs.winsNeeded;
      if (s.winner == null && s.wins[s.hi] >= need) s.winner = s.hi;
      if (s.winner == null && s.wins[s.lo] >= need) s.winner = s.lo;
    });
    // gera o próximo jogo das séries abertas assim que o dia atual fecha
    const open = cur.filter(s => s.winner == null);
    if (open.length) {
      const dayDone = open.every(s => s.games[po.day] && s.games[po.day].res);
      if (!dayDone) return;
      po.day++;
      open.forEach(s => { if (s.games.length === po.day) addGame(S, s); });
      continue;
    }
    // rodada fechada
    if (po.round === 2) {
      const f = cur[0];
      S.champion = f.winner; S.runnerUp = f.winner === f.hi ? f.lo : f.hi;
      S.awards = computeAwards(S);
      return;
    }
    po.round++; po.day = 0;
    if (po.round === 1) {
      ['A', 'B'].forEach(c => {
        const a = po.series.find(s => s.id === `p0-${c}1`), b = po.series.find(s => s.id === `p0-${c}2`);
        const x = a.winner, y = b.winner, hi = rankIn(S, c, x) < rankIn(S, c, y) ? x : y;
        po.series.push(newSeries(S, 1, c, hi, hi === x ? y : x));
      });
    } else {
      const a = po.series.find(s => s.id === 'p1-A').winner, b = po.series.find(s => s.id === 'p1-B').winner;
      const hi = betterRecord(S, a, b);
      po.series.push(newSeries(S, 2, 'F', hi, hi === a ? b : a));
    }
  }
}

// ---- avanço do calendário ----
const cupPending = S => E.pending(S.cup);
function eventMatches(S, ev) {
  if (ev.type === 'liga') return S.rounds[ev.round];
  return cupPending(S);
}
function settle(S) {
  while (S.cursor < S.calendar.length) {
    const ev = S.calendar[S.cursor];
    if (!eventMatches(S, ev).every(m => m.res)) return;
    if (ev.type === 'copa') { E.step(S.cup); if (S.cup.champion != null) S.cupChampion = S.cup.champion; }
    S.cursor++;
    if (S.cursor === S.calendar.length) startPlayoffs(S);
  }
  if (S.po && S.champion == null) settlePlayoffs(S);
}
const isDone = S => S.champion != null;

// Jogos que aceitam resultado agora
function pending(S) {
  if (isDone(S)) return [];
  if (S.cursor < S.calendar.length) return eventMatches(S, S.calendar[S.cursor]);
  return S.po.series.filter(s => s.round === S.po.round && s.winner == null).map(s => s.games[S.po.day]).filter(Boolean);
}
function nextEvent(S) {
  if (isDone(S)) return null;
  if (S.cursor < S.calendar.length) {
    const ev = S.calendar[S.cursor];
    return ev.type === 'liga' ? { type: 'liga', label: `Liga — rodada ${ev.round + 1} de ${S.rounds.length}` } : { type: 'copa', label: `Copa — etapa ${ev.stage + 1} de ${CUP_STAGES}` };
  }
  return { type: 'playoffs', label: `Playoffs — ${ROUND_NAMES[S.po.round]}, jogo ${S.po.day + 1}` };
}

function step(S) {
  if (isDone(S)) throw httpError(409, 'Temporada já encerrada');
  pending(S).forEach(m => { if (!m.res) playGame(S, m); });
  settle(S);
}
function simulateAll(S) { while (!isDone(S)) step(S); }

function setResult(S, matchId, res) {
  const m = pending(S).find(x => x.id === matchId);
  if (!m) throw httpError(409, 'Jogo não pertence à etapa atual');
  if (m.res) throw httpError(409, 'Jogo já tem resultado');
  const int = v => Number.isInteger(v) && v >= 0 && v <= 300;
  if (!res || !int(res.ga) || !int(res.gb)) throw httpError(400, 'Placar inválido');
  if (res.ga === res.gb) throw httpError(400, 'Basquete não termina empatado');
  const ot = res.ot === undefined ? 0 : res.ot;
  if (!Number.isInteger(ot) || ot < 0 || ot > 20) throw httpError(400, 'Prorrogação inválida');
  m.res = { ga: res.ga, gb: res.gb, ot };
  // box do jogo assistido (se vier coerente com o placar); senão distribui a partir do placar
  m.box = G.checkBox(res.box, res.ga, res.gb) || G.boxFromScore(S.rosters[m.h], S.rosters[m.a], res.ga, res.gb);
  settle(S);
}

// ---- estatísticas individuais ----
const KEYS = ['pts', 'fg2m', 'fg2a', 'fg3m', 'fg3a', 'reb', 'ast', 'stl', 'blk', 'tov'];
function matchesOf(S, scope) {
  const liga = S.rounds.flat(), cup = [...S.cup.groups.flatMap(g => g.ms), ...S.cup.ko.flat()], po = S.po ? S.po.series.flatMap(x => x.games) : [];
  return scope === 'liga' ? liga : scope === 'playoffs' ? po : scope === 'copa' ? cup : [...liga, ...cup, ...po];
}
function playerStats(S, scope = 'liga') {
  const out = {};
  S.teamIds.forEach(t => S.rosters[t].players.forEach(p => { out[p.id] = { id: p.id, name: p.name, teamId: t, pos: p.pos, g: 0, ...Object.fromEntries(KEYS.map(k => [k, 0])) }; }));
  matchesOf(S, scope).forEach(m => {
    if (!m.res || !m.box) return;
    [['h', m.h], ['a', m.a]].forEach(([side, tid]) => m.box[side].forEach((l, i) => {
      const o = out[S.rosters[tid].players[i].id]; o.g++; KEYS.forEach(k => { o[k] += l[k]; });
    }));
  });
  return Object.values(out);
}
const avg = (o, k) => o.g ? o[k] / o.g : 0;
const r1 = v => Math.round(v * 10) / 10;
function teamRecords(S) {
  const rec = {}; S.teamIds.forEach(t => rec[t] = { v: 0, d: 0, pf: 0, pa: 0 });
  S.rounds.flat().forEach(m => { if (!m.res) return; const { ga, gb } = m.res; const h = rec[m.h], a = rec[m.a];
    h.pf += ga; h.pa += gb; a.pf += gb; a.pa += ga; if (ga > gb) { h.v++; a.d++; } else { a.v++; h.d++; } });
  return rec;
}
const top3 = (arr, f) => arr.map(x => ({ x, v: f(x) })).sort((a, b) => b.v - a.v).slice(0, 3);
// Calcula os 3 melhores candidatos de cada prêmio (só fase regular). O usuário escolhe o vencedor.
function computeAwards(S) {
  const ps = playerStats(S, 'liga').filter(p => p.g >= 10), rec = teamRecords(S);
  const nameOf = t => S.rosters[t].name, games = t => rec[t].v + rec[t].d;
  const line = p => ({ g: p.g, ppg: r1(avg(p, 'pts')), rpg: r1(avg(p, 'reb')), apg: r1(avg(p, 'ast')), spg: r1(avg(p, 'stl')), bpg: r1(avg(p, 'blk')), tpg: r1(avg(p, 'fg3m')) });
  const pc = (p, v) => ({ id: p.id, name: p.name, teamId: p.teamId, teamName: nameOf(p.teamId), score: r1(v), line: line(p) });
  const mvp = top3(ps, p => {
    const miss = (p.fg2a + p.fg3a) - (p.fg2m + p.fg3m);
    const perGame = avg(p, 'pts') + 1.2 * avg(p, 'reb') + 1.5 * avg(p, 'ast') + 2 * avg(p, 'stl') + 2 * avg(p, 'blk') - 1.5 * avg(p, 'tov') - .7 * miss / p.g;
    return perGame * (.6 + .8 * rec[p.teamId].v / games(p.teamId));
  }).map(({ x, v }) => pc(x, v));
  const league = Object.values(rec).reduce((a, r) => a + r.pa / (r.v + r.d), 0) / S.teamIds.length;
  const dpoy = top3(ps, p => (2.5 * avg(p, 'stl') + 2.5 * avg(p, 'blk') + .35 * avg(p, 'reb')) * Math.pow(league / (rec[p.teamId].pa / games(p.teamId)), 2)).map(({ x, v }) => pc(x, v));
  const scorer = top3(ps, p => p.pts + avg(p, 'pts') / 1000).map(({ x }) => pc(x, x.pts));
  const ovr = t => S.rosters[t].players.reduce((a, p) => a + p.ovr, 0) / 5, mean = S.teamIds.reduce((a, t) => a + ovr(t), 0) / S.teamIds.length;
  const coach = top3(S.teamIds, t => rec[t].v - (S.rounds.length / 2 + (ovr(t) - mean) * .035 * S.rounds.length) + (t === S.champion ? 2 : 0))
    .map(({ x, v }) => ({ id: x, name: S.rosters[x].coach, teamId: x, teamName: nameOf(x), score: r1(v), line: { wins: rec[x].v, losses: rec[x].d, expectedWins: r1(S.rounds.length / 2 + (ovr(x) - mean) * .035 * S.rounds.length) } }));
  const mk = c => ({ candidates: c, winner: null });
  return { mvp: mk(mvp), dpoy: mk(dpoy), coach: mk(coach), scorer: mk(scorer) };
}
const AWARD_KINDS = ['mvp', 'dpoy', 'coach', 'scorer'];
function pickAward(S, kind, id) {
  if (!S.awards) throw httpError(409, 'Os prêmios só abrem quando a temporada termina');
  if (!AWARD_KINDS.includes(kind)) throw httpError(400, 'Prêmio inválido');
  const a = S.awards[kind];
  if (!a.candidates.some(c => c.id === id)) throw httpError(400, 'Vencedor deve ser um dos 3 candidatos');
  a.winner = id;
  S.awardsDone = AWARD_KINDS.every(k => S.awards[k].winner != null);
}
// Guarda a temporada no histórico da liga (campeão, vice, prêmios e linha de cada jogador). Só em memória.
function archive(league, S) {
  if (!S.awardsDone || S.archived) return false;
  const pick = k => { const a = S.awards[k], c = a.candidates.find(x => x.id === a.winner); return c ? { id: c.id, name: c.name, teamId: c.teamId } : null; };
  const team = id => league.teams.find(t => t.id === id);
  league.history.push({
    year: S.year, seasonId: S.id,
    champion: { id: S.champion, name: team(S.champion).name }, runnerUp: { id: S.runnerUp, name: team(S.runnerUp).name },
    cupChampion: S.cupChampion == null ? null : { id: S.cupChampion, name: team(S.cupChampion).name },
    awards: Object.fromEntries(AWARD_KINDS.map(k => [k, pick(k)])),
  });
  const all = playerStats(S, 'all'), reg = playerStats(S, 'liga');
  league.teams.forEach(t => t.players.forEach(p => {
    const a = all.find(x => x.id === p.id), r = reg.find(x => x.id === p.id);
    if (!a) return;
    p.history = p.history || [];
    p.history.push({ year: S.year, teamId: t.id, age: p.age, ovr: p.ovr, regular: { g: r.g, ...Object.fromEntries(KEYS.map(k => [k, r[k]])) }, total: { g: a.g, ...Object.fromEntries(KEYS.map(k => [k, a[k]])) } });
  }));
  S.archived = true;
  return true;
}

// Todos os jogos já criados (para conferência e testes)
function allMatches(S) {
  return [...S.rounds.flat(), ...S.cup.groups.flatMap(g => g.ms), ...S.cup.ko.flat(), ...(S.po ? S.po.series.flatMap(s => s.games) : [])];
}

module.exports = { playerStats, computeAwards, pickAward, archive, AWARD_KINDS, newSeason, step, simulateAll, setResult, pending, nextEvent, standings, isDone, allMatches, buildCalendar, CUP_STAGES };
