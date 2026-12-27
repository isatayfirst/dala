// Проверка сдержек для богатых: изъятие в центр, субвенции, содержание большого города.
// Запуск: node tools/tests/test-budget.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); Sim.init(require(at('src/data/map.json')));
const game = (y = 2026) => { const S = Sim.create({ y, hum: ['alm'], diff: 1, seed: 5 }); Sim.tick(S); Sim.tick(S); return S; }, eco = (S, r) => Sim.econ(S, r, Sim.tally(S)[r]), city = S => eco(S, 'alm').out['Большой город'];
const test = (n, f) => { f(); console.log('✓ ' + n); };

test('центр раздаёт ровно столько, сколько собрал', () => { for (const s of DATA.scenarios) { const S = game(s.y); A(Math.abs(Object.values(S.aid).reduce((a, b) => a + b, 0)) < 1e-9, s.y); } });
test('богатые отдают, бедные получают, изъятие не больше пятой части налогов', () => {
  for (const s of DATA.scenarios) { const S = game(s.y); A(S.aid.alm < 0 && S.aid.aty < 0 && S.aid.trk > 0 && S.aid.kyz > 0, s.y); for (const r in S.aid) A(-S.aid[r] < S.r[r].f.in['Налоги и бюджет'] * .2, r); }
});
test('с воюющих не берут и им не платят', () => { const S = game(); S.war[Sim.key('alm', 'zhm')] = 0; Sim.tick(S); A(!S.aid.alm && !S.aid.zhm && S.aid.aty < 0); });
test('траты на большой город растут с населением, дороги их снижают', () => {
  const S = game(), d = S.d['2'], k = city(S); A(k > 0); d.pop *= 1.2; const up = city(S); A(up > k * 1.2); d.b.road = 0; const a = city(S); d.b.road = 3; A(Math.abs(city(S) / a - .7) < 1e-9); d.pop = 900; A(!city(S)); A(!eco(S, 'alm').ec['Большой город']);
});
test('городов меньше миллиона это не касается', () => { const S = game(); for (const r of ['kyz', 'kar', 'pav', 'aty']) A(!eco(S, r).out['Большой город'], r); });
test('старое сохранение без новых полей идёт дальше', () => { const S = JSON.parse(JSON.stringify(game())); delete S.aid; for (const r in S.r) S.r[r].f = {}; for (let i = 0; i < 30; i++) Sim.tick(S); for (const r in S.r) A(Number.isFinite(S.r[r].money), r); });
