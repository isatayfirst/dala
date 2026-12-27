// Рынок меняется: прогноз заранее, цены и урожай, подготовка, старые сохранения, перепродажа.
// Запуск: node tools/tests/test-prices.js
const assert = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); Sim.init(require(at('src/data/map.json')));
const game = (seed = 5) => Sim.create({ y: 2026, hum: ['kos'], diff: 1, seed });
const run = (S, to) => { while (S.day < to) { S.ev = []; S.of = S.of.filter(o => o.b !== 'kos'); Sim.tick(S); } };
const force = (S, k, s = 1) => { run(S, 1); S.mx = { k, at: S.day + 90, e: S.day + 450, s }; };
const test = (n, f) => { f(); console.log('✓ ' + n); };

test('прогноз приходит за 90 дней, цены до срока не прыгают; одна и та же партия повторяется', () => {
  const A = game(), B = game(); run(A, 2000); run(B, 2000); assert.deepEqual(A.mk, B.mk);
  const news = A.log.filter(l => /Прогноз рынка/.test(l.t)); assert(news.length >= 2, news.length); assert(A.mkh.length === 24);
});
test('засуха: еда дорожает, урожай падает, полив убирает половину потерь', () => {
  const food = prep => { const S = game(); force(S, 'drought'); S.r.kos.money = 5000; if (prep) assert(Sim.cmd(S, 'kos', { t: 'mkprep' }).ok); run(S, 200); return { f: S.r.kos.f.food, p: S.mk.food.p }; };
  const calm = (() => { const S = game(); run(S, 1); S.mx = { next: 1e9 }; run(S, 200); return { f: S.r.kos.f.food, p: S.mk.food.p }; })();
  const dry = food(false), wet = food(true);
  assert(dry.p > calm.p * 1.2, `${dry.p} ${calm.p}`); assert(dry.f < calm.f * .85); assert(wet.f > dry.f * 1.08);
});
test('контракт: дороже рынка при обвале, один раз, только на свои излишки', () => {
  const S = game(); force(S, 'harvest', 1.5); run(S, 2); const q = Sim.mkPrep(S, 'kos'); assert.equal(q.k, 'cont'); assert(Sim.cmd(S, 'kos', { t: 'mkprep' }).ok); assert(!Sim.cmd(S, 'kos', { t: 'mkprep' }).ok);
  const T = JSON.parse(JSON.stringify(S)); delete T.r.kos.mkc; for (const X of [S, T]) { X.r.kos.auto.food = 1; run(X, 250); }
  assert(S.r.kos.money > T.r.kos.money, `${S.r.kos.money} ${T.r.kos.money}`);
});
test('старое сохранение без прогноза играет дальше', () => { const S = game(); run(S, 40); delete S.mx; delete S.mkh; run(S, 80); assert(S.mx.next > S.day); assert(S.mkh.length >= 1); });
test('авто не продаёт купленное, а свои излишки сверх порога продаёт', () => {
  const S = game(); run(S, 1); const R = S.r.kos; R.money = 5000; R.fuel = 100;
  for (let i = 0; i < 20; i++) Sim.cmd(S, 'kos', { t: 'deal', g: 'fuel', n: 100 });
  run(S, 61); assert(R.fuel > 1800, `${R.fuel}`);
  R.food = 2000; delete R.hold.food; run(S, 121); assert(R.food < 600, `${R.food}`);
});
test('купить и сразу продать: убыток; скупка перед подорожанием не печатает деньги', () => {
  const S = game(); run(S, 1); const R = S.r.kos; R.money = 1000; R.auto.food = 0; let m = R.money;
  Sim.cmd(S, 'kos', { t: 'deal', g: 'food', n: 100 }); Sim.cmd(S, 'kos', { t: 'deal', g: 'food', n: -100 }); assert(R.money < m);
  for (const n of [1000, 5000, 20000]) {
    const A = game(); force(A, 'drought', 1.5); A.r.kos.money = 1000; A.r.kos.auto.food = 0; const B = JSON.parse(JSON.stringify(A));
    for (let i = 0; i < n / 100; i++) Sim.cmd(A, 'kos', { t: 'deal', g: 'food', n: 100 });
    for (const X of [A, B]) run(X, 200);
    let left = n; while (left > 0 && A.r.kos.food > 0) { Sim.cmd(A, 'kos', { t: 'deal', g: 'food', n: -100 }); left -= 100; }
    const gain = A.r.kos.money - B.r.kos.money; console.log(`  скупили ${n} еды перед засухой и продали: ${gain.toFixed(1)} млрд ₸`); assert(gain < 60);
  }
});
