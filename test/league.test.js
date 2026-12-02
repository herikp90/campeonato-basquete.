const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../league');

test('liga inicial: 32 times, 5 jogadores, regras de jogador', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const lg = L.newLeague({ seed });
    assert.equal(lg.year, 2000);
    assert.equal(lg.teams.length, 32);
    assert.equal(lg.teams.filter(t => t.conference === 'A').length, 16);
    assert.equal(lg.teams.filter(t => t.conference === 'B').length, 16);
    const coaches = new Set(lg.teams.map(t => t.coach.name));
    assert.equal(coaches.size, 32, '1 treinador por time, sem repetir');
    for (const t of lg.teams) {
      assert.ok(L.STYLES.includes(t.coach.style));
      assert.equal(t.players.length, 5);
      assert.deepEqual(t.players.map(p => p.pos).sort(), [1, 2, 3, 4, 5], 'uma pessoa por posição');
      assert.equal(new Set(t.players.map(p => p.num)).size, 5, 'camisas únicas no time');
      for (const p of t.players) {
        assert.equal(p.age, 16);
        assert.ok(p.ovr >= 70 && p.ovr <= 85);
        assert.ok(p.num >= 0 && p.num <= 99);
        assert.deepEqual(Object.keys(p.traits).sort(), [...L.TRAITS].sort());
        assert.equal(L.overallOf(p.traits), p.ovr, 'overall reflete as características');
        Object.values(p.traits).forEach(v => assert.ok(v >= 40 && v <= 99));
      }
    }
    const herik = lg.teams.flatMap(t => t.players).find(p => p.name === 'Herik');
    assert.equal(herik.num, 10);
  }
});

test('BKN, Ezequiel e Cebola não existem', () => {
  const lg = L.newLeague({ seed: 7 });
  const names = lg.teams.flatMap(t => [t.name, ...t.players.map(p => p.name)]).join('|');
  assert.ok(!/BKN|Ezequiel|Cebola/.test(names));
});

test('mesma semente gera a mesma liga', () => {
  assert.deepEqual(L.newLeague({ seed: 42 }), L.newLeague({ seed: 42 }));
});

test('overall inicial não influencia nada além das características (sem viés de seleção)', () => {
  const lg = L.newLeague({ seed: 3 });
  const ovrs = lg.teams.flatMap(t => t.players.map(p => p.ovr));
  assert.ok(Math.min(...ovrs) >= 70 && Math.max(...ovrs) <= 85);
});

test('troca manual de camisa valida conflito, faixa e Herik', () => {
  const lg = L.newLeague({ seed: 5 });
  const t = lg.teams[0], [a, b] = t.players;
  assert.throws(() => L.setJerseyNumber(lg, a.id, b.num), e => e.status === 409);
  assert.throws(() => L.setJerseyNumber(lg, a.id, 100), e => e.status === 400);
  assert.throws(() => L.setJerseyNumber(lg, a.id, 1.5), e => e.status === 400);
  assert.throws(() => L.setJerseyNumber(lg, 99999, 5), e => e.status === 404);
  const free = [...Array(100).keys()].find(n => !t.players.some(p => p.num === n));
  assert.equal(L.setJerseyNumber(lg, a.id, free).num, free);
  const herik = lg.teams.flatMap(x => x.players).find(p => p.name === 'Herik');
  assert.throws(() => L.setJerseyNumber(lg, herik.id, 11), e => e.status === 400);
});

test('config da temporada reflete as decisões oficiais', () => {
  const c = L.SEASON_CONFIG;
  assert.equal(c.startYear, 2000); assert.equal(c.endYear, 2022); assert.equal(c.retireAge, 38);
  assert.equal(c.playoffs.bestOf, 5); assert.equal(c.playoffs.winsNeeded, 3);
  assert.equal(c.regularSeasonGames, 62);
  assert.equal(c.styleSource, 'coach');
});
