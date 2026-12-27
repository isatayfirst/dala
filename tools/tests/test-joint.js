// Общие стройки: согласие, взносы, бонус, заморозка, война, живые игроки, старые сохранения. Запуск: node tools/tests/test-joint.js
const A = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const J = globalThis.Joint, test = (n, f) => { f(); console.log('✓ ' + n); };
const game = (seed = 5) => Sim.create({ y: 2026, me: 'kyz', diff: 1, seed }), run = (S, n) => { for (let i = 0; i < n; i++) { S.ev = []; Sim.tick(S); } };
const setup = () => { const S = game(), b = Sim.neighbours(S, 'kyz')[0]; Sim.addRel(S, 'kyz', b, 80); for (const x of ['kyz', b]) S.r[x].money = 500; return [S, b]; };
const offer = (S, b, k = 'road') => Sim.cmd(S, 'kyz', { t: 'joint', c: 'offer', b, k });

test('ИИ соглашается при хороших отношениях, платят оба, готовая даёт бонус', () => {
  const [S, b] = setup(); const before = S.r.kyz.m.money || 0; A(offer(S, b).ok); A.equal(J.of(S, 'kyz').length, 1);
  for (let i = 0; i < 400 && !S.jp[0].done; i++) { for (const x of ['kyz', b]) S.r[x].money = 500; run(S, 1); }
  A(S.jp[0].done); A(Math.abs((S.r.kyz.m.money || 0) - before - .05) < 1e-9);
});
test('при плохих отношениях ИИ отказывает, повтор только позже', () => {
  const [S, b] = setup(); Sim.addRel(S, 'kyz', b, -100); A(!offer(S, b).ok); A.equal(J.of(S, 'kyz').length, 0); A(/через/.test(offer(S, b).m));
});
test('не больше двух строек, одна каждого вида, только соседи', () => {
  const [S, b] = setup(); A(offer(S, b).ok); A(!offer(S, b).ok); A(offer(S, b, 'canal').ok); A(!offer(S, b, 'line').ok);
  const far = Sim.alive(S).find(r => r !== 'kyz' && !Sim.neighbours(S, 'kyz').includes(r)); A(J.why(Sim, S, 'kyz', far, 'line'));
  A(!Sim.cmd(S, 'kyz', { t: 'joint', c: 'offer', b, k: 'constructor' }).ok);
});
test('санкции замораживают, война рушит', () => {
  const [S, b] = setup(); A(offer(S, b).ok); S.sanc['kyz>' + b] = 1; run(S, 5); A.equal(S.jp[0].p, 0); delete S.sanc['kyz>' + b];
  S.r.kyz.money = S.r[b].money = 500; run(S, 3); A(S.jp[0].p > 0); S.war[Sim.key('kyz', b)] = S.day; run(S, 1); A.equal(J.of(S, 'kyz').length, 0);
});
test('выход из стройки портит отношения', () => {
  const [S, b] = setup(); offer(S, b); const v = Sim.rel(S, 'kyz', b); A(Sim.cmd(S, 'kyz', { t: 'joint', c: 'quit', id: S.jp[0].id }).ok); A.equal(S.jp.length, 0); A(Sim.rel(S, 'kyz', b) < v);
});
test('живой игрок решает сам', () => {
  const [S, b] = setup(); Sim.setHuman(S, b, 1); A(offer(S, b).ok); A.equal(S.jp ? S.jp.length : 0, 0);
  const o = S.of.find(o => o.t === 'joint' && o.b === b); A(o); A(Sim.cmd(S, b, { t: 'answer', id: o.id, y: true }).ok); A.equal(S.jp.length, 1); A(!S.of.includes(o));
});
test('за три года сосед сам что-нибудь предложит, старое сохранение грузится', () => {
  let n = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const S = JSON.parse(JSON.stringify(game(seed))); delete S.jp; delete S.jpq; for (let i = 0; i < 1095; i++) { run(S, 1); if (S.of.some(o => o.t === 'joint')) { n++; break; } } } A(n > 0, String(n));
});
