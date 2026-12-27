// Проверка новых правил войны: приглашения живым игрокам, разрыв перемирия, «Завоевание», стрелы наступления, охрана районов.
// Запуск: node tools/tests/test-war.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const test = (n, f) => { f(); console.log('✓ ' + n); }, cmd = (S, r, t, x) => Sim.cmd(S, r, { t, ...x }), key = Sim.key;
const game = (hum = ['kyz'], x = {}) => { const S = Sim.create({ y: 2026, hum, diff: 1, seed: 5, ...x }); for (const r in S.r) S.r[r].infl = 200; return S; };
const quiet = (S, n, f) => { const T = AI.tick; AI.tick = () => { }; for (let i = 0; i < n; i++) { S.ev = []; S.ask = []; Sim.tick(S); if (f && f(i)) break; } AI.tick = T; };
const put = (S, o, t, d, n) => Array.from({ length: n }, () => { const u = { id: S.uid++, o, t, d, s: 100, org: 100, xp: 0, path: [], p: 0, r: 0 }; S.u.push(u); return u; });
const front = (S, a, b) => { for (const d of Sim.own(S, a)) for (const n of Sim.M.nb[d]) if (S.d[n].o === b) return [d, n]; };
const bloc = (S, ...m) => { S.bloc.t = { id: 't', n: 'Тест', m, lead: m[0], c: 0 }; for (const r of m) S.r[r].bloc = 't'; };
const fight = S => { S.war[key('kyz', 'trk')] = S.day; for (const r of ['kyz', 'trk']) S.r[r].v0 = Sim.regVal(S, r); };

test('живого союзника спрашивают, а не отказывают за него; двух врагов не путаем', () => {
  const S = game(['kyz', 'akt']); bloc(S, 'kyz', 'akt'); fight(S); S.rel[key('kyz', 'akt')] = -60; S.truce[key('akt', 'trk')] = S.day + 300;
  const r = cmd(S, 'kyz', 'dip', { k: 'call', b: 'akt', foe: 'trk' }); A(r.ok && /ждём ответа/.test(r.m), r.m); const o = S.of.find(o => o.t === 'join' && o.b === 'akt'); A(o); A(!cmd(S, 'kyz', 'dip', { k: 'call', b: 'akt', foe: 'trk' }).ok);
  S.war[key('kyz', 'alm')] = S.day; S.day += 6; A(cmd(S, 'kyz', 'dip', { k: 'call', b: 'akt', foe: 'alm' }).ok); A.equal(S.of.filter(o => o.t === 'join').length, 2);
  let q = cmd(S, 'akt', 'answer', { id: o.id, y: 1 }); A(!q.ok && /Перемирие/.test(q.m)); A(S.of.includes(o), 'приглашение осталось'); S.r.akt.money = 500; q = cmd(S, 'akt', 'answer', { id: o.id, y: 1, brk: 'pay' }); A(q.ok, q.m); A(!S.of.some(x => x.id === o.id)); A.equal(Math.round(S.r.akt.money), 400); A(!Sim.war(S, 'akt', 'trk')); quiet(S, Sim.BRK.wait + 1); A(Sim.war(S, 'akt', 'trk') && !Sim.truce(S, 'akt', 'trk'));
});
test('отказ живого игрока виден позвавшему, приглашение в законченную войну пропадает', () => {
  const S = game(['kyz', 'akt']); bloc(S, 'kyz', 'akt'); fight(S); cmd(S, 'kyz', 'dip', { k: 'call', b: 'akt', foe: 'trk' }); A(cmd(S, 'akt', 'answer', { id: S.of[0].id, y: 0 }).ok); A(S.log.some(l => l.r.includes('kyz') && /отказ вступить/.test(l.t)));
  S.day += 6; A(cmd(S, 'kyz', 'dip', { k: 'call', b: 'akt', foe: 'trk' }).ok); delete S.war[key('kyz', 'trk')]; quiet(S, 1); A(!S.of.some(o => o.t === 'join'));
});
test('перемирие рвётся двумя путями, война начинается через неделю, о ней знают все', () => {
  const mk = () => { const S = game(); S.truce[key('kyz', 'trk')] = S.day + 400; S.r.kyz.money = 300; return S; }; let S = mk(); A(!cmd(S, 'kyz', 'dip', { k: 'war', b: 'trk' }).ok); A(!cmd(S, 'kyz', 'dip', { k: 'war', b: 'trk', brk: 'x' }).ok);
  const near = Sim.neighbours(S, 'kyz').find(n => n !== 'trk'), r0 = Sim.rel(S, 'kyz', near); let r = cmd(S, 'kyz', 'war', { b: 'trk', goal: 'annex', split: 'contrib', brk: 'word' }); A(r.ok, r.m); A(Sim.liar(S, 'kyz')); A(Sim.rel(S, 'kyz', near) <= r0 - 20); A(!Sim.war(S, 'kyz', 'trk')); A(S.log.some(l => !l.r.length && /нарушает слово/.test(l.t))); A(!cmd(S, 'kyz', 'dip', { k: 'war', b: 'trk', brk: 'word' }).ok, 'второй раз нельзя');
  quiet(S, 8); A(Sim.war(S, 'kyz', 'trk')); A.equal(Sim.planOf(S, 'kyz', 'trk').goal, 'annex'); A(Sim.consider(S, 'white', 'kyz', 'trk').why.some(w => /слово/.test(w[0])));
  S = mk(); r = cmd(S, 'kyz', 'dip', { k: 'war', b: 'trk', brk: 'pay' }); A(r.ok); A(!Sim.liar(S, 'kyz')); A.equal(S.r.kyz.money, 200); A.equal(Sim.rel(S, 'kyz', near), r0); quiet(S, 8); A(Sim.war(S, 'kyz', 'trk')); S = mk(); S.r.kyz.money = 50; A(!cmd(S, 'kyz', 'dip', { k: 'war', b: 'trk', brk: 'pay' }).ok);
});
test('«Завоевание»: нет науки и мира, рынок труднее, есть столицы и хан', () => {
  const S = game(['kyz'], { mode: 'conq' }); A(Sim.conq(S)); A.deepEqual(Sim.ways(S), ['dom', 'econ', 'caps', 'khan']); for (const k in S.r.kyz.tech) S.r.kyz.tech[k] = 5; S.r.kyz.money = 9999; A(!cmd(S, 'kyz', 'proj', {}).ok); A.equal(Sim.need(S).econ, .75);
  for (const d of Sim.CAPS) S.d[d].o = 'kyz'; quiet(S, 700); A(!S.win); for (const d of Sim.CAPS) S.d[d].o = 'kyz'; quiet(S, 60); A(S.win && S.win.w === 'caps' && S.win.id === 'kyz', JSON.stringify(S.win));
  const K = game(['kyz'], { mode: 'conq' }), l = Sim.alive(K).filter(r => r !== 'kyz').slice(0, Sim.khanNeed(K)); for (const r of l) Object.assign(K.r[r], { lord: 'kyz', terms: { m: 20, f: 0, u: 0 }, since: 0 }); K.r[l[0]].terms.m = 0; quiet(K, 20); A.equal(K.r.kyz.vic.khan, 0, 'без дани не считается'); K.r[l[0]].terms.m = 10; quiet(K, 1110); A(K.win && K.win.w === 'khan', JSON.stringify(K.win));
  const N = game(); for (const d of Sim.CAPS) N.d[d].o = 'kyz'; quiet(N, 760); A(!N.win || N.win.w !== 'caps');
});
const push = (nA, nD, x = {}) => { const S = game(); fight(S); S.u = S.u.filter(u => !['kyz', 'trk'].includes(u.o)); const [d, t] = front(S, 'kyz', 'trk'), a = put(S, 'kyz', 'inf', d, nA); a.push(...put(S, 'kyz', 'art', d, 2)); const p = Sim.own(S, 'trk').map(x => Sim.aimPath(S, 'kyz', a, x, 'fast')).filter(Boolean).sort((x, y) => (x.length > 5) - (y.length > 5) || y.length - x.length)[0], T = p[p.length - 1]; if (nD) put(S, 'trk', 'inf', p[1], nD); return { S, d, t: p[1], a, p, T, r: cmd(S, 'kyz', 'go', { k: 'new', ids: a.map(u => u.id), path: p, ...x }) }; };
test('стрела сама идёт район за районом до цели', () => {
  const { S, p, r, a, T } = push(8, 1); A(r.ok, r.m); A(p.length > 2); const f = Sim.outlook(S, 'kyz', a.map(u => u.id), p, { rule: 'go' }); A(f.win && f.chance > 50, JSON.stringify(f)); let n = 0; quiet(S, 400, i => { n = i; return !Sim.arrows(S, 'kyz').length || !S.r.trk.alive; }); A(S.d[T].o === 'kyz' || S.r.trk.out, 'цель взята'); console.log(`   до цели ${p.length - 1} районов: ${n} дн., прогноз ${f.days} дн., потери по прогнозу ${Math.round(f.loss * 100)}%`);
});
test('«ждать меня» останавливает после района, пауза и отмена работают', () => {
  const { S } = push(8, 1, { rule: 'wait' }), a = () => Sim.arrows(S, 'kyz')[0]; quiet(S, 200, () => a() && a().st === 'wait'); A.equal(a().st, 'wait'); const i = a().i; A(cmd(S, 'kyz', 'go', { k: 'run', id: a().id }).ok); quiet(S, 200, () => !a() || a().i > i && a().st === 'wait'); A(!a() || a().i > i);
  if (a()) { A(cmd(S, 'kyz', 'go', { k: 'pause', id: a().id }).ok); quiet(S, 10); A.equal(a().st, 'pause'); A(S.u.filter(u => u.ar).every(u => !u.path.length)); A(cmd(S, 'kyz', 'go', { k: 'drop', id: a().id }).ok); A(!a() && !S.u.some(u => u.ar)); }
});
test('при больших потерях стрела отходит и ждёт', () => { const { S, t } = push(3, 9, { back: 50 }); let a = Sim.arrows(S, 'kyz')[0]; quiet(S, 300, () => a.st === 'pause'); A.equal(a.st, 'pause'); A(a.m); A.equal(S.d[t].o, 'trk'); });
test('две стрелы на один город бьют в один день', () => {
  const S = game(); fight(S); S.u = S.u.filter(u => !['kyz', 'trk'].includes(u.o)); const ts = Sim.own(S, 'trk').map(t => [t, Sim.M.nb[t].filter(n => S.d[n].o === 'kyz')]).find(x => x[1].length > 1); A(ts, 'нужен район с двумя подходами'); const [t, [x, y]] = ts, far = Sim.own(S, 'kyz').sort((p, q) => Math.hypot(Sim.M.c[q][0] - Sim.M.c[y][0], Sim.M.c[q][1] - Sim.M.c[y][1]) - Math.hypot(Sim.M.c[p][0] - Sim.M.c[y][0], Sim.M.c[p][1] - Sim.M.c[y][1]))[0]; const a = put(S, 'kyz', 'inf', x, 3), b = put(S, 'kyz', 'inf', far, 3); put(S, 'trk', 'inf', t, 3);
  A(cmd(S, 'kyz', 'go', { k: 'new', ids: a.map(u => u.id), path: [x, t] }).ok); A(cmd(S, 'kyz', 'go', { k: 'new', ids: b.map(u => u.id), path: [y, t], tac: 'pincer' }).ok); let da = 0, db = 0; quiet(S, 120, i => { if (!da && a.some(u => u.path[0] === t)) da = i + 1; if (!db && b.some(u => u.path[0] === t)) db = i + 1; return da && db; }); A(da && db && Math.abs(da - db) <= 1, `${da} и ${db}`); A(da > 1);
});
test('плохие приказы не проходят', () => {
  const { S, a, p, t } = push(4, 1), ids = a.map(u => u.id), g = x => cmd(S, 'kyz', 'go', { k: 'new', ids, path: p, ...x }); for (const x of [{ path: [] }, { path: ['constructor'] }, { path: 'x' }, { tac: 'constructor' }, { rule: 'x' }, { back: 7 }, { ids: [] }, { ids: [999999] }, { path: [t, Sim.own(S, 'pav')[0]] }, { path: [Sim.own(S, 'kyz')[0]] }]) A(!g(x).ok, JSON.stringify(x)); A(!cmd(S, 'kyz', 'go', { k: 'run', id: S.oid }).ok); A(!cmd(S, 'kyz', 'go', { k: 'new', ids, path: p, tac: 'blitz' }).ok, 'рывок без танков'); A(!cmd(S, 'kyz', 'gl', { v: 33 }).ok);
  const id = Sim.arrows(S, 'kyz')[0].id; A(cmd(S, 'kyz', 'go', { k: 'set', id, tac: 'deep' }).ok); A(!cmd(S, 'kyz', 'go', { k: 'set', id, tac: '' }).ok); S.day += Sim.TACCD; A(cmd(S, 'kyz', 'go', { k: 'set', id, tac: '' }).ok); A.equal(Sim.TACCD, 5);
});
test('охрана: ничего, центр, проценты, обязательные районы, нехватка', () => {
  const S = game(), n = Sim.own(S, 'kyz').length - 1; S.u = S.u.filter(u => u.o !== 'kyz'); put(S, 'kyz', 'inf', S.r.kyz.cap, n + 4); const on = () => Sim.unitsOf(S, 'kyz').filter(u => u.gd).length; for (const [v, k] of [['none', 0], ['cap', 1], [100, n + 2]]) { A(cmd(S, 'kyz', 'gl', { v }).ok); A.equal(on(), k, `${v}: ${on()}`); }
  quiet(S, 60); const at = new Set(Sim.unitsOf(S, 'kyz').map(u => u.d)); A.equal(at.size, n + 1, 'в каждом районе по бригаде'); const m = Sim.own(S, 'kyz').find(d => d !== S.r.kyz.cap); A(cmd(S, 'kyz', 'must', { d: m }).ok); A(cmd(S, 'kyz', 'gl', { v: 25 }).ok); A.equal(Sim.guardPlan(S, 'kyz').posts[1].d, m); S.u = S.u.filter(u => u.o !== 'kyz'); put(S, 'kyz', 'inf', m, 2); A(Sim.guardPlan(S, 'kyz', 100).short >= n - 1);
});
test('удар с двух сторон: Жамбылская бьёт по Жезказгану через разные районы и вместе', () => {
  const S = game(['zhm']); S.war[key('zhm', 'uly')] = S.day; S.u = S.u.filter(u => !['zhm', 'uly'].includes(u.o)); const us = put(S, 'zhm', 'inf', 'sarysu' in S.d ? 'sarysu' : Sim.M.nb.kyzyltau.find(d => S.d[d].o === 'zhm'), 12), L = Sim.flankPlan(S, 'zhm', us, 'zhezkazgan', 'fast'); A.equal(L.length, 2); A.equal(L[0].ids.length, 6); A(!L[0].ids.some(i => L[1].ids.includes(i)));
  const door = L.map(q => q.path[q.path.length - 2]); A.notEqual(door[0], door[1]); for (const q of L) A.equal(q.path[q.path.length - 1], 'zhezkazgan'); for (const q of L) A(cmd(S, 'zhm', 'go', { k: 'new', ids: q.ids, path: q.path }).ok);
  let both = false; quiet(S, 200, () => { const f = new Set(S.u.filter(u => u.o === 'zhm' && u.path[0] === 'zhezkazgan').map(u => u.d)); both = both || f.size > 1; return both; }); A(both, 'вместе не ударили'); A.equal(Sim.flankPlan(S, 'zhm', us.slice(0, 1), 'zhezkazgan', 'fast').length, 0);
});
test('линия фронта делит бригады, объяснение боя говорит простыми словами', () => {
  const S = game(); fight(S); S.u = S.u.filter(u => !['kyz', 'trk'].includes(u.o)); const [d, t] = front(S, 'kyz', 'trk'), a = put(S, 'kyz', 'inf', d, 9); put(S, 'trk', 'inf', t, 4); const line = Sim.own(S, 'trk').slice(0, 5), L = Sim.frontPlan(S, 'kyz', a, line, 'fast'); A(L.length >= 2 && L.reduce((s, q) => s + q.ids.length, 0) === 9); for (const q of L) A.equal(Sim.goWhy(S, 'kyz', q.path), '');
  for (const u of a) u.path = [t]; quiet(S, 2); const E = Sim.explain(S, t, 'kyz'); A(E && E.att && E.tip && E.good.length); A(Sim.explain(S, t, 'trk').att === false);
});
test('долгая партия с ИИ в «Завоевании» не ломается', () => { const S = game(['kyz'], { mode: 'conq' }); S.r.kyz.gl = 50; S.r.kyz.gen = 'att'; for (let i = 0; i < 2000; i++) { S.ev = []; Sim.tick(S); } A(S.u.every(u => Number.isFinite(u.s))); JSON.parse(JSON.stringify(S)); });
