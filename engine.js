// Motor do campeonato (sorteio, simulação, tabelas e avanço de fases).
// Todo o estado é JSON puro; times são referenciados por id.

const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const nrm = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());

// Mesma lógica do front: placar ~ N(65, 18), prorrogação até desempatar
function sim() {
  // ritmo do jogo vale para os dois times (jogo lento/rápido) + variação própria de cada um
  const pace = 65 + 8 * nrm();
  let x = Math.max(30, Math.round(pace + 8 * nrm())), y = Math.max(30, Math.round(pace + 8 * nrm())), ot = 0;
  while (x === y) {
    ot++;
    x += Math.max(0, Math.round(11 + 4 * nrm()));
    y += Math.max(0, Math.round(11 + 4 * nrm()));
  }
  return { ga: x, gb: y, ot };
}

const winner = m => m.res.ga > m.res.gb ? m.h : m.a;

// Classificação. O desempate final usa um número sorteado uma vez por torneio (tb),
// assim a tabela não muda de ordem a cada consulta.
function standings(teams, ms, tb) {
  const o = {};
  teams.forEach(id => o[id] = { id, p: 0, j: 0, v: 0, e: 0, d: 0, gp: 0, gc: 0, r: tb[id] ?? 0 });
  ms.forEach(m => {
    if (!m.res) return;
    const h = o[m.h], a = o[m.a], { ga, gb } = m.res;
    h.j++; a.j++; h.gp += ga; h.gc += gb; a.gp += gb; a.gc += ga;
    if (ga > gb) { h.v++; h.p += 2; a.d++; a.p++; } else { a.v++; a.p += 2; h.d++; h.p++; }
  });
  return Object.values(o).sort((x, y) => y.p - x.p || (y.gp - y.gc) - (x.gp - x.gc) || y.gp - x.gp || x.r - y.r);
}

function fixtures4(t, tag) {
  return [[0, 1, 0], [2, 3, 0], [0, 2, 1], [1, 3, 1], [0, 3, 2], [1, 2, 2]]
    .map(([x, y, r], i) => ({ id: `${tag}-${i}`, h: t[x], a: t[y], r, res: null }));
}

// Todos contra todos em turno e returno (método do círculo)
function circle(ids, tag) {
  const arr = [...ids], n = arr.length, rs = [];
  for (let r = 0; r < n - 1; r++) {
    const ms = [];
    for (let i = 0; i < n / 2; i++) {
      let h = arr[i], a = arr[n - 1 - i];
      if ((r + i) % 2) [h, a] = [a, h];
      ms.push({ h, a, res: null });
    }
    rs.push(ms);
    arr.splice(1, 0, arr.pop());
  }
  const all = rs.concat(rs.map(ms => ms.map(m => ({ h: m.a, a: m.h, res: null }))));
  all.forEach((ms, r) => ms.forEach((m, i) => { m.id = `${tag}-${r}-${i}`; }));
  return all;
}

function newTournament(mode, teamIds, id) {
  const base = { id, mode, createdAt: new Date().toISOString(), order: shuffle(teamIds), tb: {}, champion: null };
  teamIds.forEach(t => base.tb[t] = Math.random());
  if (mode === 'copa') {
    base.groups = [...Array(8)].map((_, g) => {
      const teams = base.order.filter((_, k) => k % 8 === g);
      return { teams, ms: fixtures4(teams, `g${g}`) };
    });
    base.stage = 0; base.ko = [];
  } else {
    base.L = [0, 1].map(l => {
      const teams = base.order.filter((_, k) => k % 2 === l);
      return { name: l ? 'Torneio B' : 'Torneio A', teams, rounds: circle(teams, `l${l}`) };
    });
    base.played = 0; base.final = null;
  }
  return base;
}

const copaDone = S => S.stage >= 7;
const brDone = S => !!(S.final && S.final.res);
const isDone = S => S.mode === 'copa' ? copaDone(S) : brDone(S);

function nextKO(S) {
  const p = S.ko[S.ko.length - 1], n = [], r = S.ko.length;
  for (let i = 0; i < p.length; i += 2) n.push({ id: `k${r}-${i / 2}`, h: winner(p[i]), a: winner(p[i + 1]), res: null });
  S.ko.push(n);
}

function stepCopa(S) {
  const s = S.stage;
  if (s < 3) {
    S.groups.forEach(g => g.ms.forEach(m => { if (m.r === s && !m.res) m.res = sim(); }));
    S.stage++;
    if (S.stage === 3) {
      const q = S.groups.map(g => standings(g.teams, g.ms, S.tb).slice(0, 2).map(r => r.id));
      const P = [[0, 1], [2, 3], [4, 5], [6, 7], [1, 0], [3, 2], [5, 4], [7, 6]];
      S.ko = [P.map(([x, y], i) => ({ id: `k0-${i}`, h: q[x][0], a: q[y][1], res: null }))];
    }
  } else {
    S.ko[s - 3].forEach(m => { if (!m.res) m.res = sim(); });
    S.stage++;
    if (s < 6) nextKO(S);
  }
  if (copaDone(S)) S.champion = winner(S.ko[3][0]);
}

function stepBr(S) {
  if (S.played < 30) {
    S.L.forEach(l => l.rounds[S.played].forEach(m => { if (!m.res) m.res = sim(); }));
    S.played++;
    if (S.played === 30) {
      const top = l => standings(l.teams, l.rounds.flat(), S.tb)[0].id;
      S.final = { id: 'final', h: top(S.L[0]), a: top(S.L[1]), res: null };
    }
  } else if (S.final && !S.final.res) {
    S.final.res = sim();
  }
  if (brDone(S)) S.champion = winner(S.final);
}

function step(S) {
  if (isDone(S)) throw Object.assign(new Error('Torneio já encerrado'), { status: 409 });
  S.mode === 'copa' ? stepCopa(S) : stepBr(S);
}

function simulateAll(S) { while (!isDone(S)) step(S); }

// Jogos que podem receber resultado agora (etapa atual)
function pending(S) {
  if (isDone(S)) return [];
  if (S.mode === 'copa') {
    const s = S.stage;
    return s < 3 ? S.groups.flatMap(g => g.ms.filter(m => m.r === s)) : (S.ko[s - 3] || []);
  }
  return S.played < 30 ? S.L.flatMap(l => l.rounds[S.played]) : (S.final ? [S.final] : []);
}

// Registra um resultado vindo de um jogo assistido no front
function setResult(S, matchId, res) {
  const m = pending(S).find(x => x.id === matchId);
  if (!m) throw Object.assign(new Error('Jogo não pertence à etapa atual'), { status: 409 });
  if (m.res) throw Object.assign(new Error('Jogo já tem resultado'), { status: 409 });
  const int = v => Number.isInteger(v) && v >= 0 && v <= 300;
  if (!res || !int(res.ga) || !int(res.gb)) throw Object.assign(new Error('Placar inválido'), { status: 400 });
  if (res.ga === res.gb) throw Object.assign(new Error('Basquete não termina empatado'), { status: 400 });
  const ot = res.ot === undefined ? 0 : res.ot;
  if (!Number.isInteger(ot) || ot < 0 || ot > 20) throw Object.assign(new Error('Prorrogação inválida'), { status: 400 });
  m.res = { ga: res.ga, gb: res.gb, ot };
}

module.exports = { newTournament, step, simulateAll, setResult, pending, isDone, standings, sim, circle, winner };
