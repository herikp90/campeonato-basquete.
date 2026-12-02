// Camada de persistência.
// Todo o servidor fala só com estas funções (todas async). Para usar um banco de
// verdade (SQLite, Postgres, Mongo...), crie outro arquivo com a MESMA interface
// e troque o require em server.js — o resto não muda.
//
// Interface: list({ mode, limit }) · latest(mode) · get(id) · create(t) · save(t) · remove(id)

const fs = require('fs');
const path = require('path');

const DEFAULT_MAX = 200; // máximo de torneios guardados (os mais antigos saem primeiro)

function createJsonStore({ file, max = DEFAULT_MAX, log = console } = {}) {
  let tournaments = load();

  function load() {
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return []; // primeiro uso
      throw e;                            // permissão, disco etc.: não esconda
    }
    try {
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.tournaments)) throw new Error('formato inesperado');
      return data.tournaments;
    } catch (e) {
      // Arquivo corrompido: guarda uma cópia em vez de sobrescrever no próximo save.
      const backup = `${file}.corrupt-${Date.now()}`;
      fs.renameSync(file, backup);
      log.error(`[store] ${file} estava corrompido (${e.message}). Cópia salva em ${backup}. Começando vazio.`);
      return [];
    }
  }

  function persist() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ tournaments }));
    fs.renameSync(tmp, file); // escrita atômica
  }

  function stamp(t) { t.updatedAt = new Date().toISOString(); }

  return {
    async list({ mode, limit = 50 } = {}) {
      const l = mode ? tournaments.filter(t => t.mode === mode) : tournaments;
      return [...l].reverse().slice(0, Math.max(1, Math.min(limit, 200)));
    },
    async latest(mode) {
      return [...tournaments].reverse().find(t => t.mode === mode) || null;
    },
    async get(id) {
      return tournaments.find(t => t.id === id) || null;
    },
    async create(t) {
      stamp(t);
      tournaments.push(t);
      if (tournaments.length > max) tournaments.splice(0, tournaments.length - max);
      persist();
      return t;
    },
    async save(t) {
      stamp(t);
      persist();
      return t;
    },
    async remove(id) {
      const before = tournaments.length;
      tournaments = tournaments.filter(t => t.id !== id);
      if (tournaments.length === before) return false;
      persist();
      return true;
    },
  };
}

module.exports = { createJsonStore };
