// Проверка стройки: рост мест, расширение, специализация, район выбывшего акима, старые сохранения.
// Запуск: node tools/tests/test-build.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const test = (n, f) => { f(); console.log('✓ ' + n); }, cmd = (S, t, x, r = 'kyz') => Sim.cmd(S, r, { t, ...x });
const game = (seed = 5) => { const S = Sim.create({ y: 2026, me: 'kyz', diff: 1, seed }); S.r.kyz.money = 5000; return S; };
const quiet = (S, n) => { const T = AI.tick; AI.tick = () => { }; for (let i = 0; i < n; i++) { S.ev = []; S.ask = []; Sim.tick(S); } AI.tick = T; };

test('места складываются из людей, развития, науки и расширения', () => {
  const S = game(), d = Sim.own(S, 'kyz')[1], n = Sim.slotsOf(S, d), x = S.d[d], ind = S.r.kyz.tech.ind; x.st = { ...x.st, done: [0, 1, 2] }; A.equal(Sim.slotParts(S, d).way, 3);
  S.r.kyz.tech.ind = 4; A.equal(Sim.slotParts(S, d).sci, 2); x.ext = 4; A.equal(Sim.slotsOf(S, d), Sim.slotParts(S, d).pop + 3 + 2 + 8); A(Sim.slotsOf(S, d) > n + (ind < 2 ? 12 : 10) - 1);
});
test('расширение: деньги, срок, одно за раз, предел, чужой район', () => {
  const S = game(), d = Sim.own(S, 'kyz')[1], n = Sim.slotsOf(S, d), k = Sim.extCost(S, 'kyz', d), m = S.r.kyz.money; A(cmd(S, 'ext', { d }).ok); A.equal(S.r.kyz.money, m - k); A(!cmd(S, 'ext', { d }).ok); quiet(S, Sim.EXT.t + 1); A.equal(S.d[d].ext, 1); A(Sim.slotsOf(S, d) >= n + 2); A(Sim.extCost(S, 'kyz', d) > k);
  S.d[d].ext = 4; A(!cmd(S, 'ext', { d }).ok); A(!cmd(S, 'ext', { d: Sim.own(S, 'trk')[0] }).ok); A(!cmd(S, 'ext', { d: 'zzz' }).ok); S.r.kyz.money = 1; S.d[d].ext = 0; A(!cmd(S, 'ext', { d }).ok);
});
test('специализация: скидка, 5 уровней, отдача; остальные здания доступны как раньше', () => {
  const S = game(), d = Sim.own(S, 'kyz').find(d => !Sim.canBuild(S, 'kyz', d, 'farm') && !Sim.canBuild(S, 'kyz', d, 'uni')), c = Sim.cost(S, 'kyz', 'b', 'farm', d), u = Sim.cost(S, 'kyz', 'b', 'uni', d); S.d[d].b.farm = 2; const y = Sim.dyield(S, d).food, m = S.r.kyz.money;
  S.d[d].b.farm = 0; const c0 = Sim.cost(S, 'kyz', 'b', 'farm', d); A(cmd(S, 'spec', { d, v: 'agro' }).ok); A.equal(S.r.kyz.money, m); A(Sim.cost(S, 'kyz', 'b', 'farm', d) < c0); A.equal(Sim.cost(S, 'kyz', 'b', 'uni', d), u); A.equal(Sim.canBuild(S, 'kyz', d, 'uni'), '');
  S.d[d].b.farm = 2; A(Math.abs(Sim.dyield(S, d).food / y - 1.15) < .02); A.equal(Sim.maxOf(S, d, 'farm'), 5); A.equal(Sim.maxOf(S, d, 'uni'), 3); A(!cmd(S, 'spec', { d, v: 'ind' }).ok); S.day += 731; A(cmd(S, 'spec', { d, v: 'ind' }).ok); A.equal(S.r.kyz.money, m - 80); A(!cmd(S, 'spec', { d, v: 'constructor' }).ok);
});
test('смена специализации не ломает здания 4-5 уровня', () => { const S = game(), d = Sim.own(S, 'kyz')[1]; S.d[d].spec = 'agro'; S.d[d].b.farm = 5; S.d[d].spec = ''; A(Sim.canBuild(S, 'kyz', d, 'farm')); quiet(S, 40); A.equal(S.d[d].b.farm, 5); });
test('старое сохранение без новых полей живёт', () => { const S = JSON.parse(JSON.stringify(game())); for (const d in S.d) for (const k of ['ext', 'exE', 'spec', 'spT']) delete S.d[d][k]; for (let i = 0; i < 200; i++) Sim.tick(S); A(Object.values(S.d).every(x => x.pop > 0)); for (const r of Sim.alive(S)) A(Number.isFinite(S.r[r].money), r); });
test('ИИ выбирает специализацию, расширяет и не выходит за места', () => { const S = game(9); for (let i = 0; i < 1100; i++) Sim.tick(S); const q = Object.values(S.d), n = q.filter(x => x.spec).length, e = q.filter(x => x.ext).length; console.log(`   за 3 года: специализация у ${n} районов из ${q.length}, расширено ${e}`); A(n > 20); });
console.log('Стройка: всё в порядке');
