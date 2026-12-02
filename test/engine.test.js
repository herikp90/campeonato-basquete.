const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine');
const TEAMS = require('../teams.json');
const ids = TEAMS.map(t => t.id);

const allMatches = t => t.mode === 'copa'
  ? [...t.groups.flatMap(g => g.ms), ...t.ko.flat()]
  : [...t.L.flatMap(l => l.rounds.flat()), ...(t.final ? [t.final] : [])];

test('torneios completos são consistentes (copa e br)', () => {
  for (const mode of ['copa', 'br']) {
    for (let n = 0; n < 300; n++) {
      const t = E.newTournament(mode, ids, 't' + n);
      E.simulateAll(t);
      const ms = allMatches(t), seen = new Set();
      for (const m of ms) {
        assert.ok(!seen.has(m.id), `id duplicado ${m.id}`); seen.add(m.id);
        assert.ok(m.res, `jogo sem resultado ${m.id}`);
        assert.notEqual(m.h, m.a);
        assert.notEqual(m.res.ga, m.res.gb, 'basquete não empata');
      }
      assert.notEqual(t.champion, null);
      assert.ok(E.isDone(t));
      if (mode === 'copa') assert.equal(ms.length, 48 + 8 + 4 + 2 + 1);
      else assert.equal(ms.length, 2 * 240 + 1);
    }
  }
});

test('setResult valida placar e etapa', () => {
  const t = E.newTournament('copa', ids, 'v');
  const p = E.pending(t)[0];
  const err = (r, status) => assert.throws(() => E.setResult(t, p.id, r), e => e.status === status);
  err({ ga: 1, gb: 1 }, 400);
  err({ ga: -1, gb: 2 }, 400);
  err({ ga: '80', gb: 70 }, 400);
  err(null, 400);
  err({ ga: 80, gb: 70, ot: 99 }, 400);
  E.setResult(t, p.id, { ga: 80, gb: 70 });
  assert.deepEqual(p.res, { ga: 80, gb: 70, ot: 0 });
  err({ ga: 80, gb: 70 }, 409); // já tem resultado
  const outra = t.groups[0].ms.find(m => m.r === 2);
  assert.throws(() => E.setResult(t, outra.id, { ga: 80, gb: 70 }), e => e.status === 409); // outra etapa
});

test('step num torneio encerrado dá 409', () => {
  const t = E.newTournament('br', ids, 'x'); E.simulateAll(t);
  assert.throws(() => E.step(t), e => e.status === 409);
});
