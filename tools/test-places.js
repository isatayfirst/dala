// Проверка мест в районе: место занимает вид здания, а не его уровень.
// Запуск: node tools/test-places.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '..', f);
globalThis.DATA = require(at('data.js')); const Sim = globalThis.Sim = require(at('sim.js')); globalThis.AI = require(at('ai.js')); Sim.init(require(at('map.json')));
const test = (n, f) => { f(); console.log('✓ ' + n); }, build = (S, d, b) => Sim.cmd(S, 'kyz', { t: 'build', d, b });
// небольшой район на 7 мест, все заняты разными зданиями 1-го уровня; рудника среди них нет
const mk = () => { const S = Sim.create({ y: 2026, me: 'kyz', diff: 1, seed: 9 }), d = Sim.own(S, 'kyz').find(d => Sim.slotsOf(S, d) === 7); A(d); S.r.kyz.money = 1e5; S.r.kyz.q = []; S.r.kyz.tech.energy = 1; S.d[d].b = { aqua: 1, tec: 1, fact: 1, home: 1, uni: 1, road: 1, base: 1 }; Sim.recompute(S); return [S, d]; };

test('в заполненном районе всё повышается до предела', () => {
  const [S, d] = mk(); A.equal(Sim.used(S, d), 7);
  for (const b of ['uni', 'home', 'fact']) { A(build(S, d, b).ok); A(build(S, d, b).ok); A(!build(S, d, b).ok); }
  for (let i = 0; i < 900 && S.r.kyz.q.length; i++) { S.war = {}; S.ev = []; S.r.kyz.money = 1e5; Sim.tick(S); }
  A.equal(S.d[d].b.uni, 3); A.equal(S.d[d].b.home, 3); A.equal(S.d[d].b.fact, 3); A.equal(Sim.used(S, d), 7);
});
test('новое здание в заполненный район не ставится', () => { const [S, d] = mk(); A.match(Sim.canBuild(S, 'kyz', d, 'green'), /Нет места/); A(!build(S, d, 'green').ok); });
test('очередь держит место за новым зданием, но не за его уровнями', () => {
  const [S, d] = mk(); delete S.d[d].b.uni; delete S.d[d].b.base; A(build(S, d, 'uni').ok); A(build(S, d, 'uni').ok); A(build(S, d, 'green').ok); A(!build(S, d, 'base').ok); A(build(S, d, 'green').ok);
});
test('разрушенное до нуля здание место освобождает', () => { const [S, d] = mk(); S.d[d].b.tec = 0; A.equal(Sim.used(S, d), 6); A.equal(Sim.canBuild(S, 'kyz', d, 'green'), ''); });
