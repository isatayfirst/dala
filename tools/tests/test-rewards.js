// Проверка наград за ветки развития и предела союза.
// Запуск: node tools/tests/test-rewards.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const mk = (hum = ['kyz'], y = 2026) => Sim.create({ y, me: hum[0], hum, diff: 1, seed: 9 }), near = (a, b, e = 1e-9) => A(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const branch = (id, k) => Sim.focusList(id).filter(F => F.br === k).map(F => F.id), give = (S, id, k) => { S.r[id].foc.done.push(...branch(id, k)); Sim.recompute(S, id); };
// последний шаг проходим по-настоящему, через команду и время
const finish = (S, id, k) => { const l = branch(id, k), z = l.pop(), R = S.r[id]; R.foc.done.push(...l); A(!Sim.won(R, k)); A(Sim.cmd(S, id, { t: 'focus', f: z }).ok); R.foc.p = 9999; Sim.tick(S); A(Sim.won(R, k)); };
const test = (n, f) => { f(); console.log('✓ ' + n); };
const ally = (S, l) => { for (const b of l.slice(1)) Sim.deal(S, 'ally', l[0], b); };

test('хозяйство: ставка вдвое ниже', () => { const S = mk(), r = Sim.loanRate(S, 'kyz'); give(S, 'kyz', 'e'); near(Sim.loanRate(S, 'kyz'), r / 2); });
test('стройка: +1 сверх бонусов самих шагов', () => { const S = mk(), n = Sim.slots(S, 'kyz'); give(S, 'kyz', 'b'); A.equal(Sim.slots(S, 'kyz'), n + 3); });
test('наука: проект на 25% быстрее', () => { const run = w => { const S = mk(); S.r.kyz.vic.projOn = 1; if (w) S.r.kyz.foc.done.push('n7'); Sim.tick(S); return S.r.kyz.vic.proj / S.r.kyz.f.sci; }; near(run(0), 1); near(run(1), 1.25); });
test('армия: одна элитная бригада, на треть сильнее, второй не будет', () => {
  const S = mk(); finish(S, 'kyz', 'a'); const l = () => S.u.filter(u => u.o === 'kyz' && u.el); A.equal(l().length, 1); const u = { ...l()[0], s: 100, org: 100, xp: 0 }, v = { ...u, el: 0 };
  near(Sim.attack(S, [u], '131').a / Sim.attack(S, [v], '131').a, 4 / 3); for (let i = 0; i < 70; i++) Sim.tick(S); A.equal(l().length, 1); S.u = S.u.filter(u => !u.el); for (let i = 0; i < 70; i++) Sim.tick(S); A.equal(l().length, 0);
});
test('люди: недовольство растёт вдвое медленнее, спадает как прежде', () => {
  const S = mk(); for (let i = 0; i < 40; i++) Sim.tick(S); let n = 0; const ds = Sim.own(S, 'kyz').filter(d => d !== S.r.kyz.cap), a = ds.map(d => Sim.mood(S, d).v); S.r.kyz.foc.done.push('s7'); ds.forEach((d, i) => { const v = Sim.mood(S, d).v; if (a[i] > 0) n++; near(v, a[i] > 0 ? a[i] / 2 : a[i]); }); A(n);
});
test('свой путь: у каждой области есть здание и настоящий район', () => { for (const id of Object.getOwnPropertyNames(DATA.regions)) { A(DATA.special[id], id); for (const q of DATA.special[id]) { A(Sim.D0[q.at], id); if (!/^d/.test(id)) A.equal(Sim.D0[q.at].r, id); for (const k in q.m) A(DATA.modNames[k], k); } } });
test('свой путь: здание встаёт само, прибавка уходит с районом', () => {
  const S = mk(['pav']), sp = id => Sim.specials(S, id).length; S.r.pav.foc.done.push(...branch('pav', 'own').slice(0, 7)); A(!Sim.won(S.r.pav, 'own')); S.r.pav.foc.done.push('v3'); Sim.recompute(S); const e = S.r.pav.m.energy; for (let i = 0; i < 31; i++) Sim.tick(S);
  A.deepEqual(S.d['93'].sp, [['pav', 0]]); near(S.r.pav.m.energy - e, .25); const k = S.r.kar.m.energy || 0; S.d['93'].o = 'kar'; Sim.tick(S); A.equal(sp('pav'), 0); near(S.r.pav.m.energy, e); near(S.r.kar.m.energy - k, .25);
});
test('Кызылорда выбирает одно из двух', () => {
  const S = mk(); finish(S, 'kyz', 'own'); S.r.kyz.foc.done.push('u5', 'v3'); for (let i = 0; i < 31; i++) Sim.tick(S); const L = S.ask.filter(a => a.k === 'spec'); A.equal(L.length, 1); A(!Sim.cmd(S, 'kyz', { t: 'ask', id: L[0].id, o: 2 }).ok); A(Sim.cmd(S, 'kyz', { t: 'ask', id: L[0].id, o: 1 }).ok);
  A.deepEqual(S.d['128'].sp, [['kyz', 1]]); for (let i = 0; i < 31; i++) Sim.tick(S); A(!S.ask.some(a => a.k === 'spec')); A.equal(Sim.specials(S, 'kyz').length, 1);
});
test('без ответа и у ИИ здание выбирается само', () => { const S = mk(); give(S, 'kyz', 'own'); for (let i = 0; i < 215; i++) Sim.tick(S); A.equal(Sim.specials(S, 'kyz').length, 1); const T = mk(['aty']); give(T, 'kyz', 'own'); for (let i = 0; i < 31; i++) Sim.tick(T); A.equal(Sim.specials(T, 'kyz').length, 1); });
test('новая область не получает вторую элитную бригаду', () => { const S = mk(); finish(S, 'kyz', 'a'); const n = Sim.secede(S, ['128'], 'free'); for (let i = 0; i < 31; i++) Sim.tick(S); A(Sim.won(S.r[n], 'a')); A.equal(S.u.filter(u => u.o === n && u.el).length, 0); });

const H = ['kyz', 'aty', 'man', 'akt', 'zko', 'trk'], offer = (S, a, b) => { S.r[a].infl = 200; return Sim.cmd(S, a, { t: 'dip', k: 'ally', b }); }, yes = (S, b) => { const o = S.of.find(o => o.b === b && o.t === 'ally'); return Sim.cmd(S, b, { t: 'answer', id: o.id, y: true }); };
test('живые игроки: четвёртого в союз не взять', () => {
  const S = mk(H); ally(S, H.slice(0, 2)); A(offer(S, 'kyz', 'man').ok); A(offer(S, 'kyz', 'akt').ok); A(yes(S, 'man').ok); const r = yes(S, 'akt'); A(!r.ok && /предел 3/.test(r.m)); A.equal(Sim.blocOf(S, 'kyz').length, 3); A(!offer(S, 'kyz', 'zko').ok); A(!offer(S, 'kyz', 'man').ok);
});
test('с пройденной веткой «Соседи» пять, шестого не взять', () => {
  const S = mk(H); ally(S, H.slice(0, 3)); S.r.man.foc.done.push('d7'); for (const b of ['akt', 'zko']) { A(offer(S, 'kyz', b).ok); A(yes(S, b).ok); } A.equal(Sim.blocOf(S, 'kyz').length, 5); A(!offer(S, 'kyz', 'trk').ok); Sim.cmd(S, 'man', { t: 'dip', k: 'leave', b: 'kyz' }); A.equal(Sim.blocOf(S, 'kyz').length, 4); A(!offer(S, 'kyz', 'trk').ok);
});
test('вассал не помещается сверх предела, решение остаётся за игроком', () => {
  const S = mk(['kyz']); ally(S, ['kyz', 'aty', 'man']); S.of.push({ id: S.oid++, t: 'fall', a: 'trk', b: 'kyz', e: 9999 }); S.r.trk.out = 'kyz'; const id = S.of[S.of.length - 1].id;
  A(!Sim.cmd(S, 'kyz', { t: 'answer', id, y: false }).ok); A(S.of.some(o => o.id === id)); S.r.kyz.foc.done.push('d7'); A(Sim.cmd(S, 'kyz', { t: 'answer', id, y: false }).ok); A.equal(Sim.blocOf(S, 'kyz').length, 4);
});
test('партии ИИ: союзы в пределах, сохранение идёт так же', () => {
  for (const seed of [3, 4]) { const S = Sim.create({ y: 2026, me: null, hum: [], diff: 2, seed }); let T, big = 0; for (let i = 0; i < 6000; i++) { Sim.tick(S); if (T) Sim.tick(T); if (i === 5000) T = JSON.parse(JSON.stringify(S)); for (const b of Object.values(S.bloc)) { big = Math.max(big, b.m.length); A(b.m.length <= 5); } }
    A.equal(JSON.stringify(S), JSON.stringify(T)); console.log(`  seed ${seed}: наибольший союз ${big}, элитных ${S.u.filter(u => u.el).length}, особых зданий ${Object.values(S.d).filter(d => d.sp).length}, областей ${Sim.alive(S).length}`); }
});
