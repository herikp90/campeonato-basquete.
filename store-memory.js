// Persistência só em memória: salva automaticamente enquanto o servidor está aberto;
// ao fechar, nada fica no disco (salvamento persistente fica para uma fase futura).
// Mesma interface do store.js: list · latest · get · create · save · remove (todas async).

function createMemoryStore({ max = 200 } = {}) {
  let tournaments = [];
  const stamp = t => { t.updatedAt = new Date().toISOString(); };
  return {
    async list({ mode, limit = 50 } = {}) {
      const l = mode ? tournaments.filter(t => t.mode === mode) : tournaments;
      return [...l].reverse().slice(0, Math.max(1, Math.min(limit, 200)));
    },
    async latest(mode) { return [...tournaments].reverse().find(t => t.mode === mode) || null; },
    async get(id) { return tournaments.find(t => t.id === id) || null; },
    async create(t) { stamp(t); tournaments.push(t); if (tournaments.length > max) tournaments.splice(0, tournaments.length - max); return t; },
    async save(t) { stamp(t); return t; },
    async remove(id) { const n = tournaments.length; tournaments = tournaments.filter(t => t.id !== id); return tournaments.length !== n; },
  };
}
module.exports = { createMemoryStore };
