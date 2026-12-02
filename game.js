// Simulação de partida com estatísticas individuais.
// Usa os MESMOS números do jogo 2D do front (taxa de bola de 3, acerto, roubos...), para que partida
// simulada e partida assistida produzam médias parecidas: ~38% das tentativas são de 3, ~35% de acerto
// de 3, ~52% de acerto de 2, ~16 assistências, ~5 roubos e ~3 tocos por time.
// Cada time joga com os 5 titulares o jogo todo (2 tempos de 6 min). Não há lances livres.

const STY = {
  'Ritmo acelerado': { pace: 1.08 },
  'Defesa forte': { def: .03 },
  'Bola de 3': { p3: .12 },
  'Jogo interno': { p3: -.14, inn: .04 },
  'Equilibrado': {},
};
const POSB = { 1: .04, 2: .08, 3: 0, 4: -.08, 5: -.16 };
const BASE_POSSESSIONS = 52;
const OT_POSSESSIONS = 7;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const blank = () => ({ pts: 0, fg2m: 0, fg2a: 0, fg3m: 0, fg3a: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0 });
const style = t => STY[t && t.style] || {};

function pick(weights, rng) {
  let tot = 0; for (const w of weights) tot += w;
  let r = rng() * tot;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r <= 0) return i; }
  return weights.length - 1;
}

// t = { style, players:[{pos, ovr, traits:{t3,t2,def,pas,fis}}] } (5 jogadores, ordem fixa)
function possession(O, D, bo, bd, rng) {
  const op = O.players, dp = D.players;
  let guard = 0;
  while (guard++ < 5) {
    // turnover / roubo
    const pTov = .08 + (sumT(dp, 'def') - sumT(op, 'pas')) / 5 / 100 * .06;
    if (rng() < clamp(pTov, .02, .12)) {
      const h = pick(op.map(p => 100 - p.traits.pas + 20), rng); bo[h].tov++;
      const s = pick(dp.map(p => p.traits.def), rng); bd[s].stl++;
      return;
    }
    // quem arremessa: peso por overall e por quanto a característica pesa
    const sh = pick(op.map(p => Math.pow(p.ovr, 3) * (.6 + .4 * (p.traits.t3 + p.traits.t2) / 154)), rng), p = op[sh];
    const q = clamp(.42 + (style(O).p3 || 0) + (p.traits.t3 - p.traits.t2) / 100 * .8 + (POSB[p.pos] || 0), .1, .75);
    const three = rng() < q;
    const kind = three ? '3' : (rng() < .3 ? 'mid' : 'rim');
    const line = bo[sh];
    three ? line.fg3a++ : line.fg2a++;
    const nearD = pick(dp.map(x => x.traits.def + 10), rng), df = dp[nearD];
    // toco
    if (rng() < .05 * (df.traits.def + df.traits.fis) / 154 * 1.0) {
      const b = pick(dp.map(x => x.traits.def * x.traits.fis), rng); bd[b].blk++;
      if (!reb(op, dp, bo, bd, rng)) return; else continue;
    }
    let pr;
    if (three) pr = .39 + (p.traits.t3 - 77) / 100 * .5;
    else { const m = kind === 'rim' ? .64 : .64 - (rng() * 90 + 45) * .0013; pr = m + (p.traits.t2 - 77) / 100 * .5 + (style(O).inn || 0); }
    pr -= (rng() < .6 ? (three ? .05 : .10) : 0);
    pr -= (df.traits.def - 77) / 100 * .25 + (style(D).def || 0);
    pr = clamp(pr, .08, .85);
    if (rng() < pr) {
      const pts = three ? 3 : 2;
      line.pts += pts; three ? line.fg3m++ : line.fg2m++;
      if (rng() < .6) { const a = pick(op.map((x, i) => i === sh ? 0 : x.traits.pas), rng); bo[a].ast++; }
      return;
    }
    if (!reb(op, dp, bo, bd, rng)) return;   // rebote ofensivo => nova tentativa na mesma posse
  }
}
const sumT = (ps, k) => ps.reduce((s, p) => s + p.traits[k], 0);
// devolve true se o time de ataque pegou o rebote
function reb(op, dp, bo, bd, rng) {
  const offReb = rng() < .28 * (sumT(op, 'fis') / sumT(dp, 'fis'));
  if (offReb) { bo[pick(op.map(p => Math.pow(p.traits.fis, 2)), rng)].reb++; return true; }
  bd[pick(dp.map(p => Math.pow(p.traits.fis, 2)), rng)].reb++; return false;
}

function simulateGame(H, A, rng = Math.random) {
  const bh = H.players.map(blank), ba = A.players.map(blank);
  const pace = ((style(H).pace || 1) + (style(A).pace || 1)) / 2;
  const n = Math.max(40, Math.round(BASE_POSSESSIONS * pace + (rng() + rng() + rng() - 1.5) * 10));
  const tot = () => [bh.reduce((s, l) => s + l.pts, 0), ba.reduce((s, l) => s + l.pts, 0)];
  for (let i = 0; i < n; i++) { possession(H, A, bh, ba, rng); possession(A, H, ba, bh, rng); }
  let ot = 0, [x, y] = tot();
  while (x === y) {
    ot++;
    for (let i = 0; i < OT_POSSESSIONS; i++) { possession(H, A, bh, ba, rng); possession(A, H, ba, bh, rng); }
    [x, y] = tot();
  }
  return { ga: x, gb: y, ot, box: { h: bh, a: ba } };
}

// Valida e normaliza um box vindo do front (assistido). Devolve null se não bater com o placar.
function checkBox(box, ga, gb) {
  if (!box || !Array.isArray(box.h) || !Array.isArray(box.a) || box.h.length !== 5 || box.a.length !== 5) return null;
  const keys = Object.keys(blank());
  const clean = side => side.map(l => { const o = {}; for (const k of keys) { const v = l && l[k]; if (!Number.isInteger(v) || v < 0 || v > 300) return null; o[k] = v; } return o; });
  const h = clean(box.h), a = clean(box.a);
  if (h.includes(null) || a.includes(null)) return null;
  const pts = s => s.reduce((t, l) => t + l.pts, 0);
  if (pts(h) !== ga || pts(a) !== gb) return null;
  const ok = l => l.pts === l.fg2m * 2 + l.fg3m * 3 && l.fg2m <= l.fg2a && l.fg3m <= l.fg3a;
  if (!h.every(ok) || !a.every(ok)) return null;
  return { h, a };
}

// Quando só existe o placar (resultado salvo sem box): distribui de forma discreta e plausível.
function boxFromScore(H, A, ga, gb, rng = Math.random) {
  const side = (T, P, oppT, oppP) => {
    const ps = T.players, lines = ps.map(blank);
    // triplas: ~27% dos pontos, limitado pelo total
    let three = clamp(Math.round(P * (.24 + (style(T).p3 || 0) * .6) / 3 + (rng() - .5) * 2), 0, Math.floor(P / 3));
    let rest = P - three * 3;
    if (rest % 2) { three = Math.max(0, three - 1); rest += 3; if (rest % 2) { three++; rest -= 3; } }
    const two = rest / 2;
    const w3 = ps.map(p => Math.pow(p.traits.t3, 3)), w2 = ps.map(p => Math.pow(p.ovr, 2) * p.traits.t2);
    for (let i = 0; i < three; i++) { const k = pick(w3, rng); lines[k].fg3m++; lines[k].pts += 3; }
    for (let i = 0; i < two; i++) { const k = pick(w2, rng); lines[k].fg2m++; lines[k].pts += 2; }
    lines.forEach((l, i) => {
      const t = ps[i].traits;
      l.fg3a = l.fg3m + Math.round(l.fg3m * (1 / clamp(.35 + (t.t3 - 77) / 100 * .5, .2, .6) - 1) + rng() * 1.5);
      l.fg2a = l.fg2m + Math.round(l.fg2m * (1 / clamp(.52 + (t.t2 - 77) / 100 * .5, .3, .75) - 1) + rng() * 1.5);
    });
    const fgm = three + two;
    const spread = (total, weights, key) => { for (let i = 0; i < total; i++) lines[pick(weights, rng)][key]++; };
    spread(Math.round(fgm * .6), ps.map((p, i) => i === 0 ? 0 : p.traits.pas), 'ast');
    spread(Math.round(30 * (.9 + rng() * .2)), ps.map(p => Math.pow(p.traits.fis, 2)), 'reb');
    spread(Math.round(5 * (.6 + rng() * .8)), ps.map(p => p.traits.def), 'stl');
    spread(Math.round(2.8 * (.4 + rng() * 1.2)), ps.map(p => p.traits.def * p.traits.fis), 'blk');
    spread(Math.round(5 * (.6 + rng() * .8)), ps.map(p => 100 - p.traits.pas + 20), 'tov');
    return lines;
  };
  return { h: side(H, ga), a: side(A, gb) };
}

module.exports = { simulateGame, boxFromScore, checkBox, blank, STY };
