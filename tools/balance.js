// Прогоны баланса: откуда у областей деньги и сколько их к выбранному году.
// Запуск: node tools/balance.js [режим] [лет] [партий] [год старта] [папка игры]
// Режимы: ai — играют только соперники; save — за область играет бот, который развивается и копит; invest — бот, который ещё и скупает доли.
const path = require('path'), [mode = 'ai', years = 5, games = 3, start = 2026, dir = path.join(__dirname, '..'), only = ''] = process.argv.slice(2), at = f => path.resolve(dir, f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));

function bot(S, id) { // простой толковый игрок: развивает казну, держит мир, по желанию скупает доли
  const R = S.r[id], go = c => Sim.cmd(S, id, c); if (!R.alive) return;
  R.adv = 2; R.gen = 'att';
  for (const e of S.ev.filter(e => e.r === id)) go({ t: 'event', id: e.id, o: 0 });
  for (const a of (S.ask || []).filter(a => a.r === id)) go({ t: 'ask', id: a.id, o: 0 });
  for (const o of S.of.filter(o => o.b === id && !Sim.isCoOffer(o))) go({ t: 'answer', id: o.id, y: !['help', 'join'].includes(o.t) });
  if (!R.res) { const k = ['ind', 'dig', 'energy', 'agro', 'mil'].filter(k => R.tech[k] < 5).sort((a, b) => R.tech[a] - R.tech[b])[0]; if (k) go({ t: 'res', k }); }
  if (!R.foc.cur) { const F = Sim.focusList(id).filter(F => !R.foc.done.includes(F.id) && (F.p || []).every(p => R.foc.done.includes(p))).sort((a, b) => ((b.m || {}).money || 0) + ((b.m || {}).share || 0) - ((a.m || {}).money || 0) - ((a.m || {}).share || 0) || !!b.own - !!a.own)[0]; if (F) go({ t: 'focus', f: F.id }); }
  const tax = R.happy < 42 ? 0 : R.happy > 60 ? 2 : 1; if (tax !== R.pol.tax) go({ t: 'pol', k: 'tax', v: tax });
  for (const b of Sim.alive(S)) if (b !== id) { if (!Sim.trade(S, id, b) && Sim.rel(S, id, b) > 0) go({ t: 'dip', k: 'trade', b }); if (!Sim.pact(S, id, b) && Sim.rel(S, id, b) > 15) go({ t: 'dip', k: 'pact', b }); if (R.infl > 60 && Sim.neighbours(S, id).includes(b) && Sim.rel(S, id, b) < 40) go({ t: 'dip', k: 'visit', b }); }
  if (mode !== 'invest' || Sim.enemies(S, id).length) return;
  for (let k = 0; k < 6; k++) { const c = S.co.filter(q => q.free >= 10 && Sim.coOpen(S, q) && Sim.buyPrice(S, id, q) < R.money - 120).sort((a, b) => Sim.coVal(S, b) - Sim.coVal(S, a))[0]; if (!c || !go({ t: 'buyco', c: c.id }).ok) break; }
  if (S.day % 60 === 0) for (const q of S.co) for (const b in q.sh) if (b !== id && R.money > 200) go({ t: 'askco', c: q.id, b, x: 1.6 });
}
const ids = Object.keys(Sim.create({ y: +start, hum: [], diff: 1, seed: 1 }).r), A = {};
function play(hum, seed, take) {
  const S = Sim.create({ y: +start, hum: hum ? [hum] : [], diff: 1, seed }), days = years * 365, sum = {}; for (const r of ids) sum[r] = {};
  for (let i = 0; i < days; i++) {
    if (hum && i % 10 === 0) bot(S, hum); Sim.tick(S); if (hum && !S.r[hum].alive) break;
    for (const r of take) { const f = S.r[r].f; if (!S.r[r].alive) continue; for (const k in f.in) sum[r][k] = (sum[r][k] || 0) + f.in[k]; for (const k in f.out) sum[r][k] = (sum[r][k] || 0) - f.out[k]; sum[r]['Рынок'] = (sum[r]['Рынок'] || 0) + f.mk; }
  }
  for (const r of take) { const R = S.r[r], a = A[r] = A[r] || { n: 0, live: 0, money: 0, net: 0, sh: 0, pop: 0, reg: 0, happy: 0, sum: {} }; a.n++; if (!R.alive) continue; a.live++; a.money += R.money - (R.debt || 0); a.net += R.f.total; a.sh += Sim.shareOf(S, r); a.pop += R.f.pop; a.reg += R.f.n; a.happy += R.happy; for (const k in sum[r]) a.sum[k] = (a.sum[k] || 0) + sum[r][k]; }
}
for (let g = 1; g <= games; g++) if (mode === 'ai') play(null, g * 101, ids); else for (const r of only ? only.split(',') : ids) play(r, g * 101, [r]);
console.log(`режим ${mode}, ${years} лет, партий ${games}, старт ${start}`); console.log('область'.padEnd(24), 'жива  казна  в день  доли%  быт  районов  люди,тыс');
for (const r of Object.keys(A).sort((a, b) => A[b].money / A[b].live - A[a].money / A[a].live)) { const a = A[r], l = a.live || 1, n = (v, d, w) => (v / l).toFixed(d).padStart(w); console.log(DATA.regions[r].s.padEnd(24), `${a.live}/${a.n}`, n(a.money, 0, 7), n(a.net, 2, 7), n(a.sh * 100, 1, 6), n(a.happy, 0, 4), n(a.reg, 0, 5), n(a.pop, 0, 8)); }
for (const r of only ? only.split(',') : ['alm', 'aty', 'trk', 'kyz']) if (A[r]) console.log('\n' + DATA.regions[r].s + ', всего за срок, млрд ₸: ' + Object.entries(A[r].sum).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([k, v]) => `${k} ${Math.round(v / (A[r].live || 1))}`).join('; '));
