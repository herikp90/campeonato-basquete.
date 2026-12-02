const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bb-api-')), 'db.json');
const app = require('../server');

let server, base;
test.before(async () => {
  await new Promise(r => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const call = async (method, url, body, raw) => {
  const r = await fetch(base + url, {
    method, headers: { 'Content-Type': 'application/json' },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text, type: r.headers.get('content-type') || '' };
};

test('fluxo completo: criar, assistir/salvar partida, avançar, retomar', async () => {
  assert.equal((await call('GET', '/api/teams')).json.length, 32);
  assert.equal((await call('GET', '/api/tournaments/latest?mode=copa')).status, 404);

  const created = await call('POST', '/api/tournaments', { mode: 'copa' });
  assert.equal(created.status, 201);
  const id = created.json.id;

  const pending = (await call('GET', `/api/tournaments/${id}/pending`)).json;
  assert.ok(pending.length > 0);
  const m = pending[0];

  // placar inválido / empate
  assert.equal((await call('POST', `/api/tournaments/${id}/matches/${m.id}/result`, { ga: 70, gb: 70 })).status, 400);
  // placar válido: salva
  const ok = await call('POST', `/api/tournaments/${id}/matches/${m.id}/result`, { ga: 81, gb: 77, ot: 0 });
  assert.equal(ok.status, 200);
  // repetir => 409
  assert.equal((await call('POST', `/api/tournaments/${id}/matches/${m.id}/result`, { ga: 81, gb: 77 })).status, 409);

  // o resultado persiste e "latest" devolve o mesmo torneio
  const latest = (await call('GET', '/api/tournaments/latest?mode=copa')).json;
  assert.equal(latest.id, id);
  const saved = latest.groups.flatMap(g => g.ms).find(x => x.id === m.id);
  assert.deepEqual(saved.res, { ga: 81, gb: 77, ot: 0 });

  // terminar o torneio e conferir o resumo
  const done = await call('POST', `/api/tournaments/${id}/simulate`);
  assert.notEqual(done.json.champion, null);
  assert.equal((await call('POST', `/api/tournaments/${id}/step`)).status, 409);
  const list = (await call('GET', '/api/tournaments?mode=copa')).json;
  assert.equal(list[0].done, true);
  assert.ok(list[0].championName);
  assert.equal((await call('GET', `/api/tournaments/${id}/standings`)).json.length, 8);

  assert.equal((await call('DELETE', `/api/tournaments/${id}`)).status, 204);
  assert.equal((await call('GET', `/api/tournaments/${id}`)).status, 404);
});

test('modo br cria e valida mode', async () => {
  assert.equal((await call('POST', '/api/tournaments', { mode: 'br' })).status, 201);
  assert.equal((await call('POST', '/api/tournaments', { mode: 'xyz' })).status, 400);
  assert.equal((await call('GET', '/api/tournaments/latest?mode=xyz')).status, 400);
});

test('erros SEMPRE em JSON (o front depende disso)', async () => {
  const bad = await call('POST', '/api/tournaments', null, '{"mode":');
  assert.equal(bad.status, 400);
  assert.ok(bad.json && bad.json.error, 'JSON malformado deve voltar como JSON');
  const big = await call('POST', '/api/tournaments', null, JSON.stringify({ mode: 'copa', x: 'a'.repeat(60000) }));
  assert.equal(big.status, 413);
  assert.ok(big.json && big.json.error);
  const nf = await call('GET', '/api/nao-existe');
  assert.equal(nf.status, 404);
  assert.ok(nf.json && nf.json.error);
});

test('liga: dados, meta, camisa editável e nova liga', async () => {
  const lg = (await call('GET', '/api/league')).json;
  assert.equal(lg.teams.length, 32);
  assert.equal((await call('GET', '/api/league/meta')).json.styles.length, 5);
  const p = lg.teams[0].players[0];
  const free = [...Array(100).keys()].find(n => !lg.teams[0].players.some(x => x.num === n));
  assert.equal((await call('PATCH', `/api/league/players/${p.id}/number`, { num: free })).json.num, free);
  assert.equal((await call('PATCH', `/api/league/players/${p.id}/number`, { num: 500 })).status, 400);
  assert.equal((await call('POST', '/api/league/new')).status, 201);
});

test('temporada: criar, assistir/salvar, avançar até o campeão', async () => {
  assert.equal((await call('GET', '/api/seasons/latest')).status, 404);
  const created = await call('POST', '/api/seasons');
  assert.equal(created.status, 201);
  const id = created.json.id;
  const pending = (await call('GET', `/api/seasons/${id}/pending`)).json;
  assert.equal(pending.length, 16);
  assert.equal((await call('POST', `/api/seasons/${id}/matches/${pending[0].id}/result`, { ga: 70, gb: 70 })).status, 400);
  assert.equal((await call('POST', `/api/seasons/${id}/matches/${pending[0].id}/result`, { ga: 90, gb: 80 })).status, 200);
  assert.equal((await call('POST', `/api/seasons/${id}/matches/${pending[0].id}/result`, { ga: 90, gb: 80 })).status, 409);
  assert.equal((await call('GET', `/api/seasons/${id}/standings`)).json.length, 2);
  assert.equal((await call('POST', `/api/seasons/${id}/step`)).status, 200);
  const done = await call('POST', `/api/seasons/${id}/simulate`);
  assert.notEqual(done.json.champion, null);
  assert.equal((await call('POST', `/api/seasons/${id}/step`)).status, 409);
  const sum = (await call('GET', `/api/seasons/${id}/summary`)).json;
  assert.equal(sum.done, true); assert.ok(sum.championName); assert.equal(sum.next, null);
  assert.equal((await call('GET', '/api/seasons/latest')).json.id, id);
  assert.equal((await call('DELETE', `/api/seasons/${id}`)).status, 204);
  assert.equal((await call('GET', `/api/seasons/${id}`)).status, 404);
});

test('temporada: estatísticas, prêmios (3 candidatos), escolha manual e histórico da liga', async () => {
  await call('POST', '/api/league/new');
  const id = (await call('POST', '/api/seasons')).json.id;
  assert.equal((await call('POST', `/api/seasons/${id}/awards/mvp`, { id: 1 })).status, 409, 'prêmios só ao fim');
  // jogo assistido com box vindo do front: aceito e usado
  const m = (await call('GET', `/api/seasons/${id}/pending`)).json[0];
  const line = (pts3, pts2) => ({ pts: pts3 * 3 + pts2 * 2, fg2m: pts2, fg2a: pts2 + 2, fg3m: pts3, fg3a: pts3 + 3, reb: 5, ast: 2, stl: 1, blk: 0, tov: 1 });
  const side = () => [line(2, 5), line(1, 4), line(0, 6), line(1, 3), line(0, 5)];
  const ga = side().reduce((a, l) => a + l.pts, 0);
  const ok = await call('POST', `/api/seasons/${id}/matches/${m.id}/result`, { ga, gb: ga - 3, ot: 0, box: { h: side(), a: (() => { const a = side(); a[0].pts -= 3; a[0].fg3m -= 1; a[0].fg3a -= 1; a[0].fg2m += 0; return a; })() } });
  assert.equal(ok.status, 200);
  await call('POST', `/api/seasons/${id}/simulate`);
  const stats = (await call('GET', `/api/seasons/${id}/stats?scope=liga`)).json;
  assert.ok(stats.length > 100 && stats[0].pts >= stats[1].pts);
  assert.equal((await call('GET', `/api/seasons/${id}/stats?scope=xyz`)).status, 400);
  const awards = (await call('GET', `/api/seasons/${id}/awards`)).json;
  for (const k of ['mvp', 'dpoy', 'coach', 'scorer']) assert.equal(awards[k].candidates.length, 3);
  assert.equal((await call('POST', `/api/seasons/${id}/awards/mvp`, { id: -1 })).status, 400);
  assert.equal((await call('GET', '/api/league/history')).json.length, 0);
  for (const k of ['mvp', 'dpoy', 'coach', 'scorer']) {
    const r = await call('POST', `/api/seasons/${id}/awards/${k}`, { id: awards[k].candidates[0].id });
    assert.equal(r.status, 200);
  }
  const hist = (await call('GET', '/api/league/history')).json;
  assert.equal(hist.length, 1);
  assert.equal(hist[0].awards.mvp.id, awards.mvp.candidates[0].id);
  const lg = (await call('GET', '/api/league')).json;
  assert.equal(lg.history.length, 1);
  assert.ok(lg.teams[0].players.every(p => p.history.length === 1));
});

async function playYearApi() {
  const id = (await call('POST', '/api/seasons')).json.id;
  await call('POST', `/api/seasons/${id}/simulate`);
  const aw = (await call('GET', `/api/seasons/${id}/awards`)).json;
  for (const k of ['mvp', 'dpoy', 'coach', 'scorer']) await call('POST', `/api/seasons/${id}/awards/${k}`, { id: aw[k].candidates[0].id });
  return id;
}

test('virada de ano: regras de bloqueio, mercado, conflitos de camisa e ciclo 2000-2022 com save anterior', async () => {
  await call('POST', '/api/league/new');
  assert.equal((await call('POST', '/api/league/advance')).status, 409, 'sem temporada terminada não avança');
  assert.equal((await call('POST', '/api/league/market')).status, 409, 'mercado só depois da temporada');
  const savesBefore = (await call('GET', '/api/saves')).json.length;
  for (let year = 2000; year <= 2022; year++) {
    assert.equal((await call('GET', '/api/league')).json.year, year);
    await playYearApi();
    assert.equal((await call('POST', '/api/seasons')).status, 409, 'temporada do ano já terminou');
    assert.equal((await call('POST', '/api/league/market', { intensity: 5 })).status, 400);
    const mk = await call('POST', '/api/league/market', { intensity: year % 4 === 0 ? 1 : .35 });
    assert.equal(mk.status, 201);
    assert.equal((await call('POST', '/api/league/market', {})).status, 409, 'uma janela por ano');
    if (mk.json.proposals.length) {
      assert.equal((await call('POST', '/api/league/advance')).status, 409, 'mercado aberto bloqueia');
      for (const [i, pr] of mk.json.proposals.entries()) {
        const r = await call('POST', `/api/league/market/proposals/${pr.id}/${i % 2 ? 'reject' : 'approve'}`);
        assert.equal(r.status, 200);
      }
    }
    await call('POST', '/api/league/market/close');
    // corrige camisas repetidas pelo endpoint, como o usuário faria
    for (const c of (await call('GET', '/api/league/conflicts')).json) {
      const lg = (await call('GET', '/api/league')).json, team = lg.teams.find(t => t.id === c.teamId);
      const movable = c.players.filter(x => team.players.find(p => p.id === x.id).name !== 'Herik').slice(0, c.players.length - 1);
      for (const m of movable) {
        const fresh = (await call('GET', '/api/league')).json.teams.find(t => t.id === c.teamId);
        const free = [...Array(100).keys()].find(n => !fresh.players.some(p => p.num === n));
        assert.equal((await call('PATCH', `/api/league/players/${m.id}/number`, { num: free })).status, 200);
      }
    }
    assert.deepEqual((await call('GET', '/api/league/conflicts')).json, []);
    const adv = await call('POST', '/api/league/advance');
    assert.equal(adv.status, 200);
    if (year < 2022) { assert.equal(adv.json.cycleEnded, false); assert.equal(adv.json.year, year + 1); }
    else {
      assert.equal(adv.json.cycleEnded, true); assert.equal(adv.json.retired.length, 160);
      assert.equal(adv.json.newLeagueYear, 2000);
      const saved = (await call('GET', `/api/saves/${adv.json.savedAs}`)).json;
      assert.equal(saved.league.history.length, 23);
      assert.ok(saved.league.teams.every(t => t.players.every(p => !p.active && p.age === 38)));
    }
  }
  const saves = (await call('GET', '/api/saves')).json;
  assert.equal(saves.length, savesBefore + 1);
  assert.equal(saves[saves.length - 1].seasons, 23);
  assert.equal((await call('GET', '/api/league')).json.year, 2000, 'novo save começa em 2000');
  assert.equal((await call('GET', '/api/league')).json.history.length, 0);
  assert.equal((await call('GET', '/api/saves/nao-existe')).status, 404);
});

test('camisa repetida após troca bloqueia o avanço até ser corrigida', async () => {
  await call('POST', '/api/league/new');
  await playYearApi();
  const lg = (await call('GET', '/api/league')).json;
  const mk = (await call('POST', '/api/league/market', { intensity: 1 })).json;
  // força conflito: acha uma proposta e põe no recebedor a mesma camisa do que chega
  const pr = mk.proposals[0];
  const tA = lg.teams.find(t => t.id === pr.a.teamId), tB = lg.teams.find(t => t.id === pr.b.teamId);
  const other = tA.players.find(p => p.id !== pr.a.playerId && p.name !== 'Herik');
  const incomingNum = tB.players.find(p => p.id === pr.b.playerId).num;
  if (other.num !== incomingNum && tA.players.every(p => p.num !== incomingNum)) await call('PATCH', `/api/league/players/${other.id}/number`, { num: incomingNum });
  const ap = await call('POST', `/api/league/market/proposals/${pr.id}/approve`);
  assert.ok(ap.json.conflicts.length >= 1);
  await call('POST', '/api/league/market/close');
  assert.equal((await call('POST', '/api/league/advance')).status, 409);
  for (const c of (await call('GET', '/api/league/conflicts')).json) {
    const cur = (await call('GET', '/api/league')).json.teams.find(t => t.id === c.teamId);
    const mv = c.players.find(x => cur.players.find(p => p.id === x.id).name !== 'Herik');
    const fr = [...Array(100).keys()].find(n => !cur.players.some(p => p.num === n));
    assert.equal((await call('PATCH', `/api/league/players/${mv.id}/number`, { num: fr })).status, 200);
  }
  assert.deepEqual((await call('GET', '/api/league/conflicts')).json, []);
  assert.equal((await call('POST', '/api/league/advance')).status, 200);
  assert.equal((await call('GET', '/api/league')).json.year, 2001);
  assert.equal((await call('GET', '/api/league')).json.teams[0].players[0].age, 17);
});
