// Живые соседи: просьбы, ответы, память и поведение, старые сохранения. Запуск: node tools/tests/test-neighbours.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const N = globalThis.Neigh, test = (n, f) => { f(); console.log('✓ ' + n); };
const game = (seed = 5) => Sim.create({ y: 2026, me: 'kyz', diff: 1, seed }), run = (S, n) => { for (let i = 0; i < n; i++) { S.ev = []; Sim.tick(S); } };
const mine = S => S.of.find(o => o.t === 'nbr' && o.b === 'kyz');
const put = (S, k, x = {}) => { const a = Sim.neighbours(S, 'kyz')[0], o = { id: S.oid++, t: 'nbr', a, b: 'kyz', k, n: 40, p: 30, e: S.day + 60, ...x }; S.of.push(o); Object.assign(S.r.kyz, { money: 500, food: 500 }); Object.assign(S.r[a], { money: 300, food: 300 }); return o; };

test('за три года приходят разные просьбы, по одной', () => {
  const seen = new Set(); for (const seed of [1, 2, 3, 4]) { const S = game(seed); for (let i = 0; i < 1095; i++) { run(S, 1); const l = S.of.filter(o => o.t === 'nbr'); A(l.length <= 1); for (const o of l) { A.equal(o.b, 'kyz'); seen.add(o.k); } } }
  A(seen.size >= 3, [...seen].join());
});
test('подарок помнят, отказ тоже, и это видно в переговорах', () => {
  const S = game(), o = put(S, 'food'); A(Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, n: 1 }).ok); A.equal(S.r.kyz.food, 460); A(N.mind(S, o.a, 'kyz') >= N.KIND); A.equal(N.label(S, o.a, 'kyz'), 'Благодарны'); A(Sim.consider(S, 'trade', 'kyz', o.a).why.some(w => w[0].startsWith('Благодарны')));
  const T = game(), q = put(T, 'money'); A(Sim.cmd(T, 'kyz', { t: 'answer', id: q.id, n: 3 }).ok); A.equal(T.r.kyz.money, 500); A(N.mind(T, q.a, 'kyz') < 0); A(N.why(T, q.a, 'kyz').includes('отказали'));
  T.day += 1100; A.equal(N.mind(T, q.a, 'kyz'), 0);
});
test('каждая просьба выполняется всеми кнопками', () => {
  for (const [k, ns] of Object.entries({ food: [1, 2, 3], money: [1, 2, 3], road: [1, 2, 3], sci: [1, 3], rival: [1, 2, 3], sale: [1, 3] })) for (const n of ns) { const S = game(); const o = put(S, k, k === 'rival' ? { x: Sim.neighbours(S, 'kyz')[1] } : {}); const r = Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, n }); A(r.ok, `${k} ${n}: ${r.m}`); A(!mine(S), `${k} ${n}`); run(S, 3); }
});
test('не хватает или кривая команда — отказ, просьба остаётся', () => {
  const S = game(), o = put(S, 'sci'); for (const c of [{ n: 2 }, { n: 0 }, { n: 4 }, { n: '1' }]) A(!Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, ...c }).ok); S.r.kyz.money = 1; A(!Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, n: 1 }).ok); A(mine(S)); A(!Sim.cmd(S, o.a, { t: 'answer', id: o.id, n: 1 }).ok);
});
test('без ответа соседи запоминают, обида приводит к санкциям и проходит', () => {
  const S = game(), o = put(S, 'food', { e: S.day + 2 }); run(S, 3); A(!S.of.some(x => x.id === o.id)); A(N.mind(S, o.a, 'kyz') < 0);
  const a = o.a; N.remember(Sim, S, a, 'kyz', 'sanc', -40); S.r[a].money = 100; while (S.day % 30) run(S, 1); run(S, 30); A(Sim.sanc(S, a, 'kyz')); S.day += 1200; while (S.day % 30) run(S, 1); run(S, 30); A(!Sim.sanc(S, a, 'kyz'));
});
test('живые игроки не получают ответов за себя и ничего не «помнят»', () => {
  const S = game(); Sim.setHuman(S, 'trk', 1); N.remember(Sim, S, 'trk', 'kyz', 'refuse', -20); A.equal(N.mind(S, 'trk', 'kyz'), 0); run(S, 400); A(S.of.filter(o => o.t === 'nbr').every(o => !Sim.isHum(S, o.a)));
});
test('старое сохранение без памяти грузится и живёт', () => {
  const S = JSON.parse(JSON.stringify(game())); delete S.deeds; delete S.nbq; run(S, 120); A(S.nbq);
});
