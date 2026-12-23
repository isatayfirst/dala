// Проверка стартапов студентов: оплата, отказ, просрочка, потеря района, сохранение, старые партии.
// Запуск: node tools/test-startups.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '..', f);
globalThis.DATA = require(at('data.js')); const Sim = globalThis.Sim = require(at('sim.js')); globalThis.AI = require(at('ai.js')); Sim.init(require(at('map.json')));
const mk = () => { const S = Sim.create({ y: 2026, me: 'kyz', diff: 1, seed: 9 }), R = S.r.kyz; S.d[R.cap].b.uni = 2; while (!ask(S)) Sim.tick(S); R.money = 500; return S; };
const ask = S => (S.ask || []).find(a => a.k === 'start' && a.r === 'kyz'), say = (S, a, o, r = 'kyz') => Sim.cmd(S, r, { t: 'ask', id: a.id, o }).ok;
const test = (n, f) => { f(); console.log('✓ ' + n); };

test('без денег, чужой областью и с неверным ответом не оплатить', () => { const S = mk(), a = ask(S); S.r.kyz.money = a.c - 1; A(!say(S, a, 0)); A(!say(S, a, 2)); A(!say(S, a, 0, 'aty')); A(ask(S)); });
test('оплата: деньги ушли, итог через год, сохранение идёт так же', () => {
  const S = mk(), a = ask(S); A(say(S, a, 0)); A.equal(S.r.kyz.money, 500 - a.c); A.equal(S.r.kyz.su.run.length, 1);
  const T = JSON.parse(JSON.stringify(S)); for (let i = 0; i < 366; i++) { Sim.tick(S); Sim.tick(T); } A.equal(JSON.stringify(S), JSON.stringify(T)); A.equal(S.r.kyz.su.run.length, 0);
});
test('отказ не злит район', () => { const S = mk(), a = ask(S), l = S.d[a.d].loy; A(say(S, a, 1)); A.equal(S.d[a.d].loy, l); A(!ask(S)); });
test('без ответа идея пропадает и денег не берёт', () => { const S = mk(), a = ask(S); while (S.day < a.e) Sim.tick(S); A(!(S.ask || []).includes(a)); A(!(S.r.kyz.su.run || []).length); });
test('район потерян: стартап закрывается', () => { const S = mk(), a = ask(S); say(S, a, 0); S.d[a.d].o = 'trk'; for (let i = 0; i < 365; i++) Sim.tick(S); A(!S.r.kyz.su.run.length && !S.r.kyz.su.ok); });
test('старое сохранение без стартапов', () => { const S = mk(); delete S.r.kyz.su; delete S.ask; Sim.tick(S); });
test('удача поднимает добычу и товар по долям', () => {
  const S = mk(), f = ok => { S.r.kyz.su = { ok }; Sim.recompute(S); return Sim.econ(S, 'kyz', Sim.tally(S).kyz); }, a = f({}), b = f({ fuel: 1 }); A(b.fuel > a.fuel); A(Math.abs(b.shr.fuel / a.shr.fuel - 1.1) < 1e-9); A.equal(b.food, a.food);
});
