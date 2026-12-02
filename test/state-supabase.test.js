const test = require('node:test');
const assert = require('node:assert/strict');
const { createStateStore } = require('../state-supabase');

// Cliente falso que imita só o que o state store usa.
function fakeClient() {
  const rows = new Map();
  return {
    rows,
    from(table) {
      assert.equal(table, 'game_state');
      return {
        select: () => ({ eq: (_, key) => ({ maybeSingle: async () => ({ data: rows.has(key) ? { data: rows.get(key) } : null, error: null }) }) }),
        upsert: async ({ key, data }) => { rows.set(key, data); return { error: null }; },
      };
    },
  };
}

test('salva e carrega um documento', async () => {
  const st = createStateStore({ client: fakeClient() });
  assert.equal(await st.load('league'), null);
  await st.save('league', { year: 2001 });
  assert.deepEqual(await st.load('league'), { year: 2001 });
  await st.save('league', { year: 2002 });
  assert.deepEqual(await st.load('league'), { year: 2002 });
});

test('erro do banco vira exceção', async () => {
  const client = { from: () => ({ upsert: async () => ({ error: { message: 'boom' } }) }) };
  await assert.rejects(createStateStore({ client }).save('x', {}), /boom/);
});
