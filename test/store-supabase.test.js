// Usa um "cliente Supabase" falso em memória que imita só o que o store usa.
// Valida a LÓGICA do store (versão, conflito, ordenação). Para validar contra o
// Supabase de verdade, rode o servidor com as variáveis do .env e use o app.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine');
const { createSupabaseStore } = require('../store-supabase');

function fakeClient() {
  const rows = []; let clock = 0;
  const builder = table => {
    assert.equal(table, 'tournaments');
    const st = { op: 'select', filters: [], order: null, limit: null, payload: null, single: null };
    const exec = () => {
      const match = r => st.filters.every(([k, v]) => r[k] === v);
      if (st.op === 'insert') {
        if (rows.some(r => r.id === st.payload.id)) return { data: null, error: { message: 'duplicate key' } };
        const row = { created_at: ++clock, updated_at: clock, ...st.payload }; rows.push(row);
        return { data: st.single ? { version: row.version } : [{ version: row.version }], error: null };
      }
      if (st.op === 'update') {
        const hit = rows.filter(match); hit.forEach(r => Object.assign(r, JSON.parse(JSON.stringify(st.payload))));
        return { data: hit.map(r => ({ version: r.version })), error: null };
      }
      if (st.op === 'delete') {
        const hit = rows.filter(match); hit.forEach(r => rows.splice(rows.indexOf(r), 1));
        return { data: hit.map(r => ({ id: r.id })), error: null };
      }
      let out = rows.filter(match).map(r => ({ data: JSON.parse(JSON.stringify(r.data)), version: r.version, created_at: r.created_at }));
      if (st.order) out.sort((a, b) => st.order.asc ? a.created_at - b.created_at : b.created_at - a.created_at);
      if (st.limit) out = out.slice(0, st.limit);
      if (st.single === 'maybe') return { data: out[0] || null, error: null };
      return { data: out, error: null };
    };
    // filtros usam o nome da coluna; "mode" fica no payload do insert, "id" idem
    const b = {
      select() { return b; }, insert(p) { st.op = 'insert'; st.payload = p; return b; },
      update(p) { st.op = 'update'; st.payload = p; return b; }, delete() { st.op = 'delete'; return b; },
      eq(k, v) { st.filters.push([k, v]); return b; },
      order(_, { ascending }) { st.order = { asc: ascending }; return b; },
      limit(n) { st.limit = n; return b; },
      single() { st.single = 'one'; return b; }, maybeSingle() { st.single = 'maybe'; return b; },
      then(res, rej) { return Promise.resolve(exec()).then(res, rej); },
    };
    return b;
  };
  return { from: builder, rows };
}

const ids = require('../teams.json').map(t => t.id);
const quiet = { error() {} };
const mk = () => { const client = fakeClient(); return { client, store: createSupabaseStore({ client, log: quiet }) }; };

test('create -> get -> save incrementa a versão e persiste mudanças', async () => {
  const { client, store } = mk();
  await store.create(E.newTournament('copa', ids, 'a'));
  assert.equal(client.rows[0].version, 1);
  const t = await store.get('a');
  E.step(t); await store.save(t);
  assert.equal(client.rows[0].version, 2);
  assert.equal((await store.get('a')).stage, 1);
});

test('duas requisições simultâneas: a segunda leva 409 e nada é sobrescrito', async () => {
  const { store } = mk();
  await store.create(E.newTournament('copa', ids, 'a'));
  const t1 = await store.get('a'), t2 = await store.get('a');
  E.step(t1); await store.save(t1);            // ganha
  E.simulateAll(t2);
  await assert.rejects(store.save(t2), e => e.status === 409);
  assert.equal((await store.get('a')).stage, 1); // ficou o resultado da primeira
});

test('salva campeão e done nas colunas', async () => {
  const { client, store } = mk();
  await store.create(E.newTournament('br', ids, 'b'));
  const t = await store.get('b'); E.simulateAll(t); await store.save(t);
  assert.equal(client.rows[0].done, true);
  assert.equal(client.rows[0].champion, t.champion);
});

test('latest, list e remove', async () => {
  const { store } = mk();
  for (const [id, mode] of [['1', 'copa'], ['2', 'br'], ['3', 'copa']]) await store.create(E.newTournament(mode, ids, id));
  assert.equal((await store.latest('copa')).id, '3');
  assert.equal(await store.latest('x'), null);
  assert.deepEqual((await store.list({ mode: 'copa' })).map(t => t.id), ['3', '1']);
  assert.equal(await store.remove('3'), true);
  assert.equal(await store.remove('3'), false);
  assert.equal(await store.get('nao-existe'), null);
});

test('erro do banco vira 500 sem vazar detalhe', async () => {
  const { store } = mk();
  await store.create(E.newTournament('copa', ids, 'a'));
  await assert.rejects(store.create(E.newTournament('copa', ids, 'a')), e => e.status === 500 && !/duplicate/.test(e.message));
});

test('save de objeto que não veio do banco é recusado', async () => {
  const { store } = mk();
  await assert.rejects(store.save(E.newTournament('copa', ids, 'z')), e => e.status === 500);
});
