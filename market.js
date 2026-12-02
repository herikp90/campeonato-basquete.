// Mercado de transferências (fim de cada temporada): trocas 1 por 1, mesma posição.
// Cada par de times negocia no máximo uma vez por janela; o usuário aprova ou recusa cada proposta.

const httpError = (status, message) => Object.assign(new Error(message), { status });
const shuffle = (a, rng) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rng() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// intensity: chance de cada jogador entrar numa proposta (1 = reformulação total, cada jogador com um time diferente).
function generateMarket(league, { intensity = .35, maxOvrGap = 8, rng = Math.random } = {}) {
  if (league.market && league.market.year === league.year) throw httpError(409, 'O mercado deste ano já foi aberto');
  const pairUsed = new Set(), playerUsed = new Set(), proposals = [];
  const key = (a, b) => a < b ? a + '-' + b : b + '-' + a;
  for (const A of shuffle(league.teams, rng)) {
    for (const pA of shuffle(A.players.filter(p => p.active), rng)) {
      if (playerUsed.has(pA.id) || rng() > intensity) continue;
      const options = [];
      for (const B of league.teams) {
        if (B === A || pairUsed.has(key(A.id, B.id))) continue;
        const pB = B.players.find(p => p.active && p.pos === pA.pos && !playerUsed.has(p.id) && Math.abs(p.ovr - pA.ovr) <= maxOvrGap);
        if (pB) options.push({ B, pB });
      }
      if (!options.length) continue;
      const { B, pB } = options[rng() * options.length | 0];
      pairUsed.add(key(A.id, B.id)); playerUsed.add(pA.id); playerUsed.add(pB.id);
      proposals.push({ id: `m${league.year}-${proposals.length}`, pos: pA.pos, status: 'pendente',
        a: { playerId: pA.id, name: pA.name, ovr: pA.ovr, num: pA.num, teamId: A.id, teamName: A.name },
        b: { playerId: pB.id, name: pB.name, ovr: pB.ovr, num: pB.num, teamId: B.id, teamName: B.name } });
    }
  }
  league.market = { year: league.year, closed: false, proposals };
  return league.market;
}

function openMarket(league) {
  const m = league.market;
  if (!m || m.year !== league.year) throw httpError(404, 'Mercado não aberto neste ano');
  return m;
}

function decide(league, id, approve) {
  const m = openMarket(league);
  if (m.closed) throw httpError(409, 'Mercado já fechado');
  const pr = m.proposals.find(x => x.id === id);
  if (!pr) throw httpError(404, 'Proposta não encontrada');
  if (pr.status !== 'pendente') throw httpError(409, 'Proposta já decidida');
  if (!approve) { pr.status = 'recusada'; return pr; }
  const tA = league.teams.find(t => t.id === pr.a.teamId), tB = league.teams.find(t => t.id === pr.b.teamId);
  const iA = tA.players.findIndex(p => p.id === pr.a.playerId), iB = tB.players.findIndex(p => p.id === pr.b.playerId);
  if (iA < 0 || iB < 0) throw httpError(409, 'Jogador não está mais no time da proposta');
  const pA = tA.players[iA], pB = tB.players[iB];
  if (pA.pos !== pB.pos) throw httpError(409, 'Troca só entre jogadores da mesma posição');
  // o novo jogador assume a mesma vaga (posição) no elenco
  tA.players[iA] = pB; tB.players[iB] = pA; pA.teamId = tB.id; pB.teamId = tA.id;
  pr.status = 'aprovada';
  league.trades.push({ year: league.year, proposalId: pr.id, pos: pr.pos,
    moves: [{ playerId: pA.id, name: pA.name, from: tA.id, to: tB.id }, { playerId: pB.id, name: pB.name, from: tB.id, to: tA.id }] });
  return pr;
}

function closeMarket(league) {
  const m = openMarket(league);
  m.proposals.forEach(p => { if (p.status === 'pendente') p.status = 'recusada'; });
  m.closed = true;
  return m;
}

module.exports = { generateMarket, approve: (l, id) => decide(l, id, true), reject: (l, id) => decide(l, id, false), closeMarket };
