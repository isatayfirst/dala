// Проверка «Развития»: таблички шагов всех областей не наезжают друг на друга, на награду и не вылезают из окна, на ноутбуке и телефоне.
// Запуск: node server.js в одном окне, node tools/checks/check-grow.js в другом (нужен playwright). Код выхода 1, если что-то не так.
const { chromium } = require('playwright');
const SIZES = [[1280, 720], [1366, 650], [1920, 1080], [390, 844, 1], [360, 640, 1], [844, 390, 1]];

function look([k, r]) {
  const bad = [], box = e => e.getBoundingClientRect(), T = document.querySelector('#panel .tree'), P = box(document.querySelector('#panel')), top = box(T).top, bottom = box(T).bottom;
  const L = [...T.querySelectorAll('.nd .gpl')].map(e => [e.querySelector('b').textContent, box(e)]).concat([...T.querySelectorAll('.nd .gbud')].map((e, i) => ['значок ' + e.nextSibling.querySelector('b').textContent, box(e)]), [['награда', box(T.querySelector('.prize p'))]], [...T.querySelectorAll('.gor,.gap')].map(e => [e.textContent, box(e)]));
  for (const [n, q] of L) if (q.left < P.left - 1 || q.right > P.right + 1 || q.top < top - 2 || q.bottom > bottom + 4) bad.push(`${k} ${r}: вылезло «${n}»`);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const [a, p] = L[i], [b, q] = L[j]; if (a.replace('значок ', '') === b.replace('значок ', '')) continue; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) bad.push(`${k} ${r}: «${a}» на «${b}»`); }
  for (const e of document.querySelectorAll('#panel .ftabs button, #panel .gpl, #panel .soil')) if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) bad.push(`${k} ${r}: тесно «${e.textContent.slice(0, 24)}»`);
  return bad;
}

(async () => {
  const b = await chromium.launch(), all = new Set(); let n = 0;
  await Promise.all([0, 1].map(async part => { for (const [w, h, touch] of SIZES.filter((s, i) => i % 2 === part)) {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: !!touch, isMobile: !!touch }); await c.addInitScript(() => localStorage.setItem('dala.opt', JSON.stringify({ snd: 0, guide: 1, anim: 0, g3d: 0, menu: 0 })));
    const p = await c.newPage(); p.on('pageerror', e => all.add('ошибка: ' + e.message)); await p.goto('http://localhost:3000/'); await p.waitForFunction(() => document.querySelector('[data-m=single]')); await p.evaluate(() => document.querySelector('[data-m=single]').click()); await p.waitForSelector('#sel-region', { state: 'attached' });
    await p.evaluate(() => { const s = document.querySelector('#sel-region'); s.value = 'kyz'; s.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#pick [data-a=play]').click(); }); await p.waitForFunction(() => window.game.S && document.querySelector('#tabs [data-v=focus]'));
    await p.evaluate(() => { window.show = (br, done, cur, ask) => { const R = game.S.r[game.S.hum[0]], hide = document.querySelector('#modal'); hide.hidden = true; R.foc.done = done; R.foc.cur = cur; R.foc.p = cur ? 9 : 0; if (!document.querySelector('#panel .tree')) document.querySelector('#tabs [data-v=focus]').click(); document.querySelector(`.ftabs [data-v=${br}]`).click(); if (ask) document.querySelector(`#panel [data-a=focus][data-v=${ask}]`).click(); }; });
    // общие ветки: пусто, середина, развилка с вопросом, готово, впереди долгий срок
    const try1 = async (br, done, cur, tag, ask) => { await p.evaluate(([b, d, c, a]) => show(b, d, c, a), [br, done, cur, ask]); for (const x of await p.evaluate(look, [`${w}x${h}`, tag])) all.add(x); n++; };
    for (const k of ['e', 'b', 'n', 'a', 'd', 's']) { const f = i => k + i; await try1(k, [], null, k + ' пусто'); await try1(k, [f(1)], f(2), k + ' растёт'); await try1(k, [f(1), f(2), f(3)], null, k + ' три'); await try1(k, [1, 2, 3, 4].map(f), null, k + ' развилка', f(5)); await try1(k, [1, 2, 3, 4].map(f), f(6), k + ' шестой'); await try1(k, [1, 2, 3, 4, 5, 7].map(f), null, k + ' готово'); }
    for (const r of await p.evaluate(() => Object.keys(DATA.regions))) { await p.evaluate(r => { const D = DATA; D._o = D._o || [D.focusOwn.kyz, D.focusOwn2.kyz, D.special.kyz]; [D.focusOwn.kyz, D.focusOwn2.kyz, D.special.kyz] = r === 'kyz' ? D._o : [D.focusOwn[r], D.focusOwn2[r], D.special[r]]; }, r); await try1('own', [], null, r + ' пусто'); await try1('own', ['u1', 'v1'], 'u3', r + ' растёт'); await try1('own', ['u1', 'u2', 'u3', 'v1', 'v2'], 'v3', r + ' v3'); await try1('own', ['u1', 'u2', 'u3', 'u4'], 'u5', r + ' u5'); }
    await c.close();
  } })); await b.close();
  for (const x of all) console.log('✗ ' + x); console.log(`${n} видов, ошибок: ${all.size}`); process.exit(all.size ? 1 : 0);
})();
