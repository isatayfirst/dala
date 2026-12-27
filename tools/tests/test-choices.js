// node tools/tests/test-choices.js — развилки «Развития» и пути «Науки»
const assert = require('assert'), path = require('path'), at = f => path.join(__dirname, '../..', f);
globalThis.DATA = require(at('src/data/data.js')); const Sim = globalThis.Sim = require(at('src/engine/sim.js')); const AI = globalThis.AI = require(at('src/engine/ai.js')); Sim.init(require(at('src/data/map.json')));
const S = Sim.create({ y: 2026, me: 'man', diff: 1, seed: 7 }), R = S.r.man, cmd = c => Sim.cmd(S, 'man', c);
assert(!cmd({ t: 'doc', k: 'ind', v: 0 }).ok, 'до 3-го уровня нельзя'); assert(!cmd({ t: 'doc', k: 'ind', v: 5 }).ok);
R.tech.ind = 3; const before = R.m.eco || 0; assert(cmd({ t: 'doc', k: 'ind', v: 1 }).ok); assert(R.m.eco > before); assert(!cmd({ t: 'doc', k: 'ind', v: 0 }).ok, 'второй раз нельзя');
R.foc.done.push('e1', 'e2', 'e3', 'e4'); const F = f => Sim.focus('man', f);
assert(cmd({ t: 'focus', f: 'e5' }).ok); assert(Sim.focusShut(R, F('e6'))); R.foc.done.push('e5'); R.foc.cur = null;
assert(!cmd({ t: 'focus', f: 'e6' }).ok, 'второй путь закрыт'); assert(cmd({ t: 'focus', f: 'e7' }).ok, 'финал после одного из двух');
delete R.doc; Sim.recompute(S, 'man'); R.foc.done.push('b5', 'b6'); assert(!Sim.focusShut(R, F('b6')), 'старое сохранение с обоими шагами');
for (const id in S.r) for (const t in S.r[id].tech) S.r[id].tech[t] = 3;
for (let i = 0; i < 400; i++) { S.ev = []; Sim.tick(S); }
console.log('путей у ИИ:', Object.values(S.r).filter(r => r.doc).length, '\nвсё в порядке');
