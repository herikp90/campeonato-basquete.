// Dados da liga: jogadores, treinadores, estilos e configuração da temporada.
// Passo 1 das INSTRUCOES_OFICIAIS. Tudo é JSON puro e vive só em memória enquanto o servidor está aberto.

const TEAMS = require('./teams.json');

const POSITIONS = { 1: 'Armador', 2: 'Ala-armador', 3: 'Ala', 4: 'Ala-pivô', 5: 'Pivô' };
const TRAITS = ['t3', 't2', 'def', 'pas', 'fis'];
const TRAIT_LABELS = { t3: 'Arremesso de 3', t2: 'Arremesso de 2/finalização', def: 'Defesa', pas: 'Passe', fis: 'Físico/rebote' };
const STYLES = ['Ritmo acelerado', 'Defesa forte', 'Bola de 3', 'Jogo interno', 'Equilibrado'];

// Lista de 32 treinadores registrada no plano original (16 de futebol + 16 de basquete).
const COACHES = [
  'Pep Guardiola', 'Carlo Ancelotti', 'José Mourinho', 'Jürgen Klopp', 'Abel Ferreira', 'Dorival Júnior',
  'Tite', 'Xavi Hernández', 'Luis Enrique', 'Diego Simeone', 'Renato Gaúcho', 'Jorge Jesus',
  'Fernando Diniz', 'Zinedine Zidane', 'Arsène Wenger', 'Carlo Mazzone',
  'Steve Kerr', 'Gregg Popovich', 'Erik Spoelstra', 'Phil Jackson', 'Doc Rivers', 'Nick Nurse',
  'Tyronn Lue', 'Mike Brown', 'Rick Carlisle', 'Ime Udoka', 'Steve Nash', 'Jason Kidd',
  "Mike D'Antoni", 'Pat Riley', 'Tom Thibodeau', 'Darvin Ham',
];

// Configuração da temporada (regras já decididas). `regularSeasonGames` fica null até o usuário decidir.
const SEASON_CONFIG = {
  name: 'Temporada',
  startYear: 2000,
  endYear: 2022,          // geração nascida com 16 anos chega aos 38
  startAge: 16,
  retireAge: 38,
  ovrMin: 70, ovrMax: 85,
  conferences: 2, teamsPerConference: 16,
  cup: { groups: 8, groupSize: 4, maxGamesForChampion: 7, endsBeforeRegularSeason: true },
  regularSeasonGames: 62, // ida e volta contra os 31 adversários (decidido em 01/12/2026)
  playoffs: { qualifiersPerConference: 4, bestOf: 5, winsNeeded: 3, homePattern: [true, false, true, false, true] }, // true = casa da melhor campanha
  styleSource: 'coach',   // decidido: o estilo vem do treinador sorteado
};

// Viés por posição (soma 0): o armador passa mais, o pivô é mais físico, etc.
const BIAS = {
  1: { t3: 3, t2: 0, def: -1, pas: 6, fis: -8 },
  2: { t3: 5, t2: 2, def: 0, pas: 0, fis: -7 },
  3: { t3: 1, t2: 2, def: 1, pas: 0, fis: -4 },
  4: { t3: -4, t2: 2, def: 2, pas: -2, fis: 2 },
  5: { t3: -8, t2: 1, def: 3, pas: -4, fis: 8 },
};

// Gerador pseudoaleatório com semente (para testes reproduzíveis); sem semente usa Math.random.
function makeRng(seed) {
  if (seed === undefined) return Math.random;
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (a, rng) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rng() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const randInt = (lo, hi, rng) => lo + (rng() * (hi - lo + 1) | 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Cinco características cuja média é exatamente o overall (o overall reflete as características).
function makeTraits(ovr, pos, rng) {
  const t = {};
  TRAITS.forEach(k => { t[k] = clamp(Math.round(ovr + BIAS[pos][k] + (rng() - 0.5) * 12), 40, 99); });
  let diff = 5 * ovr - TRAITS.reduce((s, k) => s + t[k], 0);
  let guard = 0;
  while (diff !== 0 && guard++ < 1000) {
    const k = TRAITS[rng() * 5 | 0], step = diff > 0 ? 1 : -1, nv = t[k] + step;
    if (nv >= 40 && nv <= 99) { t[k] = nv; diff -= step; }
  }
  return t;
}
const overallOf = t => Math.round(TRAITS.reduce((s, k) => s + t[k], 0) / 5);

function pickNumbers(count, reserved, rng) {
  const used = new Set(reserved), out = [];
  while (out.length < count) { const n = randInt(0, 99, rng); if (!used.has(n)) { used.add(n); out.push(n); } }
  return out;
}

// Cria a liga do ano inicial: 32 times, 5 jogadores por time (1 por posição), 32 treinadores sorteados,
// conferências sorteadas (16 + 16). BKN, Ezequiel e Cebola NÃO existem (cancelados).
function newLeague({ seed, config = SEASON_CONFIG } = {}) {
  const rng = makeRng(seed);
  if (TEAMS.length !== config.conferences * config.teamsPerConference) throw new Error('Quantidade de times não bate com as conferências');
  const coaches = shuffle(COACHES, rng);
  const confOrder = shuffle(TEAMS.map(t => t.id), rng);
  const confOf = {};
  confOrder.forEach((id, i) => { confOf[id] = i < config.teamsPerConference ? 'A' : 'B'; });
  let pid = 0;
  const teams = TEAMS.map((tm, i) => {
    const positions = shuffle([1, 2, 3, 4, 5], rng);
    const hasHerik = tm.roster.includes('Herik');
    const nums = pickNumbers(tm.roster.length - (hasHerik ? 1 : 0), hasHerik ? [10] : [], rng);
    const players = tm.roster.map((name, k) => {
      const pos = positions[k], ovr = randInt(config.ovrMin, config.ovrMax, rng);
      const traits = makeTraits(ovr, pos, rng);
      const num = name === 'Herik' ? 10 : nums.shift();
      return { id: pid++, name, teamId: tm.id, pos, num, age: config.startAge, ovr, traits, active: true, history: [] };
    });
    const coachName = coaches[i];
    return {
      id: tm.id, name: tm.n, conference: confOf[tm.id],
      coach: { name: coachName, style: STYLES[rng() * STYLES.length | 0] }, // estilo carregado pelo treinador
      players,
    };
  });
  return { year: config.startYear, config, teams, history: [], retired: [], trades: [], market: null };
}

// Foto dos elencos usada pela temporada (mudanças na liga durante o ano não alteram jogos já criados).
function rostersOf(league) {
  const o = {};
  league.teams.forEach(t => { o[t.id] = { name: t.name, style: t.coach.style, coach: t.coach.name, players: t.players.map(p => ({ id: p.id, name: p.name, pos: p.pos, ovr: p.ovr, traits: { ...p.traits } })) }; });
  return o;
}

// Novato de 16 anos para repor uma vaga (só usado se alguém se aposentar no meio do ciclo).
function makeRookie(league, team, pos, rng = Math.random) {
  const cfg = league.config;
  const ids = [...league.teams.flatMap(t => t.players), ...league.retired].map(p => p.id);
  const id = Math.max(...ids) + 1, ovr = randInt(cfg.ovrMin, cfg.ovrMax, rng);
  const used = new Set(team.players.map(p => p.num)); let num; do { num = randInt(0, 99, rng); } while (used.has(num));
  return { id, name: 'Novato ' + id, teamId: team.id, pos, num, age: cfg.startAge, ovr, traits: makeTraits(ovr, pos, rng), active: true, history: [] };
}

const httpError = (status, message) => Object.assign(new Error(message), { status });

// Troca manual de camisa (resolve conflitos após trocas). Número único dentro do time, 0 a 99.
function setJerseyNumber(league, playerId, num) {
  if (!Number.isInteger(num) || num < 0 || num > 99) throw httpError(400, 'Número deve ser inteiro de 0 a 99');
  const team = league.teams.find(t => t.players.some(p => p.id === playerId));
  if (!team) throw httpError(404, 'Jogador não encontrado');
  const p = team.players.find(x => x.id === playerId);
  if (p.name === 'Herik' && num !== 10) throw httpError(400, 'Herik usa a camisa 10');
  if (team.players.some(x => x.id !== playerId && x.num === num)) throw httpError(409, 'Número já usado neste time');
  p.num = num;
  return p;
}

module.exports = { makeRookie, rostersOf, POSITIONS, TRAITS, TRAIT_LABELS, STYLES, COACHES, SEASON_CONFIG, newLeague, setJerseyNumber, overallOf, makeRng };
