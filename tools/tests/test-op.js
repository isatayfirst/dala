// Проверка сбора бригад и операций: сбор по видам, охрана взятых районов, обманка, время удара, подкрепление, что видит разведка.
// Запуск: node tools/tests/test-op.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const test = (n, f) => { f(); console.log('✓ ' + n); }, cmd = (S, r, t, x) => Sim.cmd(S, r, { t, ...x }), key = Sim.key;
const game = (hum = ['alm'], x = {}) => { const S = Sim.create({ y: 2026, hum, diff: 1, seed: 5, ...x }); for (const r in S.r) S.r[r].infl = 200; return S; };
const quiet = (S, n, f) => { const T = AI.tick; AI.tick = () => { }; for (let i = 0; i < n; i++) { S.ev = []; S.ask = []; Sim.tick(S); if (f && f(i)) break; } AI.tick = T; };
const put = (S, o, t, d, n) => Array.from({ length: n }, () => { const u = { id: S.uid++, o, t, d, s: 100, org: 100, xp: 0, path: [], p: 0, r: 0 }; S.u.push(u); return u; });
const clean = S => { S.u = S.u.filter(u => !['alm', 'zht'].includes(u.o)); S.r.alm.gen = 'man'; }, fight = S => { S.war[key('alm', 'zht')] = S.day; for (const r of ['alm', 'zht']) S.r[r].v0 = Sim.regVal(S, r); };
const arr = S => Sim.arrows(S, 'alm'), ids = l => l.map(u => u.id), hot = S => Object.keys(S.d).filter(d => S.d[d].o === 'zht' && Sim.M.nb[d].some(n => S.d[n].o === 'alm')), base = (S, t) => Sim.M.nb[t].find(n => S.d[n].o === 'alm');
// три бригады у границы, две стрелы в разные районы
const duo = (x = {}, y = {}, hum) => { const S = game(hum); clean(S); fight(S); const [p, q] = hot(S), a = put(S, 'alm', 'arm', base(S, p), 4), b = put(S, 'alm', 'inf', base(S, q), 4), r = cmd(S, 'alm', 'go', { k: 'op', arr: [{ ids: ids(a), path: [base(S, p), p], ...x }, { ids: ids(b), path: [base(S, q), q], ...y }] }); return { S, p, q, a, b, r }; };

test('сбор: зовём только танки, они приходят к границе и ждут', () => {
  const S = game(); clean(S); put(S, 'alm', 'inf', S.r.alm.cap, 4); put(S, 'alm', 'arm', S.r.alm.cap, 5); const P = Sim.musterPlan(S, 'alm', 'zht', { arm: 3 }); A.equal(P.L.length, 3); A(P.L.every(q => q.t === 'arm') && P.days >= 1);
  const r = cmd(S, 'alm', 'mu', { k: 'new', b: 'zht', n: { arm: 3 } }); A(r.ok, r.m); A.equal(Sim.freeUnits(S, 'alm').length, 6); quiet(S, P.days + 3); const m = Sim.musters(S, 'alm')[0], us = Sim.musterIds(S, 'alm', m), E = Sim.edge(S, 'alm', 'zht'); A(m.ok); A(us.length === 3 && us.every(u => E.includes(u.d) && u.t === 'arm')); quiet(S, 30); A(us.every(u => u.d === m.at[u.id]));
  A(cmd(S, 'alm', 'mu', { k: 'new', b: 'zht', n: { inf: 2 } }).ok); A.equal(Sim.musters(S, 'alm').length, 1, 'второй зов пополняет тот же сбор'); A.equal(Sim.musterIds(S, 'alm', m).length, 5); A(cmd(S, 'alm', 'mu', { k: 'drop', id: m.id }).ok); A.equal(Sim.freeUnits(S, 'alm').length, 9); quiet(S, 1); A(!Sim.musters(S, 'alm').length);
});
test('место сбора можно выбрать самому, плохие приказы не проходят', () => {
  const S = game(); clean(S); put(S, 'alm', 'inf', S.r.alm.cap, 4); const E = Sim.edge(S, 'alm', 'zht'), d = E[E.length - 1]; A(Sim.musterPlan(S, 'alm', 'zht', { inf: 4 }, [d]).L.every(q => q.d === d)); for (const x of [{ b: 'alm', n: { inf: 1 } }, { b: 'zht', n: { constructor: 1 } }, { b: 'zht', n: { inf: -1 } }, { b: 'zht', n: {} }, { b: 'zht' }, { b: 'zht', n: { arm: 2 } }, { b: 'man', n: { inf: 1 } }, { b: 'zht', n: { inf: 1 }, at: [1] }]) A(!cmd(S, 'alm', 'mu', { k: 'new', ...x }).ok, JSON.stringify(x));
  fight(S); const t = hot(S)[0], g = x => cmd(S, 'alm', 'go', { k: 'op', arr: x }), l = ids(Sim.unitsOf(S, 'alm')), q = { ids: l.slice(0, 2), path: [base(S, t), t] }; for (const x of [[], [null], [{ ...q, keep: 3 }], [{ ...q, dl: 99 }], [{ ...q, fn: 2 }], [{ ...q, fd: 7 }], [q, { ...q }], Array(10).fill(q)]) A(!g(x).ok, JSON.stringify(x)); A(!arr(S).length, 'плохая операция не начинается наполовину');
});
test('в каждом взятом районе остаётся охрана, остальные идут дальше', () => {
  const S = game(); clean(S); fight(S); const T = Sim.own(S, 'zht').map(t => Sim.aimPath(S, 'alm', [], t, 'fast')).filter(p => p && p.length >= 4).sort((a, b) => a.length - b.length)[0], us = put(S, 'alm', 'arm', T[0], 6); us.push(...put(S, 'alm', 'inf', T[0], 2)); const F0 = Sim.outlook(S, 'alm', ids(us), T, { keep: 2 }); A(F0.win);
  A(cmd(S, 'alm', 'go', { k: 'new', ids: ids(us), path: T, keep: 2 }).ok); quiet(S, 200, () => arr(S)[0] && arr(S)[0].i >= 1); const h = () => Sim.unitsOf(S, 'alm').filter(u => u.hd === T[1]); A.equal(h().length, 2); A(h().every(u => u.t === 'inf'), 'охраняет пехота'); A.equal(Sim.unitsOf(S, 'alm').filter(u => u.ar).length, 6); A.equal(arr(S)[0].n, 6);
  A(cmd(S, 'alm', 'go', { k: 'pause', id: arr(S)[0].id }).ok); quiet(S, 20); A(h().length === 2 && h().every(u => u.d === T[1]), 'охрана стоит на месте'); A(cmd(S, 'alm', 'hd').ok); A(!Sim.unitsOf(S, 'alm').some(u => u.hd));
});
test('последняя бригада не остаётся сторожить, а идёт дальше', () => { const S = game(); clean(S); fight(S); const T = Sim.own(S, 'zht').map(t => Sim.aimPath(S, 'alm', [], t, 'fast')).filter(p => p && p.length >= 3)[0], us = put(S, 'alm', 'arm', T[0], 2); A(cmd(S, 'alm', 'go', { k: 'new', ids: ids(us), path: T, keep: 2 }).ok); quiet(S, 200, () => !arr(S)[0] || arr(S)[0].i >= 1); A.equal(us.filter(u => u.hd).length, 1); A.equal(us.filter(u => u.ar).length, 1); });
test('обманка сейчас, удар через 5 дней: операция ждёт общего сбора', () => {
  const { S, p, q, a, b, r } = duo({ dl: 5 }, { fn: 1, fd: 20 }); A(r.ok, r.m); put(S, 'zht', 'inf', q, 3); let hit = 0, noise = 0; quiet(S, 60, i => { const [x, y] = arr(S); if (!noise && y && y.ph === 'noise') noise = i + 1; if (!hit && a.some(u => u.path[0] === p)) hit = i + 1; return hit; }); A(noise && hit - noise === 5, `обманка ${noise}, удар ${hit}`);
  quiet(S, 60, () => !arr(S).some(x => x.fn)); A(!arr(S).some(x => x.fn), 'обманка закончилась'); A.equal(S.d[q].o, 'zht'); const s = b.reduce((n, u) => n + u.s, 0) / b.length; A(s > 70, 'потери обманки ' + s); A(b.every(u => !u.ar && !u.path.length)); console.log(`   у обманки осталось ${Math.round(s)}% состава`);
});
test('стрелы одной операции ждут самую далёкую', () => {
  const S = game(); clean(S); fight(S); const [p, q] = hot(S), a = put(S, 'alm', 'arm', base(S, p), 3), b = put(S, 'alm', 'inf', S.r.alm.cap, 3); A(cmd(S, 'alm', 'go', { k: 'op', arr: [{ ids: ids(a), path: [base(S, p), p] }, { ids: ids(b), path: [base(S, q), q] }] }).ok); let x = 0, y = 0; quiet(S, 90, i => { if (!x && a.some(u => u.path[0] === p)) x = i + 1; if (!y && b.some(u => u.path[0] === q)) y = i + 1; return x && y; }); A(x && x === y, `${x} и ${y}`);
});
test('ИИ стягивает войска к обманке, а разведка её раскрывает', () => {
  const run = (fn, intel) => { const { S, q, r } = duo({ dl: 30 }, { fn, fd: 30 }); A(r.ok, r.m); S.r.alm.gen = 'man'; const own = Sim.own(S, 'zht'); put(S, 'zht', 'inf', S.r.zht.cap, 8); for (const x of arr(S)) if (x.bl) x.bl.zht = 1; if (intel) S.r.zht.intel.alm = S.day + 400; let sum = 0; for (let i = 0; i < 24; i++) { S.ev = []; const T = AI.tick; AI.tick = () => AI.general(S, 'zht', 'hold'); Sim.tick(S); AI.tick = T; } return S.u.filter(u => u.o === 'zht' && (u.d === q || Sim.M.nb[q].includes(u.d))).length; };
  const f = run(1, 0), k = run(1, 1); console.log(`   у обманки: поверили — ${f} бриг., разведка раскрыла — ${k}`); A(f > k, `${f} и ${k}`);
});
test('живой враг видит бригады, а обманку узнаёт только через разведку', () => {
  const { S, q } = duo({ dl: 5 }, { fn: 1 }, ['alm', 'zht']); quiet(S, 3); A(S.log.some(l => l.r.includes('zht') && /собирает бригады/.test(l.t))); A(!S.log.some(l => l.r.includes('zht') && /[Оо]бманк/.test(l.t))); A.deepEqual(Sim.spotFor(S, 'zht'), []); S.r.zht.intel.alm = S.day + 100; const s = Sim.spotFor(S, 'zht'); A(s.length === 2 && s.find(x => x.t === q).fn === 1);
});
test('подкрепление: бригады переходят из другой стрелы, застрявшая снова идёт', () => {
  const { S, a, b } = duo(); let [x, y] = arr(S); quiet(S, 1); Object.assign(x, { st: 'pause', fail: 3 }); A(cmd(S, 'alm', 'go', { k: 'add', id: x.id, ids: ids(b.slice(0, 2)) }).ok); [x, y] = arr(S); A.equal(x.st, 'go'); A.equal(x.n, 6); A.equal(y.n, 2); quiet(S, 1); A.notEqual(arr(S)[1] && arr(S)[1].st, 'back', 'переход бригад не считается потерями'); A(cmd(S, 'alm', 'go', { k: 'add', id: x.id, ids: ids(b) }).ok); A.equal(arr(S).length, 1, 'пустая стрела исчезает');
});
test('обманку можно превратить в настоящий удар', () => { const { S, q, b } = duo({ dl: 30 }, { fn: 1 }); quiet(S, 4); const y = arr(S)[1]; A(cmd(S, 'alm', 'go', { k: 'set', id: y.id, fn: 0 }).ok); A(!y.fn); quiet(S, 80, () => S.d[q].o === 'alm'); A.equal(S.d[q].o, 'alm'); });
test('шаблон «обманка и удар» даёт две разные стороны', () => { const S = game(); clean(S); fight(S); const us = put(S, 'alm', 'inf', S.r.alm.cap, 8), L = Sim.feintPlan(S, 'alm', us, S.r.zht.cap, 'fast'); A.equal(L.length, 2); A.equal(L[1].fn, 1); A.equal(L[1].ids.length, 2); A(!L[0].path.includes(L[1].path[1])); for (const q of L) A.equal(Sim.goWhy(S, 'alm', q.path), ''); });
test('долгая партия с операциями не ломается, старые стрелы идут дальше', () => {
  const S = game(['alm'], { diff: 2 }); fight(S); S.r.alm.gen = 'att'; S.r.alm.gl = 25; for (let i = 0; i < 1500; i++) { S.ev = []; S.ask = []; if (i % 40 === 0 && S.r.alm.alive) { const e = Sim.enemies(S, 'alm')[0], f = Sim.freeUnits(S, 'alm'); if (e && f.length > 3) { cmd(S, 'alm', 'mu', { k: 'new', b: e, n: { inf: 2, arm: 1 } }); const L = Sim.feintPlan(S, 'alm', Sim.freeUnits(S, 'alm'), S.r[e].cap, 'fast'); if (L.length) cmd(S, 'alm', 'go', { k: 'op', arr: L.map(q => ({ ...q, keep: 1 })) }); } } Sim.tick(S); }
  A(S.u.every(u => Number.isFinite(u.s))); JSON.parse(JSON.stringify(S));
  const O = duo().S; for (const a of arr(O)) for (const k of ['op', 'dl', 'keep']) delete a[k]; quiet(O, 60); A(!arr(O).length || arr(O)[0].i >= 0);
});
