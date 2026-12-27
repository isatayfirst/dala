// Проверка режима «из района»: старт районом, борьба со своей областью, центр, чужие области закрыты.
// Запуск: node tools/tests/test-way.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const test = (n, f) => { f(); console.log('✓ ' + n); }, cmd = (S, r, t, x) => Sim.cmd(S, r, { t, ...x }), key = Sim.key, W = Sim.WAY;
const game = (way = ['130'], y = 2026, diff = 1) => Sim.create({ y, diff, seed: 5, way });
const give = (S, id, n) => { for (const d of S.r[id].way.land.filter(d => d !== S.r[id].way.cap && S.d[d].o !== id).slice(0, n)) S.d[d].o = id; };

test('основная игра не задета: без режима нет ни района-соперника, ни запретов', () => {
  const S = Sim.create({ y: 2026, me: 'kyz', diff: 1, seed: 5 }); A(!S.way && Object.keys(S.r).every(r => !Sim.inWay(S, r))); S.r.kyz.infl = 99; A(cmd(S, 'kyz', 'dip', { k: 'war', b: 'trk' }).ok); A(!cmd(S, 'kyz', 'woo', { d: '1', k: 'talk' }).ok);
});
test('любой предложенный район каждого года годится для старта', () => {
  for (const { y } of DATA.scenarios) for (const [h, l] of Object.entries(Sim.wayAreas(y))) { const d = l[l.length - 1], S = game([d], y), R = S.r['d' + d]; A.equal(R.way.h, h); A.deepEqual(S.hum, ['d' + d]); A(!l.includes(R.way.cap)); A.equal(S.d[R.way.cap].o, h); A(!Sim.war(S, 'd' + d, h) && !Sim.truce(S, 'd' + d, h)); }
  A.throws(() => game([Sim.create({ y: 2026, me: null, diff: 1, seed: 1 }).r.kyz.cap])); A.throws(() => game(['128', '130']), 'двое в одной области'); A.throws(() => game(['constructor']));
});
test('воевать можно только со своей областью, союзы закрыты, чужие не вмешиваются', () => {
  const S = game(), id = 'd130'; for (const r of ['d130', 'kyz', 'trk', 'akt']) S.r[r].infl = 200;
  A(!cmd(S, id, 'dip', { k: 'war', b: 'akt' }).ok); A(!cmd(S, id, 'dip', { k: 'ally', b: 'akt' }).ok); A(!cmd(S, 'trk', 'dip', { k: 'war', b: 'kyz' }).ok); A(!cmd(S, 'akt', 'dip', { k: 'war', b: id }).ok); A(!cmd(S, 'trk', 'op', { k: 'lure', b: 'kyz' }).ok);
  A(cmd(S, id, 'dip', { k: 'war', b: 'kyz' }).ok); A(Sim.war(S, id, 'kyz')); A.deepEqual(Sim.enemies(S, id), ['kyz']); A.equal(Object.keys(S.war).length, 1);
});
test('к центру не пройти, пока мало районов', () => {
  const S = game(), id = 'd130', c = S.r.kyz.cap; S.r[id].infl = 99; cmd(S, id, 'dip', { k: 'war', b: 'kyz' }); const ids = Sim.unitsOf(S, id).map(u => u.id), r = cmd(S, id, 'move', { ids, d: c }); A(!r.ok && /3/.test(r.m)); give(S, id, 2); A(!Sim.wayShut(S, id, c)); A(cmd(S, id, 'move', { ids, d: c }).ok);
});
test('центр взят: вся область наша, дальше обычная игра', () => {
  const S = game(), id = 'd130', c = S.r.kyz.cap, R = S.r[id], land = R.way.land; R.infl = 99; cmd(S, id, 'dip', { k: 'war', b: 'kyz' }); give(S, id, 2); S.u = S.u.filter(u => u.o !== 'kyz'); const n = Sim.M.nb[c].find(d => land.includes(d)); S.d[n].o = id;
  for (const u of S.u) if (u.o === id) { u.d = n; u.path = [c]; } for (let i = 0; i < 60 && R.way; i++) { S.ev = []; S.ask = []; for (const u of S.u) if (u.o === id) { u.org = u.s = 100; if (u.d !== c) u.path = [c]; } S.u = S.u.filter(u => u.o !== 'kyz'); Sim.tick(S); }
  A(!R.way, 'центр не взят'); A(land.every(d => S.d[d].o === id && S.d[d].c === id)); A(!S.r.kyz.alive && !S.r.kyz.siege); A.equal(R.cap, c); A.equal(R.n, S.r.kyz.n); A.equal(R.won, S.day); A(Sim.truce(S, id, 'akt'));
  S.truce = {}; S.pact = {}; R.infl = 200; A(cmd(S, id, 'dip', { k: 'war', b: 'akt' }).ok, 'теперь можно на другие области');
});
test('мирный путь: уговоры, переход района и центра', () => {
  const S = game(), id = 'd130', R = S.r[id], d = R.way.land.find(d => Sim.wayNear(S, id, d) && d !== R.way.cap); R.infl = 200; A(!cmd(S, id, 'woo', { d: '1', k: 'talk' }).ok); A(!cmd(S, id, 'woo', { d, k: 'x' }).ok);
  A(cmd(S, id, 'woo', { d, k: 'talk' }).ok); A(!cmd(S, id, 'woo', { d, k: 'help' }).ok, 'раз в 90 дней'); R.way.pull[d] = 99; R.cd = {}; A(cmd(S, id, 'woo', { d, k: 'talk' }).ok); A.equal(S.d[d].o, id); A(!Sim.war(S, id, 'kyz'));
  const c = R.way.cap; give(S, id, 5); A(Sim.wayNear(S, id, c)); R.way.pull[c] = 99.5; R.cd = {}; A(cmd(S, id, 'woo', { d: c, k: 'talk' }).ok); A(!R.way && !S.r.kyz.alive);
});
test('область требует, давит, потом нападает; мирный договор её держит', () => {
  const S = game(), id = 'd130', R = S.r[id], month = () => { for (let i = 0; i < 30; i++) { S.ev = []; Sim.tick(S); } }; S.day = 1500;
  R.way.n = 40; month(); const a = S.ask.find(a => a.k === 'bow'); A(a); R.money = 500; const n = R.way.n; A(cmd(S, id, 'ask', { id: a.id, o: 0 }).ok); A.equal(R.way.n, n - W.calmPay);
  R.way.n = 65; month(); A(Sim.sanc(S, 'kyz', id)); S.pact[key(id, 'kyz')] = S.day + 100; R.way.n = 95; month(); A(!Sim.war(S, id, 'kyz')); S.pact = {}; month(); A(Sim.war(S, id, 'kyz'));
});
test('поражение: снова аким района, после свободы борьба начинается заново', () => {
  const S = game(), id = 'd130', R = S.r[id]; R.infl = 99; cmd(S, id, 'dip', { k: 'war', b: 'kyz' }); S.u = S.u.filter(u => u.o !== id); S.d['130'].o = 'kyz'; S.d['130'].pre = id; S.d['129'].o = id; S.d['129'].pre = 'kyz'; S.u.push({ id: 9999, o: 'kyz', t: 'inf', d: '130', s: 100, org: 100, xp: 0, path: ['129'], p: .99, r: 0 }); R.v0 = 1e6;
  for (let i = 0; i < 60 && R.alive; i++) { S.ev = []; for (const u of S.u) if (u.id === 9999) { u.org = 100; if (u.d !== '129') u.path = ['129']; } Sim.tick(S); } A(!R.alive); A(!S.r.kyz.siege); A(R.land.length === 8);
  S.day = Sim.lowDay(S, id); const l = Sim.lowList(S, id); A(l.length > 1); A(cmd(S, id, 'lowpick', { d: l[0] }).ok); Object.assign(R.low, { sup: 95, days: 1200, no: 1 }); const r = cmd(S, id, 'lowrise'); A(r.ok && r.region); A.equal(S.r[r.region].way.h, 'kyz'); A.equal(S.r.kyz.siege, r.region);
});
test('трое по сети: у каждого своя область; игрок ушёл, за него ИИ', () => {
  const S = game(['130', '1', '60']); A.equal(S.hum.length, 3); A.equal(new Set(S.hum.map(r => S.r[r].way.h)).size, 3); Sim.setHuman(S, 'd130', false); for (let i = 0; i < 400; i++) { S.ev = []; Sim.tick(S); } JSON.parse(JSON.stringify(S));
  for (const r of S.hum) if (S.r[r].way) A(Sim.own(S, r).every(d => S.r[r].way.land.includes(d)));
});
