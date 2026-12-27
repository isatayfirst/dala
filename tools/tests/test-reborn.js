// Проверка перерождения: выбывший игрок становится акимом района внутри чужой области.
// Запуск: node tools/tests/test-reborn.js   (одна длинная партия с другим зерном: node tools/tests/test-reborn.js 7)
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const L0 = Sim.LOW, one = +process.argv[2] || 0, test = (n, f) => { if (one && !/^хозяева-ИИ/.test(n)) return; f(); console.log('✓ ' + n); }, cmd = (S, r, t, x) => Sim.cmd(S, r, { t, ...x }), key = Sim.key;
// kyz разбита, хозяин её земель — host
function fallen(hum = ['kyz'], host = 'trk', seed = 9) {
  const S = Sim.create({ y: 2026, me: hum[0], hum, diff: 1, seed }), R = S.r.kyz; R.akim = 'Тест';
  Sim.setHuman(S, host, true); const human = hum.includes(host); S.war[key('kyz', host)] = 0; R.v0 = 1e9; Object.assign(S.r[host], { v0: 1e9 });
  S.d[R.cap].o = host; S.d[R.cap].pre = 'kyz'; if (!human) Sim.setHuman(S, host, false);
  // последние районы сдаются через обычную капитуляцию
  S.of.push({ id: S.oid++, t: 'fall', a: 'kyz', b: host, e: 9999 }); if (!human) S.hum.push(host); A(cmd(S, host, 'answer', { id: S.of[S.of.length - 1].id, y: true }).ok); if (!human) S.hum = S.hum.filter(x => x !== host);
  A(!R.alive); return S;
}
const days = (S, n) => { for (let i = 0; i < n; i++) { S.ev = []; S.war = {}; Sim.tick(S); } };
function low(S, d = '128') { S.day = Sim.lowDay(S, 'kyz'); const r = cmd(S, 'kyz', 'lowpick', { d }); A(r.ok, r.m); return S.r.kyz.low; }
const ready = L => { L.sup = 90; L.days = 1095; };

test('полгода только наблюдаем, потом выбираем бывший район', () => {
  const S = fallen(); A.equal(Sim.lowDay(S, 'kyz') - S.r.kyz.diedAt, 182); A(!cmd(S, 'kyz', 'lowpick', { d: '128' }).ok); A(!cmd(S, 'kyz', 'build', { d: '128', b: 'home' }).ok);
  days(S, 182); const l = Sim.lowList(S, 'kyz'); A(l.length && l.every(d => S.r.kyz.land.includes(d))); A(!cmd(S, 'kyz', 'lowpick', { d: '1' }).ok || l.includes('1')); A(!cmd(S, 'kyz', 'lowpick', { d: 'constructor' }).ok); A(!cmd(S, 'kyz', 'lowpick', { d: S.r.trk.cap }).ok);
  A(cmd(S, 'kyz', 'lowpick', { d: l[0] }).ok); A.equal(S.d[l[0]].o, 'trk'); A.equal(Sim.lowAt(S, l[0]), 'kyz'); A.equal(Sim.dakim(S, l[0]), 'Тест'); A(!cmd(S, 'kyz', 'lowpick', { d: l[1] }).ok);
});
test('бюджет: половина налогов района, хозяин теряет столько же', () => {
  const S = fallen(); S.day = 200; const f = Sim.dyield(S, '131').money, t = Sim.tally(S).trk.base; low(S, '131'); A(Math.abs(Sim.dyield(S, '131').money - f / 2) < 1e-9); A(Sim.tally(S).trk.base < t); A(Math.abs(Sim.lowInc(S, 'kyz') - Math.max(L0.min, f / 2)) < 1e-9);
});
test('стройка поднимает поддержку, забота хозяина тормозит', () => {
  const run = care => { const S = fallen(), L = low(S); L.money = 500; L.care = care; A(cmd(S, 'kyz', 'lowbuild', { b: 'home' }).ok); A(!cmd(S, 'kyz', 'lowbuild', { b: 'aqua' }).ok); A(L.money < 500); const b = S.d['128'].b.home || 0; S.r.trk.ai = { aggr: 1, biz: 0, dip: 0, sci: 0 }; days(S, 51); A.equal(S.d['128'].b.home, b + 1); return L.sup; };
  A(run(0) > run(80) + 3); { const S = fallen(), L = low(S), n = Sim.lowCost(S, 'kyz', 'fix'), u = Sim.used(S, '128'); L.money = 100; A(cmd(S, 'kyz', 'lowbuild', { b: 'fix' }).ok); S.d['128'].o = L.h; const s = L.sup; days(S, 61); A(L.sup > s + 3); A(Sim.lowCost(S, 'kyz', 'fix') > n); A(Sim.used(S, '128') <= u + 1); } const S = fallen(), L = low(S); A(!cmd(S, 'kyz', 'lowbuild', { b: 'constructor' }).ok); L.money = 0; A(!cmd(S, 'kyz', 'lowbuild', { b: 'home' }).ok);
});
test('просить можно с поддержкой выше 70% и через три года', () => {
  const S = fallen(), L = low(S); A(!cmd(S, 'kyz', 'lowask').ok); L.sup = 90; A(!cmd(S, 'kyz', 'lowask').ok); L.days = 1095; L.sup = 70; A(!cmd(S, 'kyz', 'lowask').ok); A(!cmd(S, 'kyz', 'lowrise').ok); L.sup = 71; A(cmd(S, 'kyz', 'lowask').ok);
});
test('хозяин-игрок отпускает: область, год перемирия, три бригады, игрок пересел', () => {
  const S = fallen(['kyz', 'trk']), L = low(S); ready(L); A(cmd(S, 'kyz', 'lowask').ok); const o = S.of.find(o => o.t === 'indep'); A.equal(o.b, 'trk'); A(!cmd(S, 'kyz', 'lowask').ok); const r = cmd(S, 'trk', 'answer', { id: o.id, y: true }); A(r.ok && !r.region);
  A.equal(Sim.seat(S, 'kyz'), 'd128'); A(Sim.isHum(S, 'd128') && !Sim.isHum(S, 'kyz')); const B = S.r.d128; A.equal(B.akim, 'Тест'); A(S.u.filter(u => u.o === 'd128').length >= 3); A(Sim.truce(S, 'd128', 'trk')); A(!Sim.unknown(S, 'd128')); A(!S.d['128'].ak); A.equal(S.of.length, 0);
  days(S, 364); A(Sim.truce(S, 'd128', 'trk')); days(S, 2); A(!Sim.truce(S, 'd128', 'trk'));
});
test('условия: дань пять лет, война её прекращает', () => {
  const S = fallen(['kyz', 'trk']), L = low(S); ready(L); cmd(S, 'kyz', 'lowask'); let o = S.of.find(o => o.t === 'indep'); A(!cmd(S, 'trk', 'answer', { id: o.id, y: false, k: 90 }).ok); A(cmd(S, 'trk', 'answer', { id: o.id, y: false, k: 20 }).ok); o = S.of.find(o => o.t === 'terms'); A.equal(o.k, 20);
  days(S, 3); A(S.of.includes(o) || S.of.some(q => q.id === o.id)); const r = cmd(S, 'kyz', 'answer', { id: o.id, y: true }); A.equal(r.region, 'd128'); days(S, 2); const f = S.r.d128.f; A(Math.abs(f.out['Дань за свободу'] - .2 * f.in['Налоги и бюджет']) < 1e-9); A(S.r.trk.f.in['Дань за свободу'] > 0);
  S.war[key('d128', 'trk')] = S.day; Sim.tick(S); A(!S.r.d128.f.out['Дань за свободу']);
});
test('отказ, молчание и восстание', () => {
  const S = fallen(['kyz', 'trk']), L = low(S); ready(L); cmd(S, 'kyz', 'lowask'); A(!cmd(S, 'kyz', 'lowrise').ok); cmd(S, 'trk', 'answer', { id: S.of[0].id, y: false }); A(!cmd(S, 'kyz', 'lowask').ok); L.nx = S.day; A(cmd(S, 'kyz', 'lowask').ok); days(S, 182); A.equal(S.of.filter(o => o.t !== 'nbr').length, 0); A(!L.req && L.no !== undefined, 'молчание — отказ');
  L.sup = 90; const r = cmd(S, 'kyz', 'lowrise'); A.equal(r.region, 'd128'); A(Sim.unknown(S, 'd128')); A(!Sim.war(S, 'd128', 'trk') && Sim.truce(S, 'd128', 'trk'));
});
test('после свободы: месть усиливает в войне, мир помогает торговле', () => {
  for (const [o, k, m] of [[0, 'rev', 'att'], [1, 'peace', 'trade']]) {
    const S = fallen(['kyz', 'trk']), L = low(S); ready(L); L.no = S.day; A.equal(cmd(S, 'kyz', 'lowrise').region, 'd128'); const a = S.ask.find(a => a.k === 'fate'), v = S.r.d128.m[m] || 0; A(cmd(S, 'd128', 'ask', { id: a.id, o }).ok); A.equal(S.r.d128.fate, k); const p = S.r.d128.m[m] || 0; A.equal(p > v, k === 'peace');
    S.war[key('d128', 'trk')] = S.day; Sim.tick(S); A.equal(S.r.d128.m[m] - v > .15, k === 'rev'); }
});
test('хозяин снимает акима: стаж остаётся, тот же район закрыт', () => {
  const S = fallen(['kyz', 'trk']), L = low(S); L.days = 500; L.sup = 60; L.money = 100; S.r.trk.infl = 10; A(!cmd(S, 'trk', 'fire', { b: 'kyz' }).ok); S.r.trk.infl = 100; A(!cmd(S, 'aty', 'fire', { b: 'kyz' }).ok); A(cmd(S, 'trk', 'fire', { b: 'kyz' }).ok);
  A(!S.r.kyz.low && !S.d['128'].ak); A(!cmd(S, 'kyz', 'lowpick', { d: '129' }).ok); S.day += 90; A(!Sim.lowList(S, 'kyz').includes('128')); A(cmd(S, 'kyz', 'lowpick', { d: '129' }).ok); A.equal(S.r.kyz.low.days, 500); A.equal(S.r.kyz.low.sup, 38); S.r.trk.infl = 100; A(!cmd(S, 'trk', 'fire', { b: 'kyz' }).ok, 'не чаще раза в три года');
});
test('задобрить: минус поддержка, плюс забота, раз в полгода', () => { const S = fallen(['kyz', 'trk']), L = low(S); L.sup = 50; S.r.trk.money = 100; A(cmd(S, 'trk', 'calm', { b: 'kyz' }).ok); A.equal(L.sup, 44); A.equal(L.care, 30); A.equal(S.r.trk.money, 60); A(!cmd(S, 'trk', 'calm', { b: 'kyz' }).ok); });
test('тайная помощь: видят двое, хозяин может раскрыть', () => {
  const S = fallen(['kyz', 'trk', 'aty']), L = low(S), n = L.money, l = S.log.length; S.r.aty.money = 200; A(!cmd(S, 'trk', 'secret', { b: 'kyz' }).ok); A(cmd(S, 'aty', 'secret', { b: 'kyz' }).ok); A.equal(L.money, n + 40); A.equal(S.log.length, l, 'в ленту не пишем'); A.equal(Sim.secFor(S, 'trk').length, 0); A.equal(Sim.secFor(S, 'aty').length, 1); A.equal(Sim.secFor(S, 'kyz').length, 1); A(!cmd(S, 'aty', 'secret', { b: 'kyz' }).ok);
  const v = Sim.rel(S, 'aty', 'trk'); for (let i = 0; S.sec.length && i < 50; i++) { S.r.trk.infl = 100; S.r.trk.cd = {}; cmd(S, 'trk', 'probe', { b: 'kyz' }); } A.equal(S.sec.length, 0); A(Sim.rel(S, 'aty', 'trk') < v); A.equal(L.money, n);
});
test('район сменил хозяина: аким остаётся, просьба сгорает', () => { const S = fallen(['kyz', 'trk']), L = low(S); ready(L); cmd(S, 'kyz', 'lowask'); S.d['128'].o = 'akt'; Sim.tick(S); A.equal(L.h, 'akt'); A(!L.req); A.equal(S.of.length, 0); A.equal(Sim.lowAt(S, '128'), 'kyz'); });
test('хозяин сам даёт независимость через «Решения»', () => { const S = fallen(['kyz', 'trk']); low(S); S.r.trk.infl = 200; A(!cmd(S, 'trk', 'free', { d: '128', lead: 1 }).ok); A(!cmd(S, 'trk', 'capital', { d: '128' }).ok); A(cmd(S, 'trk', 'free', { d: '128', lead: 0 }).ok); A.equal(Sim.seat(S, 'kyz'), 'd128'); A(Sim.isHum(S, 'd128')); });
test('область из одного района пала и поднялась второй раз на том же месте', () => {
  const S = fallen(['kyz', 'trk']); ready(low(S)); S.r.kyz.low.no = 0; cmd(S, 'kyz', 'lowrise'); const R = S.r.d128; S.of.push({ id: S.oid++, t: 'fall', a: 'd128', b: 'trk', e: 9999 }); cmd(S, 'trk', 'answer', { id: S.of[0].id, y: true }); A(!R.alive); S.day += 182; A.deepEqual(Sim.lowList(S, 'd128'), ['128']); A(cmd(S, 'd128', 'lowpick', { d: '128' }).ok); ready(R.low); R.low.no = 0; A.equal(cmd(S, 'd128', 'lowrise').region, 'd128'); A(S.r.d128.alive && S.r.d128 !== R); A.equal(S.hum.filter(x => x === 'd128').length, 1); A.equal(Sim.seat(S, 'd128'), 'd128');
});
test('игрок отошёл: просьба ждёт, после возвращения он на месте', () => { const S = fallen(['kyz', 'trk']), L = low(S); ready(L); cmd(S, 'kyz', 'lowask'); Sim.setHuman(S, 'kyz', false); cmd(S, 'trk', 'answer', { id: S.of[0].id, y: true }); const to = Sim.seat(S, 'kyz'); A.equal(to, 'd128'); A(!Sim.isHum(S, to)); Sim.setHuman(S, to, true); A(Sim.isHum(S, to)); });
test('старое сохранение без новых полей', () => { const S = fallen(); delete S.r.kyz.land; delete S.r.kyz.pals; S.day = 400; A(Sim.lowList(S, 'kyz').length); low(S); days(S, 60); });
test('хозяева-ИИ: бот-аким получает ответ, мир не ломается, повтор совпадает', () => {
  const play = seed => { const S = fallen(['kyz'], 'trk', seed); let me = 'kyz', first = 0; for (let i = 0; i < 365 * 9; i++) { Sim.tick(S); S.ev = []; me = Sim.seat(S, me); const R = S.r[me], go = (t, x) => cmd(S, me, t, x); if (R.alive) { first = first || S.day; if (S.day > first + 60) break; continue; }
    if (!R.low) { if (S.day >= Sim.lowDay(S, me)) { const l = Sim.lowList(S, me); if (l[0]) go('lowpick', { d: l[0] }); } continue; }
    const b = ['home', 'aqua', 'road', 'fact', 'farm', 'uni', 'fix'].find(b => !Sim.lowWhy(S, me, b)); if (b) go('lowbuild', { b }); if (i % 10 === 0) { const o = S.of.find(o => o.b === me); if (o) go('answer', { id: o.id, y: true }); else if (!Sim.lowAskWhy(S, me)) go('lowask'); else if (!Sim.lowRiseWhy(S, me)) go('lowrise'); } } A(JSON.stringify(S).indexOf('null,"sup"') < 0); return [S, first]; };
  for (const s of one ? [one] : [1, 2]) { const [S, y] = play(s); console.log(`  seed ${s}: хозяин ${Sim.hostKind(S, 'trk')}, свобода через ${y ? (y / 365).toFixed(1) + ' лет' : '— не вышло за 9 лет'}, ${S.r[Sim.seat(S, 'kyz')].rose !== undefined ? 'восстание' : 'мирно'}`); if (s === 1) A.equal(JSON.stringify(S), JSON.stringify(play(s)[0])); }
});
