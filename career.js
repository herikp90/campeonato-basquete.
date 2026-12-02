// Carreira: envelhecimento, evolução, aposentadoria e virada de ano (passo 4).

const L = require('./league');

// Variação média das características ao passar de uma idade para a próxima.
// Depende só da idade (nunca do overall): todos têm a mesma chance de evoluir.
const GROWTH = { 16: 2.0, 17: 1.8, 18: 1.6, 19: 1.4, 20: 1.2, 21: 1.0, 22: .8, 23: .6, 24: .4, 25: .2, 26: 0, 27: 0, 28: -.1, 29: -.2, 30: -.4, 31: -.6, 32: -.8, 33: -1.0, 34: -1.2, 35: -1.5, 36: -1.8, 37: -2.0 };
const growthFor = age => age in GROWTH ? GROWTH[age] : (age < 16 ? GROWTH[16] : GROWTH[37]);
const gauss = rng => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Um ano de evolução: sorte própria do ano (comum às 5 características) + sorte de cada uma.
function evolvePlayer(p, rng = Math.random) {
  const mean = growthFor(p.age), year = gauss(rng) * 1.2;
  L.TRAITS.forEach(k => { p.traits[k] = clamp(Math.round(p.traits[k] + mean + year + gauss(rng) * 2.2), 40, 99); });
  p.ovr = L.overallOf(p.traits);
  p.age++;
}

// Fim da temporada de `league.year`: aposenta quem chegou à idade-limite e vira o ano.
// No último ano do ciclo todos se aposentam e a liga NÃO avança (devolve cycleEnded).
function advanceYear(league, rng = Math.random) {
  const cfg = league.config, cycleEnd = league.year >= cfg.endYear;
  const out = { fromYear: league.year, year: league.year, retired: [], rookies: [], cycleEnded: cycleEnd };
  league.teams.forEach(t => t.players.forEach((p, i) => {
    if (!p.active || p.age < cfg.retireAge) return;
    p.active = false; p.retiredYear = league.year;
    league.retired.push(p);
    out.retired.push({ id: p.id, name: p.name, teamId: t.id, age: p.age });
    if (!cycleEnd) { const r = L.makeRookie(league, t, p.pos, rng); t.players[i] = r; out.rookies.push({ id: r.id, teamId: t.id, pos: r.pos }); }
  }));
  if (cycleEnd) return out;
  league.teams.forEach(t => t.players.forEach(p => { if (p.active) evolvePlayer(p, rng); }));
  league.year++; league.market = null; out.year = league.year;
  return out;
}

// Camisas repetidas dentro de um time (acontece depois de trocas; o usuário corrige à mão).
function numberConflicts(league) {
  const out = [];
  league.teams.forEach(t => {
    const by = {};
    t.players.filter(p => p.active).forEach(p => { (by[p.num] = by[p.num] || []).push(p); });
    Object.entries(by).forEach(([num, ps]) => { if (ps.length > 1) out.push({ teamId: t.id, teamName: t.name, num: +num, players: ps.map(p => ({ id: p.id, name: p.name })) }); });
  });
  return out;
}

module.exports = { evolvePlayer, advanceYear, numberConflicts, growthFor };
