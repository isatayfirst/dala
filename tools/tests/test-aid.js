// Проверка помощи: подарок, долг, тайная помощь, бригады, просьбы с ответом «изменить», ИИ.
// Запуск: node tools/tests/test-aid.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const test = (n, f) => { f(); console.log('✓ ' + n); }, H = (S, r, x) => Sim.cmd(S, r, { t: 'hlp', ...x }), K = Sim.key;
const game = (hum = ['kyz', 'trk']) => { const S = Sim.create({ y: 2026, hum, diff: 1, seed: 5 }); for (const r in S.r) { S.r[r].money = 800; S.r[r].food = S.r[r].fuel = 400; } return S; };
const quiet = (S, n) => { const T = AI.tick; AI.tick = () => { }; for (let i = 0; i < n; i++) { S.ev = []; S.ask = []; Sim.tick(S); } AI.tick = T; };

test('подарок: уходит сразу, приходит через срок, есть предел', () => {
  const S = game(), m = Sim.helpMax(S, 'kyz', 'food'); A.equal(m, 100); A(!H(S, 'kyz', { k: 'send', b: 'trk', g: 'food', n: 101 }).ok); const r = Sim.rel(S, 'kyz', 'trk'); A(H(S, 'kyz', { k: 'send', b: 'trk', g: 'food', n: 100 }).ok); A.equal(S.r.kyz.food, 300); A(Sim.rel(S, 'kyz', 'trk') > r); A.equal(Sim.helpMax(S, 'kyz', 'food'), 0);
  A.equal(S.hlp[0].st, 0); quiet(S, 11); A.equal(S.hlp[0].st, 1); for (const n of [-5, 0, NaN, 1.5, '9']) A(!H(S, 'kyz', { k: 'send', b: 'trk', g: 'money', n }).ok); A(!H(S, 'kyz', { k: 'send', b: 'kyz', g: 'money', n: 5 }).ok); A(!H(S, 'kyz', { k: 'send', b: 'trk', g: 'happy', n: 5 }).ok);
});
test('долг: согласие, возврат частями, прощение и отказ', () => {
  const S = game(); A(H(S, 'kyz', { k: 'send', b: 'trk', g: 'money', n: 100, loan: 1 }).ok); A.equal(S.of.length, 1); A.equal(S.r.kyz.money, 800); const o = S.of[0]; A(Sim.cmd(S, 'trk', { t: 'answer', id: o.id, y: true }).ok); A.equal(S.r.kyz.money, 700); quiet(S, 75); A(S.hlp[0].rest < 110 && S.hlp[0].rest > 60, 'долг тает'); A(!H(S, 'trk', { k: 'forgive', id: S.hlp[0].id }).ok); A(H(S, 'trk', { k: 'refuse', id: S.hlp[0].id }).ok); A.equal(S.hlp[0].rest, 0);
});
test('просьба: принять, изменить, отклонить', () => {
  const S = game(); A(H(S, 'trk', { k: 'ask', b: 'kyz', g: 'fuel', n: 80 }).ok); let o = S.of[0]; A.equal(o.t, 'hreq'); A(Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, n: 40, loan: 1 }).ok); o = S.of[0]; A.equal(o.t, 'hoff'); A.equal(o.b, 'trk'); A.equal(o.n, 40); A(!Sim.cmd(S, 'kyz', { t: 'answer', id: o.id, y: true }).ok, 'за другого не ответишь'); A(Sim.cmd(S, 'trk', { t: 'answer', id: o.id, y: true }).ok); A.equal(S.r.kyz.fuel, 360); A.equal(S.of.length, 0);
  A(!H(S, 'trk', { k: 'ask', b: 'kyz', g: 'fuel', n: 8 }).ok, 'пауза между просьбами'); A(H(S, 'kyz', { k: 'ask', b: 'trk', g: 'food', n: 20 }).ok); A(Sim.cmd(S, 'trk', { t: 'answer', id: S.of[0].id, y: false }).ok); A.equal(S.of.length, 0);
});
test('тайную помощь видят только двое, раскрытие портит отношения', () => {
  const S = game(['kyz', 'trk', 'zhm']); S.war[K('trk', 'zhm')] = S.day; const r = Sim.rel(S, 'kyz', 'zhm'); A(H(S, 'kyz', { k: 'send', b: 'trk', g: 'money', n: 200, sec: 1 }).ok); A.equal(Sim.helpFor(S, 'zhm').length, 0); A.equal(Sim.helpFor(S, 'trk').length, 1); A.equal(Sim.rel(S, 'kyz', 'zhm'), r); A(!JSON.stringify(S.log).includes('помогает области'));
  let n = 0; while (S.hlp.length && S.hlp[0].sec && n++ < 40) { S.hlp[0].e = S.day + 999; if (!S.war[K('trk', 'zhm')]) S.war[K('trk', 'zhm')] = S.day; quiet(S, 30); } A.equal(S.hlp[0].sec, 0); A.equal(Sim.helpFor(S, 'zhm').length, 1);
});
test('бригады: центр не оголяют, служат другу и возвращаются', () => {
  const S = game(), d = Sim.own(S, 'kyz').find(d => d !== S.r.kyz.cap); for (let i = 0; i < 9; i++) S.u.push({ id: S.uid++, o: 'kyz', t: 'inf', d, s: 100, org: 100, xp: 0, path: [], p: 0, r: 0 }); const all = Sim.unitsOf(S, 'kyz').length, t = Sim.unitsOf(S, 'trk').length; A(!H(S, 'kyz', { k: 'send', b: 'trk', g: 'units', n: all }).ok); A(H(S, 'kyz', { k: 'send', b: 'trk', g: 'units', n: 2 }).ok); A.equal(Sim.unitsOf(S, 'kyz').length, all - 2); quiet(S, 11); A.equal(Sim.unitsOf(S, 'trk').length, t + 2);
  A(!Sim.cmd(S, 'trk', { t: 'disband', ids: S.u.filter(u => u.ho).map(u => u.id) }).ok); A(H(S, 'kyz', { k: 'back', id: S.hlp[0].id }).ok); A.equal(Sim.unitsOf(S, 'trk').length, t); A.equal(Sim.unitsOf(S, 'kyz').length, all); A(!S.u.some(u => u.ho));
  A(H(S, 'kyz', { k: 'send', b: 'trk', g: 'units', n: 1 }).ok); S.war[K('kyz', 'trk')] = S.day; quiet(S, 1); A.equal(S.hlp.length, 0, 'началась война: в пути развернулись');
});
test('врагу и против союзника не помогаем', () => { const S = game(); S.war[K('kyz', 'trk')] = S.day; A(!H(S, 'kyz', { k: 'send', b: 'trk', g: 'money', n: 10 }).ok); A(!H(S, 'kyz', { k: 'ask', b: 'trk', g: 'money', n: 10 }).ok); });
test('ИИ помогает сам, мир живёт 6 лет', () => { const S = Sim.create({ y: 2026, hum: [], diff: 1, seed: 3 }); const seen = new Set(); for (let i = 0; i < 2190; i++) { Sim.tick(S); for (const h of S.hlp || []) seen.add(h.id + (h.sec ? ' тайно' : '') + ' ' + h.g); } const l = [...seen]; console.log(`   помощи за 6 лет: ${l.length}, тайной ${l.filter(x => x.includes('тайно')).length}`); A(l.length > 0); for (const r of Sim.alive(S)) A(Number.isFinite(S.r[r].money + S.r[r].food + S.r[r].fuel)); });
console.log('Помощь: всё в порядке');
