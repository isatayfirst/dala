// Проверка правил рынка: пороги, выпуск, расширение, налог, сделки между живыми игроками, защита от печати денег.
// Запуск: node tools/tests/test-market.js
const assert = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); Sim.init(require(at('src/data/map.json')));
const game = () => { const S = Sim.create({ y: 2026, hum: ['kyz', 'aty'], diff: 1, seed: 5 }); for (const r of ['kyz', 'aty']) S.r[r].money = 5000; return S; };
const co = (S, n) => S.co.find(c => c.n === n), eco = (S, r) => Sim.econ(S, r, Sim.tally(S)[r]);
const test = (n, f) => { f(); console.log('✓ ' + n); };

test('у каждого предприятия есть вид', () => { for (const c of game().co) assert(Sim.coKind(c).on, c.n); });
test('порог в чужой области падает с наукой: 60, 50, 40%, прибавки остаются на 60%', () => {
  const S = game(), R = S.r.kyz, all = (n, k) => [0, 1, 2, 3, 4, 5].map(l => { for (const t in R.tech) R.tech[t] = t === k || !k ? l : 0; return Sim.resNeed(S, 'kyz', co(S, n)); }).join();
  for (const [n, k] of [['Промысел Тенгиз', 'ind'], ['Меткомбинат Темиртау', 'ind'], ['Элеваторы Костаная', 'agro']]) assert.equal(all(n, k), '60,60,50,50,40,40', n);
  assert.equal(all('Столичный IT-хаб'), '60,60,60,60,60,60'); assert.equal(all('Нефть Сырдарьи'), '10,10,10,10,10,10');
});
test('своя область получает товар с 10%, чужая с 60% (без науки)', () => {
  const S = game(), q = co(S, 'Промысел Тенгиз'); S.r.kyz.tech.ind = 0;
  q.sh = { aty: 10, kyz: 50 }; q.free = 40; assert(Sim.coGet(S, 'aty', q) > 0); assert.equal(Sim.coGet(S, 'kyz', q), 0);
  const f0 = eco(S, 'kyz'); q.sh = { aty: 40, kyz: 60 }; q.free = 0; const f1 = eco(S, 'kyz');
  assert(f1.shr.fuel > f0.shr.fuel + 1); assert(f1.fuel > f0.fuel); assert(f1.co > f0.co, 'деньги остаются');
  assert(Math.abs(Sim.coGet(S, 'aty', q) / Sim.coGet(S, 'kyz', q) - 40 / 60) < 1e-9, 'хозяин получает по своей доле');
});
test('в войну чужое предприятие не даёт ничего', () => { const S = game(), q = co(S, 'Промысел Тенгиз'); q.sh = { kyz: 100 }; S.war[Sim.key('kyz', 'aty')] = 0; assert.equal(eco(S, 'kyz').shr.fuel, 0 + S.co.filter(c => S.d[c.d].o === 'kyz' && Sim.coKind(c).on === 'fuel').reduce((a, c) => a + Sim.coGet(S, 'kyz', c), 0)); });
test('расширение: растут деньги и выпуск, шаги дорожают, есть предел', () => {
  const S = game(), q = co(S, 'Нефть Сырдарьи'), i = Sim.coInc(S, q), o = Sim.coOut(S, q); let last = 0, n = 0; S.r.kyz.money = 1e6;
  while (true) { const k = Sim.growPrice(S, q); if (!Sim.cmd(S, 'kyz', { t: 'growco', c: q.id }).ok) break; assert(k > last); last = k; n++; }
  assert.equal(q.l, Sim.CO_MAX); assert.equal(n, 6); assert(Math.abs(Sim.coInc(S, q) / i - 2.5) < 1e-9 && Math.abs(Sim.coOut(S, q) / o - 2.5) < 1e-9);
});
test('налог растёт с числом предприятий', () => { assert.equal(Sim.coTax(3), 0); assert(Sim.coTax(10) < Sim.coTax(20)); assert(Sim.coTax(61) <= .45); });
test('купить и сразу продать: убыток, расширить и продать: тоже', () => {
  const S = game(), q = co(S, 'Нефть Сырдарьи'), m = S.r.kyz.money; S.r.kyz.m.share = .5;
  Sim.cmd(S, 'kyz', { t: 'buyco', c: q.id }); Sim.cmd(S, 'kyz', { t: 'sellco', c: q.id }); assert(S.r.kyz.money < m);
  q.sh = { kyz: 100 }; q.free = 0; const v = 10 * Sim.sellPrice(S, 'kyz', q), k = S.r.kyz.money; Sim.cmd(S, 'kyz', { t: 'growco', c: q.id }); assert(k - S.r.kyz.money > 10 * Sim.sellPrice(S, 'kyz', q) - v);
});
test('доля у живого игрока: предложение, своя цена, сделка', () => {
  const S = game(), q = co(S, 'Промысел Тенгиз'), a = S.r.kyz.money, b = S.r.aty.money, ask = () => Sim.cmd(S, 'kyz', { t: 'askco', c: q.id, b: 'aty', x: 1.2 });
  assert(ask().ok); assert(!ask().ok, 'второй раз то же нельзя'); assert.equal(S.r.kyz.money, a, 'до ответа деньги не уходят'); assert.equal(q.sh.aty, 60);
  let o = S.of[0]; assert(!Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, y: true }).ok, 'отвечает только владелец'); assert(!Sim.cmd(S, 'aty', { t: 'answer', id: o.id, y: false, p: 1e9 }).ok); assert(!Sim.cmd(S, 'aty', { t: 'answer', id: o.id, y: false, p: NaN }).ok); assert.equal(S.of.length, 1);
  assert(Sim.cmd(S, 'aty', { t: 'answer', id: o.id, y: false, p: 100 }).ok); o = S.of[0]; assert.equal(o.t, 'sell'); assert.equal(o.b, 'kyz');
  S.r.kyz.money = 5; assert(!Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, y: true }).ok); assert.equal(S.of.length, 1, 'не хватило денег: предложение остаётся'); S.r.kyz.money = a;
  assert(Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, y: true }).ok); assert.equal(S.r.kyz.money, a - 100); assert.equal(S.r.aty.money, b + 100); assert.equal(q.sh.kyz, 10); assert.equal(q.sh.aty, 50); assert.equal(S.of.length, 0);
});
test('отказ, срок полгода, доли всегда в сумме 100%', () => {
  const S = game(), q = co(S, 'Промысел Тенгиз'), ask = () => Sim.cmd(S, 'kyz', { t: 'askco', c: q.id, b: 'aty', x: 1.6 });
  ask(); Sim.cmd(S, 'aty', { t: 'answer', id: S.of[0].id, y: false }); assert.equal(S.of.length, 0); assert(!ask().ok, 'после отказа месяц ждём');
  S.day += 31; assert(ask().ok); assert.equal(S.of[0].e - S.day, 180); for (let i = 0; i < 181; i++) { S.ev = []; Sim.tick(S); } assert.equal(S.of.filter(Sim.isCoOffer).length, 0);
  ask(); Sim.setHuman(S, 'aty', false); assert.equal(S.of.filter(Sim.isCoOffer).length, 0, 'игрок ушёл: ответ «нет»');
  for (const c of S.co) assert.equal(c.free + Object.values(c.sh).reduce((x, y) => x + y, 0), 100, c.n);
});
