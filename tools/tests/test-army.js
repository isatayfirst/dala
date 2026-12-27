// Проверка армии: потери и восстановление, бригады побеждённых, договоры о подчинении, охрана центра, порог отхода, тактика.
// Запуск: node tools/tests/test-army.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const test = (n, f) => { f(); console.log('✓ ' + n); }, cmd = (S, r, t, x) => Sim.cmd(S, r, { t, ...x }), key = Sim.key;
const game = (me = 'kyz', diff = 1, seed = 5) => { const S = Sim.create({ y: 2026, me, diff, seed }); for (const r in S.r) S.r[r].infl = 200; return S; };
const quiet = (S, n, f) => { const T = AI.tick; AI.tick = () => { }; for (let i = 0; i < n; i++) { S.ev = []; S.ask = []; Sim.tick(S); if (f && f(i)) break; } AI.tick = T; };
const put = (S, o, t, d, n) => Array.from({ length: n }, () => { const u = { id: S.uid++, o, t, d, s: 100, org: 100, xp: 0, path: [], p: 0, r: 0 }; S.u.push(u); return u; });
const front = (S, a, b) => { for (const d of Sim.own(S, a)) for (const n of Sim.M.nb[d]) if (S.d[n].o === b) return [d, n]; };
const fight = (S, nA, nD, days, tac) => { const [d, t] = front(S, 'kyz', 'trk'); S.u = S.u.filter(u => !['kyz', 'trk'].includes(u.o)); const a = put(S, 'kyz', 'inf', d, nA), b = put(S, 'trk', 'inf', t, nD); S.war[key('kyz', 'trk')] = S.day; if (tac) S.r.kyz.tac = tac; for (const u of a) u.path = [t]; quiet(S, days, () => { for (const u of a) if (S.u.includes(u) && u.d === d && !u.path.length && u.org > 40) u.path = [t]; return S.d[t].o === 'kyz'; }); return { a, b, d, t, sum: l => l.reduce((q, u) => q + (S.u.includes(u) ? Math.max(0, u.s) : 0), 0) / l.length }; };

test('победа стоит людей: сила падает, сильный враг обходится дороже', () => {
  const S1 = game(), r1 = fight(S1, 6, 2, 60), S2 = game(), r2 = fight(S2, 6, 5, 60); const w = r1.sum(r1.a), h = r2.sum(r2.a);
  A(w < 97, `слабый враг: осталось ${w}`); A(h < w - 5, `сильный враг должен стоить дороже: ${h} против ${w}`); console.log(`   осталось после слабого врага ${w.toFixed(0)}%, после сильного ${h.toFixed(0)}%`);
});
test('состав восстанавливается не сразу, за деньги и призывников; темп меняется', () => {
  const run = v => { const S = game(), R = S.r.kyz; A(cmd(S, 'kyz', 'fill', { v }).ok); const l = Sim.unitsOf(S, 'kyz'); for (const u of l) { u.s = 40; u.path = []; } R.money = 5000; const m0 = R.mp, base = game(), B = base.r.kyz; B.money = 5000; let d = 0; quiet(S, 400, i => { d = i; return l.every(u => u.s >= 99.9); }); quiet(base, d + 1); return { d, k: B.money - R.money, mp: B.mp - R.mp }; };
  const slow = run(0), norm = run(1), fast = run(2); console.log(`   с 40% до 100%: экономно ${slow.d} дн., обычно ${norm.d} дн. (${norm.k.toFixed(0)} млрд), ускоренно ${fast.d} дн. (${fast.k.toFixed(0)} млрд)`);
  A(slow.d > norm.d && norm.d > fast.d); A(norm.d > 45 && norm.d < 160); A(fast.k > norm.k && norm.k > slow.k && norm.k > 0);
});
test('бригады побеждённых служат победителю, сначала ненадёжно', () => {
  const S = game(), n = Sim.unitsOf(S, 'trk').length, k0 = Sim.unitsOf(S, 'kyz').length; S.war[key('kyz', 'trk')] = S.day; S.of.push({ id: S.oid++, t: 'fall', a: 'trk', b: 'kyz', e: S.day + 60 }); S.r.trk.out = 'kyz'; A(cmd(S, 'kyz', 'answer', { id: S.oid - 1, y: 1 }).ok);
  const got = Sim.unitsOf(S, 'kyz').filter(u => u.nl !== undefined); A(n && got.length && got.length <= n); A(Sim.unitsOf(S, 'trk').length === 0); A(Sim.unitsOf(S, 'kyz').length === k0 + got.length); A(got.every(u => u.s <= 60 && u.was === 'trk')); S.r.kyz.happy = 70; quiet(S, 520); A(Sim.unitsOf(S, 'kyz').every(u => u.nl === undefined), 'со временем становятся своими');
});
test('договор: сдаться, поторговаться, платить дань и играть дальше', () => {
  const S = game(), R = S.r.kyz; put(S, 'trk', 'arm', S.r.trk.cap, 12); S.war[key('kyz', 'trk')] = S.day; const bad = cmd(S, 'kyz', 'dip', { k: 'yield', b: 'trk', m: 0, f: 0, u: 0 }); A(!bad.ok); S.day += 20;
  const t = Sim.fairTerms(S, 'kyz', 'trk'); A(t.m >= 20); const r = cmd(S, 'kyz', 'dip', { k: 'yield', b: 'trk', m: 60, f: 60, u: 60 }); A(r.ok, r.m); A(R.alive && R.lord === 'trk' && !Sim.war(S, 'kyz', 'trk')); quiet(S, 3); A(R.f.out['Дань'] > 0 && Math.abs(R.f.out['Дань'] / R.f.in['Налоги и бюджет'] - .6) < .01); A(R.f.gv.food > 0 && S.r.trk.f.in['Дань вассалов'] > 0);
  A(!cmd(S, 'kyz', 'dip', { k: 'war', b: 'akt' }).ok); A(cmd(S, 'kyz', 'build', { d: Sim.own(S, 'kyz').find(d => !Sim.canBuild(S, 'kyz', d, 'home')), b: 'home' }).ok || R.money < 40);
});
test('предложение слабого: принять, изменить, отклонить', () => {
  const mk = () => { const S = game('alm'); S.war[key('alm', 'zhm')] = S.day; put(S, 'alm', 'arm', S.r.alm.cap, 14); S.u = S.u.filter((u, i) => u.o !== 'zhm' || i % 3 === 0); const t = Sim.fairTerms(S, 'zhm', 'alm'); S.of.push({ id: S.oid++, t: 'yield', a: 'zhm', b: 'alm', e: S.day + 180, ...t }); return [S, S.oid - 1, t]; };
  let [S, id, t] = mk(); A(cmd(S, 'alm', 'answer', { id, y: 1 }).ok); A.equal(S.r.zhm.lord, 'alm'); A.equal(S.r.zhm.terms.m, t.m);
  [S, id, t] = mk(); A(!cmd(S, 'alm', 'answer', { id, m: 60, f: 60, u: 60 }).ok || t.m >= 45); if (!S.r.zhm.lord) { A(Sim.war(S, 'alm', 'zhm') && S.of.some(o => o.id === id)); const r = cmd(S, 'alm', 'answer', { id, m: Math.min(60, t.m), f: t.f, u: t.u }); A(r.ok, r.m); }
  [S, id] = mk(); A(cmd(S, 'alm', 'answer', { id, y: 0 }).ok); A(Sim.war(S, 'alm', 'zhm') && !S.r.zhm.lord); A(!cmd(S, 'alm', 'answer', { id, m: 'x', f: 0, u: 0 }).ok); A(!cmd(S, 'alm', 'dip', { k: 'demand', b: 'zhm', m: 99, f: 0, u: 0 }).ok);
});
test('свобода: выкуп через два года, восстание через год, воля покровителя', () => {
  const mk = () => { const S = game(); Object.assign(S.r.kyz, { lord: 'trk', terms: { m: 30, f: 10, u: 10 }, since: S.day }); return S; };
  let S = mk(); A(!cmd(S, 'kyz', 'lord', { k: 'buy' }).ok && !cmd(S, 'kyz', 'lord', { k: 'rise' }).ok); S.day += 731; S.r.kyz.money = 9999; const m = S.r.trk.money; A(cmd(S, 'kyz', 'lord', { k: 'buy' }).ok); A(!S.r.kyz.lord && S.r.trk.money > m && Sim.truce(S, 'kyz', 'trk'));
  S = mk(); S.day += 366; S.r.pav.money = 500; S.rel[key('pav', 'trk')] = -50; const k0 = S.r.kyz.money; A(cmd(S, 'kyz', 'lord', { k: 'rise' }).ok); A(Sim.war(S, 'kyz', 'trk') && !S.r.kyz.lord); A(S.r.kyz.money > k0, 'недруг покровителя помогает');
  S = mk(); A(cmd(S, 'trk', 'lord', { k: 'let', b: 'kyz' }).ok); A(!S.r.kyz.lord); A(!cmd(S, 'trk', 'lord', { k: 'let', b: 'akt' }).ok);
});
test('штаб оставляет охрану в центре и возвращает войска, когда центру грозят', () => {
  const S = game(), R = S.r.kyz; R.gen = 'att'; A(cmd(S, 'kyz', 'guard', { v: 2 }).ok); S.u = S.u.filter(u => !['kyz', 'trk'].includes(u.o)); const [d] = front(S, 'kyz', 'trk'), l = put(S, 'kyz', 'inf', d, 6); l[0].xp = 5; l[3].xp = 4; S.war[key('kyz', 'trk')] = S.day; AI.general(S, 'kyz', 'att'); A(l[0].gd && l[3].gd); A.equal(l.filter(u => u.gd).length, 2); if (d !== R.cap) A(l[0].path[l[0].path.length - 1] === R.cap);
  A(cmd(S, 'kyz', 'guard', { v: 0 }).ok); AI.general(S, 'kyz', 'att'); A.equal(l.filter(u => u.gd).length, 0);
});
test('порог отхода: бригада уходит сама, а «никогда» держит до конца', () => {
  const S = game(); S.r.trk.back = 50; const r = fight(S, 9, 2, 60), left = r.b.filter(u => S.u.includes(u)); const S2 = game(); S2.r.trk.back = 0; const q = fight(S2, 9, 2, 60), left2 = q.b.filter(u => S2.u.includes(u)); A(left.length >= left2.length); A(!cmd(S, 'kyz', 'back', { v: 40 }).ok); A(cmd(S, 'kyz', 'back', { v: 30 }).ok);
});
test('тактики меняют силу и потери, сменить можно раз в 5 дней', () => {
  const S = game(), [d, t] = front(S, 'kyz', 'trk'); S.u = S.u.filter(u => u.o !== 'kyz'); S.war[key('kyz', 'trk')] = S.day; const l = [...put(S, 'kyz', 'arm', d, 3), ...put(S, 'kyz', 'art', d, 4)], f = v => { S.r.kyz.tac = v; return Sim.attack(S, l, t); }, n = f(''), b = f('blitz'), g = f('siege'), w = f('wide'); A(b.a > n.a); A(g.a < n.a && g.sup > n.sup); A.equal(w.w, n.w + 2); delete S.r.kyz.tac;
  A(cmd(S, 'kyz', 'tac', { v: 'deep' }).ok); A(!cmd(S, 'kyz', 'tac', { v: 'siege' }).ok); A(!cmd(S, 'kyz', 'tac', { v: 'constructor' }).ok); A(!cmd(S, 'kyz', 'aim', { d: d }).ok); A(cmd(S, 'kyz', 'aim', { d: t }).ok); A.equal(S.r.kyz.aim, t);
});
test('старое сохранение без новых полей играет дальше', () => { const S = game(); for (const r in S.r) for (const k of ['fill', 'back', 'tac', 'aim', 'guard', 'terms', 'since']) delete S.r[r][k]; S.r.trk.lord = 'alm'; for (let i = 0; i < 120; i++) Sim.tick(S); A(Number.isFinite(S.r.kyz.money) && S.u.every(u => Number.isFinite(u.s))); A(S.r.trk.lord !== 'alm' || S.r.trk.f.out['Дань'] > 0); });
