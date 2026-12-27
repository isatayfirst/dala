// События в запросах: срок два месяца, по истечении самый безобидный ответ; с окнами ничего не меняется.
// Запуск: node tools/tests/test-events.js
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..', '..');
global.DATA = require(path.join(root, 'src/data/data.js')); for (const f of ['events', 'district-focus', 'districts', 'revolt-text', 'startups']) { try { require(path.join(root, `src/data/${f}.js`)); } catch { } }
for (const [n, f] of [['Missions', 'missions'], ['Neigh', 'neighbours'], ['Joint', 'joint']]) global[n] = require(path.join(root, `src/engine/${f}.js`));
const Sim = require(path.join(root, 'src/engine/sim.js')); Sim.init(JSON.parse(fs.readFileSync(path.join(root, 'src/data/map.json'))));
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('НЕ ТАК: ' + m); } };
const me = 'kyz', ai = DATA.events.findIndex(e => e.t === 'Закон об искусственном интеллекте');
const game = () => { const S = Sim.create({ y: 2026, me, diff: 1, seed: 7 }); S.ev = [{ id: S.oid++, r: me, h: 1, i: ai, d: S.day }]; return S; };
const run = (S, n) => { const id = S.ev[0].id; for (let i = 0; i < n; i++) Sim.tick(S); return S.ev.some(e => e.id === id); };
ok(ai >= 0, 'нет события про ИИ');
let S = game(); ok(run(S, 90), 'с окнами событие не должно решаться само');
S = game(); ok(Sim.cmd(S, me, { t: 'evq', v: 1 }).ok, 'команда evq не принята'); ok(run(S, Sim.EVDAYS - 1), 'решилось раньше срока'); ok(!run(Object.assign(S, { ev: S.ev }), 1), 'не решилось в срок');
ok(S.log.some(l => l.t.includes('Срок ответа вышел') && l.t.includes('Посмотреть')), 'выбран не самый безобидный вариант');
S = game(); S.day += 100; Sim.cmd(S, me, { t: 'evq', v: 1 }); ok(run(S, Sim.EVDAYS - 1), 'у старого события после выключения окон должно быть два месяца');
S = game(); Sim.cmd(S, me, { t: 'evq', v: 1 }); Sim.cmd(S, me, { t: 'evq', v: 0 }); ok(run(S, 90), 'после включения окон срок должен сняться');
S = game(); ok(Sim.cmd(S, me, { t: 'event', id: S.ev[0].id, o: 0 }).ok && !S.ev.some(e => e.r === me && e.i === ai), 'ответ из запросов');
for (const [h, L] of [[1, DATA.events], [0, DATA.random]]) L.forEach((E, i) => { if (!E.o.length) return; const o = Sim.evSafe(S, { r: me, h, i }); ok(o >= 0 && o < E.o.length, 'нет безобидного варианта: ' + E.t); });
console.log(bad ? `ошибок: ${bad}` : 'события в запросах: всё так'); process.exit(bad ? 1 : 0);
