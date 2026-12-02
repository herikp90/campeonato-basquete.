// Guarda "documentos" soltos (liga e saves) no Supabase, tabela game_state (key, data).
// load(key) -> objeto ou null · save(key, valor)

const TABLE = 'game_state';

function createStateStore({ client, log = console } = {}) {
  const sb = client || require('./store-supabase').makeClient();
  return {
    async load(key) {
      const { data, error } = await sb.from(TABLE).select('data').eq('key', key).maybeSingle();
      if (error) throw new Error(`[supabase] load ${key}: ${error.message || error}`);
      return data ? data.data : null;
    },
    async save(key, value) {
      const { error } = await sb.from(TABLE).upsert({ key, data: value, updated_at: new Date().toISOString() });
      if (error) throw new Error(`[supabase] save ${key}: ${error.message || error}`);
    },
  };
}
module.exports = { createStateStore };
