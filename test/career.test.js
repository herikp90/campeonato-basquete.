const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../league');
const S = require('../season');
const C = require('../career');
const M = require('../market');

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const mkPlayer = (ovr, age = 16) => { const traits = {}; L.TRAITS.forEach(k => { traits[k] = ovr; }); return { age, ovr, traits }; };

test('evolução: todos têm a mesma chance, sem vantagem pelo overall inicial', () => {
  const d = ovr => mean(Array.from({ length: 20000 }, () => { const p = mkPlayer(ovr); C.evolvePlayer(p); return p.ovr - ovr; }));
  const low = d(70), high = d(82);
  assert.ok(Math.abs(low - high) < .15, `ganho médio com 70 (${low.toFixed(2)}) e com 82 (${high.toFixed(2)}) deveria ser igual`);
  assert.ok(low > 1.2 && low < 2.8, 'jovem de 16 anos sobe em média ~2');
});

test('envelhecimento: jovens sobem, veteranos caem; overall = média das características; limites 40-99', () => {
  const d = age => mean(Array.from({ length: 8000 }, () => { const p = mkPlayer(80, age); C.evolvePlayer(p); return p.ovr - 80; }));
  assert.ok(d(17) > 0.8); assert.ok(d(26) > -.4 && d(26) < .4); assert.ok(d(35) < -.8); assert.ok(d(37) < d(33));
  for (let i = 0; i < 3000; i++) {
    const p = mkPlayer(97, 16 + (i % 22)); p.traits.t3 = 41; C.evolvePlayer(p);
    L.TRAITS.forEach(k => assert.ok(p.traits[k] >= 40 && p.traits[k] <= 99));
    assert.equal(p.ovr, L.overallOf(p.traits));
  }
});

function playSeason(lg, seed) {
  const conf = {}; lg.teams.forEach(t => { conf[t.id] = t.conference; });
  const s = S.newSeason({ year: lg.year, teamIds: lg.teams.map(t => t.id), confOf: conf, config: lg.config, id: 'y' + lg.year + '-' + seed, rosters: L.rostersOf(lg) });
  S.simulateAll(s);
  S.AWARD_KINDS.forEach(k => S.pickAward(s, k, s.awards[k].candidates[0].id));
  assert.ok(S.archive(lg, s));
  return s;
}
function fixConflicts(lg) {
  C.numberConflicts(lg).forEach(c => {
    const team = lg.teams.find(t => t.id === c.teamId);
    const movable = c.players.map(x => team.players.find(p => p.id === x.id)).filter(p => p.name !== 'Herik').slice(0, c.players.length - 1);
    movable.forEach(p => { const free = [...Array(100).keys()].find(n => !team.players.some(q => q.num === n)); L.setJerseyNumber(lg, p.id, free); });
  });
  assert.deepEqual(C.numberConflicts(lg), []);
}

test('ciclo completo 2000-2022: idades, evolução, mercado, histórico e aposentadoria em 2022', () => {
  const lg = L.newLeague({ seed: 77 });
  const players = () => lg.teams.flatMap(t => t.players);
  const ids = new Set(players().map(p => p.id));
  for (let year = 2000; year <= 2022; year++) {
    assert.equal(lg.year, year);
    players().forEach(p => { assert.equal(p.age, 16 + (year - 2000)); assert.ok(p.active); });
    playSeason(lg, 1);
    // mercado
    const mk = M.generateMarket(lg, { intensity: year % 3 === 0 ? 1 : .4 });
    const pairs = new Set();
    mk.proposals.forEach(pr => {
      const key = [pr.a.teamId, pr.b.teamId].sort().join('-');
      assert.ok(!pairs.has(key), 'um par de times negocia só uma vez por janela'); pairs.add(key);
      assert.equal(pr.status, 'pendente');
    });
    mk.proposals.forEach((pr, i) => { i % 2 === 0 ? M.approve(lg, pr.id) : M.reject(lg, pr.id); });
    M.closeMarket(lg);
    // elencos seguem válidos: 5 por time, uma de cada posição, sem jogador repetido
    lg.teams.forEach(t => { assert.equal(t.players.length, 5); assert.deepEqual(t.players.map(p => p.pos).sort(), [1, 2, 3, 4, 5]); t.players.forEach(p => assert.equal(p.teamId, t.id)); });
    assert.equal(new Set(players().map(p => p.id)).size, 160);
    fixConflicts(lg);
    const out = C.advanceYear(lg);
    if (year < 2022) { assert.equal(out.cycleEnded, false); assert.equal(out.retired.length, 0); assert.equal(lg.year, year + 1); }
    else { assert.equal(out.cycleEnded, true); assert.equal(out.retired.length, 160); assert.equal(lg.year, 2022); }
  }
  assert.equal(lg.history.length, 23);
  assert.deepEqual(lg.history.map(h => h.year), Array.from({ length: 23 }, (_, i) => 2000 + i));
  players().forEach(p => { assert.equal(p.active, false); assert.equal(p.retiredYear, 2022); assert.equal(p.age, 38); assert.equal(p.history.length, 23); assert.equal(p.history[0].age, 16); assert.equal(p.history[22].age, 38); });
  assert.equal(lg.retired.length, 160);
  assert.deepEqual(new Set(players().map(p => p.id)), ids, 'ninguém some nem aparece do nada');
  assert.ok(lg.trades.length > 50);
  lg.trades.forEach(t => { assert.equal(t.moves.length, 2); });
});

test('mercado: 1 por 1, mesma posição, cada jogador com um time diferente na reformulação total', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const lg = L.newLeague({ seed }); playSeason(lg, 1);
    const before = Object.fromEntries(lg.teams.flatMap(t => t.players.map(p => [p.id, t.id])));
    const mk = M.generateMarket(lg, { intensity: 1 });
    assert.ok(mk.proposals.length >= 20, 'reformulação ampla');
    const seenPlayers = new Set(), pairs = new Set();
    mk.proposals.forEach(pr => {
      const pA = lg.teams.flatMap(t => t.players).find(p => p.id === pr.a.playerId), pB = lg.teams.flatMap(t => t.players).find(p => p.id === pr.b.playerId);
      assert.equal(pA.pos, pB.pos); assert.notEqual(pr.a.teamId, pr.b.teamId);
      assert.ok(!seenPlayers.has(pA.id) && !seenPlayers.has(pB.id)); seenPlayers.add(pA.id); seenPlayers.add(pB.id);
      const k = [pr.a.teamId, pr.b.teamId].sort().join('-'); assert.ok(!pairs.has(k)); pairs.add(k);
      assert.ok(Math.abs(pA.ovr - pB.ovr) <= 8);
    });
    mk.proposals.forEach(pr => M.approve(lg, pr.id));
    // cada time recebeu 1 jogador por proposta aprovada, de um adversário diferente em cada uma
    lg.teams.forEach(t => {
      const partners = mk.proposals.filter(p => p.a.teamId === t.id || p.b.teamId === t.id).map(p => p.a.teamId === t.id ? p.b.teamId : p.a.teamId);
      assert.equal(new Set(partners).size, partners.length);
    });
    lg.trades.forEach(tr => assert.notEqual(before[tr.moves[0].playerId], tr.moves[0].to));
  }
});

test('mercado: regras de uso e conflitos de camisa', () => {
  const lg = L.newLeague({ seed: 3 });
  assert.throws(() => M.generateMarket(lg, { intensity: 1 }) && M.generateMarket(lg, {}), e => e.status === 409, 'só uma janela por ano');
  const lg2 = L.newLeague({ seed: 4 }), mk = M.generateMarket(lg2, { intensity: 1 }), id = mk.proposals[0].id;
  M.approve(lg2, id);
  assert.throws(() => M.approve(lg2, id), e => e.status === 409);
  assert.throws(() => M.reject(lg2, id), e => e.status === 409);
  assert.throws(() => M.approve(lg2, 'nao-existe'), e => e.status === 404);
  M.closeMarket(lg2);
  assert.ok(mk.proposals.every(p => p.status !== 'pendente'), 'fechar recusa o que sobrou');
  assert.throws(() => M.reject(lg2, mk.proposals[1].id), e => e.status === 409);
  // conflito forçado
  const lg3 = L.newLeague({ seed: 5 }), [a, b] = [lg3.teams[0].players[0], lg3.teams[1].players.find(p => p.pos === lg3.teams[0].players[0].pos)];
  a.num = 7; b.num = 7; lg3.teams[0].players[1].num = 7;   // vai dar 2 camisas 7 no time 0 após a troca
  lg3.market = { year: lg3.year, closed: false, proposals: [{ id: 'x', pos: a.pos, status: 'pendente', a: { playerId: a.id, teamId: lg3.teams[0].id }, b: { playerId: b.id, teamId: lg3.teams[1].id } }] };
  M.approve(lg3, 'x');
  assert.equal(C.numberConflicts(lg3).filter(c => c.teamId === lg3.teams[1].id).length, 0);
});

test('aposentadoria no meio do ciclo repõe a vaga com novato de 16 anos na mesma posição', () => {
  const lg = L.newLeague({ seed: 8 }); lg.year = 2010;
  const old = lg.teams[0].players[2]; old.age = 38;
  const out = C.advanceYear(lg);
  assert.equal(out.retired.length, 1); assert.equal(out.rookies.length, 1);
  const rook = lg.teams[0].players[2];
  assert.equal(rook.age, 17 - 1 + 1 - 0, 'novato nasce com 16 e já envelhece 1 na virada: 17');
  assert.equal(rook.pos, old.pos); assert.notEqual(rook.id, old.id);
  assert.equal(lg.teams[0].players.length, 5);
  assert.equal(lg.year, 2011);
});
