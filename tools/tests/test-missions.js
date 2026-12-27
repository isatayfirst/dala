// Задания области: предложения, выбор, выполнение, срок, старые сохранения. Запуск: node tools/tests/test-missions.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const M = globalThis.Missions, test = (n, f) => { f(); console.log('✓ ' + n); };
const game = (seed = 5) => Sim.create({ y: 2026, me: 'kyz', diff: 1, seed }), run = (S, n) => { for (let i = 0; i < n; i++) { S.ev = []; Sim.tick(S); } };

test('через две недели три разных задания, только у людей', () => {
  const S = game(); run(S, 15); const m = S.r.kyz.mis; A.equal(m.off.length, 3); A.equal(new Set(m.off.map(x => M.T[x.k].cat)).size, 3); A(m.off.every(x => M.rewardText(x.q))); A(Object.keys(S.r).every(r => r === 'kyz' || !S.r[r].mis));
});
test('взять, второе через месяц, не больше двух', () => {
  const S = game(); run(S, 15); A(Sim.cmd(S, 'kyz', { t: 'mis', k: 'take', i: 0 }).ok); A(!Sim.cmd(S, 'kyz', { t: 'mis', k: 'take', i: 0 }).ok); run(S, 31); A(S.r.kyz.mis.off); A(Sim.cmd(S, 'kyz', { t: 'mis', k: 'take', i: 1 }).ok); run(S, 200); A(S.r.kyz.mis.on.length <= M.SLOTS); A(!S.r.kyz.mis.off || S.r.kyz.mis.on.length < M.SLOTS);
});
test('чужие и кривые команды отклоняются', () => {
  const S = game(); run(S, 15); for (const c of [{ k: 'take', i: 3 }, { k: 'take', i: -1 }, { k: 'x', i: 0 }, { k: 'drop', i: 0 }, { k: 'take', i: '0' }]) A(!Sim.cmd(S, 'kyz', { t: 'mis', ...c }).ok); A(!Sim.cmd(S, 'trk', { t: 'mis', k: 'take', i: 0 }).ok);
});
test('каждое задание берётся, считается и платит', () => {
  for (const k in M.T) {
    const S = game(); run(S, 15); const R = S.r.kyz, G = M.T[k], m = { k, to: 1, x: 'trk', q: G.reward(Sim, S, 'kyz') }; R.mis.off = [m]; A(Sim.cmd(S, 'kyz', { t: 'mis', k: 'take', i: 0 }).ok, k); const p = M.progress(Sim, S, 'kyz', m); A(p.v >= 0 && p.v <= 1 && p.t, k);
    if (G.hold) { G.ok = () => true; m.h = M.HOLD - 1; } else G.now = () => 99999;
    const n = R.mis.n; M.day(Sim, S); A.equal(R.mis.n, n + 1, k); A.equal(R.mis.on.length, 0, k);
  }
});
test('срок вышел: задание снято без награды; старое сохранение получает задания', () => {
  const S = game(); run(S, 15); Sim.cmd(S, 'kyz', { t: 'mis', k: 'take', i: 0 }); const R = S.r.kyz; R.mis.on[0].e = S.day; R.mis.on[0].to = 1e9; R.mis.on[0].h = 0; run(S, 1); A.equal(R.mis.on.length, 0); A.equal(R.mis.n, 0);
  const T = game(); run(T, 40); delete T.r.kyz.mis; const U = JSON.parse(JSON.stringify(T)); run(U, 15); A(U.r.kyz.mis.off);
});
test('в режиме «из района» заданий нет', () => { const S = Sim.create({ y: 2026, diff: 1, seed: 5, way: ['130'] }); run(S, 20); A(!S.r.d130.mis); });
