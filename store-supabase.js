// Persistência no Supabase (Postgres). Mesma interface do store.js:
// list({mode,limit}) · latest(mode) · get(id) · create(t) · save(t) · remove(id)
//
// O torneio inteiro fica na coluna `data` (jsonb). `version` implementa trava otimista:
// se duas requisições alterarem o mesmo torneio ao mesmo tempo, a segunda recebe 409
// em vez de sobrescrever a primeira em silêncio.

const E = require('./engine');

const fail = (status, message) => Object.assign(new Error(message), { status });

function createSupabaseStore({ client, log = console, table = 'tournaments', isDone = E.isDone } = {}) {
  const TABLE = table;
  const sb = client || makeClient();
  const versions = new WeakMap(); // objeto torneio -> versão lida do banco

  const dbError = (what, error) => {
    log.error(`[supabase] ${what}:`, error.message || error);
    return fail(500, 'Erro ao acessar o banco de dados');
  };
  const hydrate = row => { const t = row.data; versions.set(t, row.version); return t; };

  return {
    async list({ mode, limit = 50 } = {}) {
      let q = sb.from(TABLE).select('data, version');
      if (mode) q = q.eq('mode', mode);
      const { data, error } = await q.order('created_at', { ascending: false }).limit(Math.max(1, Math.min(limit, 200)));
      if (error) throw dbError('list', error);
      return data.map(hydrate);
    },

    async latest(mode) {
      const { data, error } = await sb.from(TABLE).select('data, version')
        .eq('mode', mode).order('created_at', { ascending: false }).limit(1);
      if (error) throw dbError('latest', error);
      return data.length ? hydrate(data[0]) : null;
    },

    async get(id) {
      const { data, error } = await sb.from(TABLE).select('data, version').eq('id', id).maybeSingle();
      if (error) throw dbError('get', error);
      return data ? hydrate(data) : null;
    },

    async create(t) {
      t.updatedAt = new Date().toISOString();
      const { data, error } = await sb.from(TABLE)
        .insert({ id: t.id, mode: t.mode, data: t, version: 1, champion: t.champion, done: isDone(t) })
        .select('version').single();
      if (error) throw dbError('create', error);
      versions.set(t, data.version);
      return t;
    },

    async save(t) {
      const v = versions.get(t);
      if (v === undefined) throw fail(500, 'Torneio não veio do banco (versão desconhecida)');
      t.updatedAt = new Date().toISOString();
      const { data, error } = await sb.from(TABLE)
        .update({ data: t, version: v + 1, champion: t.champion, done: isDone(t), updated_at: t.updatedAt })
        .eq('id', t.id).eq('version', v)
        .select('version');
      if (error) throw dbError('save', error);
      if (!data.length) throw fail(409, 'O torneio foi alterado por outra requisição. Recarregue e tente de novo.');
      versions.set(t, data[0].version);
      return t;
    },

    async remove(id) {
      const { data, error } = await sb.from(TABLE).delete().eq('id', id).select('id');
      if (error) throw dbError('remove', error);
      return data.length > 0;
    },
  };
}

function makeClient() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (veja .env.example).');
  let createClient;
  try { ({ createClient } = require('@supabase/supabase-js')); }
  catch { throw new Error('Pacote ausente. Rode: npm install @supabase/supabase-js'); }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

module.exports = { createSupabaseStore, makeClient };
