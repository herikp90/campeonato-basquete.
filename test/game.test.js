const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const L = require('../league');
const G = require('../game');

const sum = side => side.reduce((o, l) => { for (const k in l) o[k] = (o[k] || 0) + l[k]; return o; }, {});
function summarize(boxes) {
  const T = {}; let n = 0;
  boxes.forEach(b => ['h', 'a'].forEach(s => { const x = sum(b[s]); for (const k in x) T[k] = (T[k] || 0) + x[k]; n++; }));
  const fga = T.fg2a + T.fg3a;
  return { ppg: T.pts / n, share3: T.fg3a / fga, p3: T.fg3m / T.fg3a, p2: T.fg2m / T.fg2a, fg: (T.fg2m + T.fg3m) / fga, ast: T.ast / n, stl: T.stl / n, blk: T.blk / n, reb: T.reb / n, tov: T.tov / n };
}
// faixas realistas de basquete (a partida é curta: 2 tempos de 6 min)
function assertRealistic(m, label) {
  assert.ok(m.share3 > .33 && m.share3 < .45, `${label}: % de tentativas de 3 = ${m.share3.toFixed(3)}`);
  assert.ok(m.p3 > .31 && m.p3 < .39, `${label}: acerto de 3 = ${m.p3.toFixed(3)}`);
  assert.ok(m.p2 > .47 && m.p2 < .57, `${label}: acerto de 2 = ${m.p2.toFixed(3)}`);
  assert.ok(m.fg > .41 && m.fg < .50, `${label}: FG% = ${m.fg.toFixed(3)}`);
  assert.ok(m.ppg > 50 && m.ppg < 70, `${label}: pontos por time = ${m.ppg.toFixed(1)}`);
  assert.ok(m.ast > 11 && m.ast < 20, `${label}: assistências = ${m.ast.toFixed(1)}`);
  assert.ok(m.stl > 3 && m.stl < 8, `${label}: roubos = ${m.stl.toFixed(1)}`);
  assert.ok(m.blk > 1.5 && m.blk < 4.5, `${label}: tocos = ${m.blk.toFixed(1)}`);
}

test('partida simulada: bola de 3 e médias realistas, box fecha com o placar', () => {
  const lg = L.newLeague({ seed: 5 }), R = L.rostersOf(lg), ids = Object.keys(R);
  const boxes = [];
  for (let g = 0; g < 1500; g++) {
    const h = R[ids[g % 32]], a = R[ids[(g * 7 + 3) % 32]];
    if (h === a) continue;
    const r = G.simulateGame(h, a);
    assert.notEqual(r.ga, r.gb);
    assert.equal(sum(r.box.h).pts, r.ga); assert.equal(sum(r.box.a).pts, r.gb);
    [...r.box.h, ...r.box.a].forEach(l => assert.equal(l.pts, l.fg2m * 2 + l.fg3m * 3));
    boxes.push(r.box);
  }
  assertRealistic(summarize(boxes), 'simulado');
});

test('estilos mudam a bola de 3: "Bola de 3" tenta mais que "Jogo interno"', () => {
  const lg = L.newLeague({ seed: 9 }), R = L.rostersOf(lg);
  const base = R[0], opp = R[1];
  const run = st => { const t = { ...base, style: st }, bs = []; for (let i = 0; i < 600; i++) bs.push(G.simulateGame(t, opp).box); const x = bs.map(b => sum(b.h)); const a = x.reduce((s, y) => s + y.fg3a, 0), b = x.reduce((s, y) => s + y.fg2a, 0); return a / (a + b); };
  assert.ok(run('Bola de 3') > run('Equilibrado') + .04);
  assert.ok(run('Jogo interno') < run('Equilibrado') - .04);
});

test('características pesam: time com 3 alto acerta mais de 3', () => {
  const lg = L.newLeague({ seed: 11 }), R = L.rostersOf(lg);
  const mk = v => ({ ...R[0], players: R[0].players.map(p => ({ ...p, traits: { ...p.traits, t3: v } })) });
  const pct = t => { let m = 0, a = 0; for (let i = 0; i < 500; i++) { const b = sum(G.simulateGame(t, R[1]).box.h); m += b.fg3m; a += b.fg3a; } return m / a; };
  assert.ok(pct(mk(95)) > pct(mk(60)) + .08);
});

test('boxFromScore: só com o placar, distribui pontos de forma coerente', () => {
  const lg = L.newLeague({ seed: 2 }), R = L.rostersOf(lg);
  for (let n = 0; n < 500; n++) {
    const ga = 40 + (n * 7) % 50, gb = 40 + (n * 11) % 50;
    const b = G.boxFromScore(R[0], R[1], ga, gb);
    assert.equal(sum(b.h).pts, ga); assert.equal(sum(b.a).pts, gb);
    assert.ok(G.checkBox(b, ga, gb), 'box gerado tem que passar na validação');
  }
});

test('checkBox rejeita box que não fecha com o placar', () => {
  const lg = L.newLeague({ seed: 2 }), R = L.rostersOf(lg), r = G.simulateGame(R[0], R[1]);
  assert.ok(G.checkBox(r.box, r.ga, r.gb));
  assert.equal(G.checkBox(r.box, r.ga + 1, r.gb), null);
  assert.equal(G.checkBox({ h: [], a: [] }, r.ga, r.gb), null);
  assert.equal(G.checkBox(null, 1, 2), null);
});

// ---- jogo 2D do front (assistido): extrai o motor do HTML e roda sem navegador ----
function loadBB() {
  const html = fs.readFileSync(path.join(__dirname, '../public/Campeonato_Basquete_Elencos_Atualizados.html'), 'utf8');
  const a = html.indexOf('const BB=(()=>{'), b = html.indexOf('})();', a) + 5;
  assert.ok(a > 0 && b > a, 'motor do jogo 2D não encontrado');
  return new Function(html.slice(a, b) + ';return BB')();
}
function playBB(BB, rosters) {
  let res; BB.start(r => { res = r; }, rosters);
  let k = 0; while (BB.v.state === 'play' && k++ < 4e5) BB.update(1 / 30);
  return res;
}

test('jogo 2D assistido: bola de 3 real e médias realistas, box fecha com o placar', () => {
  const BB = loadBB(), boxes = [];
  for (let g = 0; g < 120; g++) {
    const r = playBB(BB);
    assert.notEqual(r.ga, r.gb);
    assert.equal(sum(r.box.h).pts, r.ga); assert.equal(sum(r.box.a).pts, r.gb);
    assert.ok(G.checkBox(r.box, r.ga, r.gb), 'o box do front passa na validação do servidor');
    boxes.push(r.box);
  }
  assertRealistic(summarize(boxes), '2D');
});

test('jogo 2D: estilo e características influenciam', () => {
  const BB = loadBB(), lg = L.newLeague({ seed: 4 }), R = L.rostersOf(lg);
  const share = style => { let a3 = 0, a2 = 0; for (let g = 0; g < 50; g++) { const r = playBB(BB, { blue: { style, players: R[0].players }, red: { style: 'Equilibrado', players: R[1].players } }); const x = sum(r.box.h); a3 += x.fg3a; a2 += x.fg2a; } return a3 / (a3 + a2); };
  assert.ok(share('Bola de 3') > share('Jogo interno') + .08, 'estilo muda a frequência de 3');
});
