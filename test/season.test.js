const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../league');
const S = require('../season');
const E = require('../engine');

const mk = seed => {
  const lg = L.newLeague({ seed });
  const conf = {}; lg.teams.forEach(t => conf[t.id] = t.conference);
  return S.newSeason({ year: lg.year, teamIds: lg.teams.map(t => t.id), confOf: conf, config: lg.config, id: 's' + seed, rosters: L.rostersOf(lg) });
};

test('calendário: 62 rodadas, 7 etapas da Copa intercaladas e Copa termina antes da fase regular', () => {
  const s = mk(1);
  const cal = s.calendar;
  assert.equal(cal.filter(e => e.type === 'liga').length, 62);
  assert.equal(cal.filter(e => e.type === 'copa').length, 7);
  const lastCup = cal.map((e, i) => e.type === 'copa' ? i : -1).filter(i => i >= 0).pop();
  const lastLiga = cal.map((e, i) => e.type === 'liga' ? i : -1).filter(i => i >= 0).pop();
  assert.ok(lastCup < lastLiga, 'Copa acaba antes da última rodada');
  // intercalado: nenhum bloco de mais de 8 rodadas seguidas sem Copa antes dela acabar
  assert.ok(cal.slice(0, lastCup).every((e, i, a) => !(e.type === 'liga' && i >= 9 && a.slice(i - 9, i + 1).every(x => x.type === 'liga'))));
});

test('fase regular: cada time joga 62, 31 adversários ida e volta, 16 jogos por rodada', () => {
  const s = mk(2);
  assert.equal(s.rounds.length, 62);
  s.rounds.forEach(r => { assert.equal(r.length, 16); assert.equal(new Set(r.flatMap(m => [m.h, m.a])).size, 32); });
  const cnt = {};
  s.rounds.flat().forEach(m => { const k = m.h + '>' + m.a; cnt[k] = (cnt[k] || 0) + 1; });
  assert.equal(Object.keys(cnt).length, 32 * 31);
  Object.values(cnt).forEach(v => assert.equal(v, 1));
});

test('temporada completa: playoffs com 8 times, melhor de 5 e mando correto (200 temporadas)', () => {
  for (let n = 1; n <= 200; n++) {
    const s = mk(n);
    S.simulateAll(s);
    assert.ok(S.isDone(s) && s.champion != null && s.runnerUp != null && s.cupChampion != null);
    assert.notEqual(s.champion, s.runnerUp);
    const ms = S.allMatches(s), seen = new Set();
    ms.forEach(m => { assert.ok(!seen.has(m.id), 'id duplicado ' + m.id); seen.add(m.id); assert.ok(m.res, 'sem resultado ' + m.id); assert.notEqual(m.res.ga, m.res.gb); });
    // playoffs
    const po = s.po;
    assert.equal(po.seeds.A.length, 4); assert.equal(po.seeds.B.length, 4);
    assert.equal(po.series.length, 7);
    const q = new Set([...po.seeds.A, ...po.seeds.B]); assert.equal(q.size, 8);
    po.series.forEach(se => {
      assert.ok(se.games.length >= 3 && se.games.length <= 5);
      const w = E.winner, hiW = se.games.filter(g => w(g) === se.hi).length, loW = se.games.filter(g => w(g) === se.lo).length;
      assert.equal(Math.max(hiW, loW), 3); assert.ok(Math.min(hiW, loW) <= 2);
      assert.equal(se.winner, hiW === 3 ? se.hi : se.lo);
      se.games.forEach((g, i) => { assert.equal(g.h, [true, false, true, false, true][i] ? se.hi : se.lo); });
    });
    // 1v4 e 2v3 dentro da conferência, vencedores seguem
    ['A', 'B'].forEach(c => {
      const a = po.series.find(x => x.id === `p0-${c}1`), b = po.series.find(x => x.id === `p0-${c}2`);
      assert.deepEqual([a.hi, a.lo], [po.seeds[c][0], po.seeds[c][3]]);
      assert.deepEqual([b.hi, b.lo], [po.seeds[c][1], po.seeds[c][2]]);
      const cf = po.series.find(x => x.id === `p1-${c}`);
      assert.deepEqual([cf.hi, cf.lo].sort(), [a.winner, b.winner].sort());
    });
    const f = po.series.find(x => x.id === 'p2-F');
    assert.equal(s.champion, f.winner);
    assert.notEqual(s.conf[f.hi], s.conf[f.lo]);
  }
});

test('cup: no máximo 7 jogos por campeão e termina antes da rodada final da Liga', () => {
  const s = mk(9); S.simulateAll(s);
  const c = s.cupChampion;
  const games = [...s.cup.groups.flatMap(g => g.ms), ...s.cup.ko.flat()].filter(m => m.h === c || m.a === c);
  assert.equal(games.length, 7);
});

test('jogo assistido: salva placar, valida, não pula etapa e fecha a etapa sozinho', () => {
  const s = mk(4);
  const p = S.pending(s);
  assert.equal(p.length, 16);
  assert.throws(() => S.setResult(s, p[0].id, { ga: 70, gb: 70 }), e => e.status === 400);
  assert.throws(() => S.setResult(s, s.rounds[5][0].id, { ga: 80, gb: 70 }), e => e.status === 409);
  S.setResult(s, p[0].id, { ga: 91, gb: 88, ot: 1 });
  assert.deepEqual(p[0].res, { ga: 91, gb: 88, ot: 1 });
  assert.throws(() => S.setResult(s, p[0].id, { ga: 80, gb: 70 }), e => e.status === 409);
  assert.equal(s.cursor, 0);
  p.slice(1).forEach(m => S.setResult(s, m.id, { ga: 80, gb: 70 }));
  assert.equal(s.cursor, 1, 'etapa fechou sozinha ao receber todos os resultados');
  assert.equal(S.nextEvent(s).type, 'liga');
});

test('step passo a passo atravessa liga, copa e playoffs até o fim', () => {
  const s = mk(11); let n = 0, kinds = new Set();
  while (!S.isDone(s)) { kinds.add(S.nextEvent(s).type); S.step(s); n++; assert.ok(n < 500); }
  assert.deepEqual([...kinds].sort(), ['copa', 'liga', 'playoffs']);
  assert.equal(S.nextEvent(s), null);
  assert.throws(() => S.step(s), e => e.status === 409);
});

test('classificação por conferência tem 16 times cada', () => {
  const s = mk(6); S.step(s);
  const st = S.standings(s);
  assert.equal(st.length, 2); st.forEach(c => assert.equal(c.rows.length, 16));
});

test('estatísticas individuais fecham com os placares; prêmios têm 3 candidatos e o usuário escolhe', () => {
  const s = mk(21); S.simulateAll(s);
  const pts = S.playerStats(s, 'liga').reduce((a, p) => a + p.pts, 0);
  assert.equal(pts, s.rounds.flat().reduce((a, m) => a + m.res.ga + m.res.gb, 0));
  const all = S.playerStats(s, 'all').reduce((a, p) => a + p.pts, 0);
  assert.equal(all, S.allMatches(s).reduce((a, m) => a + m.res.ga + m.res.gb, 0));
  S.allMatches(s).forEach(m => assert.ok(m.box, 'todo jogo tem box'));
  assert.deepEqual(Object.keys(s.awards).sort(), ['coach', 'dpoy', 'mvp', 'scorer']);
  Object.values(s.awards).forEach(a => { assert.equal(a.candidates.length, 3); assert.equal(a.winner, null); });
  const top = S.playerStats(s, 'liga').sort((a, b) => b.pts - a.pts)[0];
  assert.equal(s.awards.scorer.candidates[0].id, top.id, 'cestinha = mais pontos totais');
  assert.throws(() => S.pickAward(s, 'mvp', -5), e => e.status === 400);
  assert.throws(() => S.pickAward(s, 'xyz', 1), e => e.status === 400);
  const lg = L.newLeague({ seed: 21 });
  assert.equal(S.archive(lg, s), false, 'só arquiva com todos os prêmios escolhidos');
  S.AWARD_KINDS.forEach(k => S.pickAward(s, k, s.awards[k].candidates[1].id));
  assert.ok(s.awardsDone);
  assert.equal(S.archive(lg, s), true);
  assert.equal(S.archive(lg, s), false, 'não arquiva duas vezes');
  assert.equal(lg.history.length, 1);
  assert.equal(lg.history[0].champion.id, s.champion);
  assert.equal(lg.history[0].awards.mvp.id, s.awards.mvp.candidates[1].id);
  assert.ok(lg.teams.every(t => t.players.every(p => p.history.length === 1 && p.history[0].year === 2000)));
});

test('prêmios só abrem com a temporada encerrada', () => {
  const s = mk(22);
  assert.throws(() => S.pickAward(s, 'mvp', 1), e => e.status === 409);
});

test('jogo assistido sem box vira estatística coerente com o placar', () => {
  const s = mk(23);
  const p = S.pending(s);
  p.forEach(m => S.setResult(s, m.id, { ga: 61, gb: 57 }));
  const t = S.playerStats(s, 'liga').reduce((a, x) => a + x.pts, 0);
  assert.equal(t, 16 * (61 + 57));
});
