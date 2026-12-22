// Проверка раскладки: ничего не обрезано, не наезжает и не прячется под соседом.
// Запуск: node server.js в одном окне, node tools/check-layout.js в другом (нужен playwright).
// Меняешь разделы, карточки или окна: запусти перед выкладкой. Код выхода 1, если нашлось обрезанное.
const { chromium } = require('playwright');
const only = process.argv[2], shots = process.argv[3];
const SIZES = [[1280, 720], [1366, 650], [1536, 730], [1920, 945], [1920, 1080]], TABS = ['region', 'build', 'army', 'focus', 'sci', 'dip', 'market', 'spy', 'win', 'log'];

// что видно плохо внутри root
function look(root) {
  const bad = new Set(), name = e => (e.closest('.bx') || e).className.replace('bx ', '') + ': ' + e.textContent.trim().slice(0, 32), box = 'button,.bx,.co,.gd,.it,.wy,.nb,.kv,li,.mo,#panel,#card,#top';
  for (const top of document.querySelectorAll(root)) {
    if (top.hidden) continue; const W = document.createTreeWalker(top, 4); let n;
    while ((n = W.nextNode())) { // каждая строка текста должна помещаться во все рамки вокруг неё
      const e = n.parentElement; if (!n.nodeValue.trim() || !e.checkVisibility()) continue; const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(); if (!q.width) continue;
      const cut = getComputedStyle(e); if (cut.textOverflow === 'ellipsis' || cut.webkitLineClamp !== 'none') continue;
      let ell = false; for (let p = e; p && top.contains(p); p = p.parentElement) { const c = getComputedStyle(p); if (c.textOverflow === 'ellipsis') ell = true; if (/auto|scroll/.test(c.overflowY)) break; if (!p.matches(box)) continue; const b = p.getBoundingClientRect(); if (q.bottom > b.bottom + 2 || q.top < b.top - 2 || !ell && (q.right > b.right + 2 || q.left < b.left - 2)) { bad.add('обрезано ' + name(e)); break; } }
    }
    for (const e of [top, ...top.querySelectorAll('*')]) if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.checkVisibility() && e.scrollHeight > e.clientHeight + 2) bad.add('прокрутка ' + (e.id || e.className) + ' ' + e.scrollHeight + '>' + e.clientHeight);
    const K = [...top.querySelectorAll('button,.bx>h3,header h2,dl>div')].filter(e => e.checkVisibility()).map(e => [e, e.getBoundingClientRect()]);
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) { const [a, p] = K[i], [b, q] = K[j]; if (a.contains(b) || b.contains(a) || a.matches('.nd')) continue; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 3) bad.add('наезжает ' + name(a) + ' / ' + name(b)); }
  }
  return [...bad];
}

(async () => {
  const b = await chromium.launch(), found = new Map(); let seen = 0;
  const open = async (region, year) => { const c = await b.newContext({ viewport: { width: 1366, height: 650 } }); await c.addInitScript(() => localStorage.setItem('dala.opt', JSON.stringify({ snd: 0, guide: 1, anim: 0 }))); const p = await c.newPage(); p.on('pageerror', e => found.set('ошибка: ' + e.message, region)); await p.goto('http://localhost:3000/'); await p.waitForFunction(() => document.querySelector('[data-m=single]')); await p.click('[data-m=single]'); if (year) await p.click(`#years [data-v="${year}"]`); await p.selectOption('#sel-region', region); await p.click('#pick [data-a=play]'); return p; };
  const check = async (p, where, root) => { const z = p.viewportSize(); for (const x of await p.evaluate(look, root)) { const k = where.split(' @')[0] + ' | ' + x; if (!found.has(k)) { found.set(k, `${z.width}x${z.height} ${where}`); if (shots) await p.screenshot({ path: `${shots}/${found.size}.png` }); } } seen++; };
  const tab = (p, t) => p.evaluate(t => { const b = document.querySelector(`#tabs [data-v=${t}]`); if (b.classList.contains('on')) b.click(); document.querySelector(`#tabs [data-v=${t}]`).click(); }, t);
  const all = async (p, tag) => {
    for (const [width, height] of SIZES) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(80);
      for (const t of TABS) { await tab(p, t); if (t === 'focus') for (const v of ['e', 'own']) { await p.evaluate(v => { const b = [...document.querySelectorAll('.ftabs button')]; (v === 'own' ? b[b.length - 1] : b[0]).click(); }, v); await check(p, `focus-${v} @${tag}`, '#panel,#top'); } else await check(p, `${t} @${tag}`, '#panel,#top'); }
      // область из каждого вида отношений: война, союз, договор, просто сосед
      const who = await p.evaluate(() => { const S = game.S, me = S.hum[0], o = {}; for (const r of Sim.alive(S)) if (r !== me) o[Sim.war(S, me, r) ? 'war' : Sim.ally(S, me, r) ? 'ally' : Sim.pact(S, me, r) ? 'pact' : 'free'] = r; return Object.entries(o); });
      for (const [k, r] of who) { await tab(p, 'dip'); await p.evaluate(r => document.querySelector(`#panel [data-a=who][data-v=${r}]`)?.click(), r); await check(p, `one-${k} @${tag}`, '#panel'); }
      // самые полные районы: свой и чужой
      const ds = await p.evaluate(() => { const S = game.S, me = S.hum[0], n = d => S.co.filter(c => c.d === d).length * 3 + Object.keys(S.d[d].b).length, top = f => Object.keys(S.d).filter(f).sort((a, b) => n(b) - n(a))[0]; return [top(d => S.d[d].o === me), top(d => S.d[d].o !== me)].filter(Boolean); });
      for (const d of ds) { const at = await p.evaluate(d => { document.querySelector('#tabs .on')?.click(); const V = game.View; V.st.calm = true; V.focusOn([d], 2); const [x, y] = V.toS(V.cam.x, V.cam.y); for (let r = 0; r < 200; r += 7) for (let a = 0; a < 6.3; a += .5) { const X = x + r * Math.cos(a), Y = y + r * Math.sin(a); if (V.hit(X, Y) === d && !V.stackAt(X, Y) && document.elementFromPoint(X, Y)?.id === 'cv') return [X, Y]; } }, d); if (!at) continue; await p.mouse.click(...at); await check(p, `card @${tag}`, '#card'); await p.evaluate(() => document.querySelector('#card [data-a=unsel]')?.click()); }
    }
  };
  // 1) настоящие партии: советник строит, время идёт, смотрим разделы в разные годы
  const play = async (region, years) => { const p = await open(region); let y0 = 0; for (const y of years) { await p.evaluate(async n => { const S = game.S, me = S.hum[0], R = S.r[me]; R.adv = 1; for (let i = 0; i < n; i++) { Sim.tick(S); if (!R.res) { const k = Object.keys(R.tech).find(k => R.tech[k] < 5); if (k) Sim.cmd(S, me, { t: 'res', k }); } if (!R.foc.cur) { const F = Sim.focusList(me).find(f => !R.foc.done.includes(f.id) && (f.p || []).every(q => R.foc.done.includes(q))); if (F) Sim.cmd(S, me, { t: 'focus', f: F.id }); } for (const e of S.ev.filter(e => e.r === me)) Sim.cmd(S, me, { t: 'event', id: e.id, o: 0 }); for (const o of S.of.filter(o => o.b === me)) Sim.cmd(S, me, { t: 'answer', id: o.id, y: o.t !== 'join' }); if (!R.alive) break; if (i % 60 === 0) await new Promise(r => setTimeout(r)); } Sim.recompute(S); }, Math.round((y - y0) * 365)); y0 = y; await p.evaluate(() => { for (let i = 0; i < 9; i++) document.querySelector('#modal:not([hidden]) :is([data-a=event],[data-a=pickauto],[data-a=ans],[data-a=closem])')?.click(); }); await all(p, `${region} год ${y}`); } await p.close(); };
  // 2) крайний случай: все бонусы сразу, война, полный союз, очереди, огромные числа
  const extreme = async region => { const p = await open(region); await p.evaluate(() => {
    const S = game.S, me = S.hum[0], R = S.r[me], al = Sim.neighbours(S, me).concat(Sim.alive(S)).filter((r, i, a) => r !== me && a.indexOf(r) === i), foe = al[0]; Object.assign(R, { money: 98765, food: 12345, fuel: 12345, metal: 12345, infl: 999, mp: 160 });
    for (const u of ['inf', 'art', 'arm', 'air', 'inf']) Sim.cmd(S, me, { t: 'recruit', u }); let n = 0; for (const b of Object.keys(DATA.buildings)) for (const d of Sim.own(S, me)) if (!Sim.canBuild(S, me, d, b)) { Sim.cmd(S, me, { t: 'build', d, b }); if (n++ > 6) break; }
    for (const x of [al[1], al[2]]) Sim.own(S, x).slice(0, 5).forEach(d => { S.d[d].o = me; }); const u0 = Sim.unitsOf(S, me)[0]; S.u.push({ ...u0, id: 9991, t: 'air', path: [] }, { ...u0, id: 9992, t: 'arm', path: [] });
    const f = al.slice(-9), bl = (id, n, m) => { S.bloc[id] = { id, n, lead: m[0], m }; for (const r of m) S.r[r].bloc = id; }; bl('zz', 'Великая степь и друзья', [me, f[0], f[1]]); bl('y1', 'Западный оборонный союз', f.slice(2, 5)); bl('y2', 'Восточный союз', f.slice(5, 8)); S.r[al[3]].rival = S.r[al[4]].rival = S.r[foe].rival = me;
    S.war[Sim.key(me, foe)] = S.day; R.intel[foe] = S.day + 99; Sim.recompute(S); for (const [i, t] of ['intel', 'propaganda'].entries()) Sim.cmd(S, me, { t: 'op', k: t, b: al[3 + i] });
    R.m = { money: .28, food: .4, fuel: .08, metal: .26, energy: .21, water: .02, sci: .57, infl: .25, mp: .2, att: .38, def: .62, build: .15, happy: 11, eco: 12, trade: .1, spy: .28, share: .12, army: .2, speed: .23, loy: .14, cheap: .12, slot: 1, charm: 10, treaty: 2 }; R.tm = [['energy', .05], ['money', -.15], ['happy', -5], ['build', .2]].map(([k, v], i) => ({ k, v, e: S.day + 188 + i * 180 }));
    for (let i = 0; i < 14; i++) S.log.push({ t: 'Восточно-Казахстанская: готово «Приграничные ярмарки и дороги»', r: i % 2 ? [me] : [], k: 'f', d: S.day }); }); await all(p, `${region} крайний случай`); await p.close(); };
  // 3) все события игры в окне, на самом низком экране
  const events = async () => { const p = await open('trk'); for (const [w, h] of [[1280, 720], [1366, 650]]) { await p.setViewportSize({ width: w, height: h }); const N = await p.evaluate(() => [DATA.events.length, DATA.random.length]); for (const hist of [1, 0]) for (let i = 0; i < N[hist ? 0 : 1]; i++) { const ok = await p.evaluate(([i, h]) => { const S = game.S, me = S.hum[0]; document.querySelector('#modal:not([hidden]) [data-a=event]') && (document.querySelector('#modal').hidden = true); S.of = []; S.ev = [{ id: 1e5 + i, r: me, i, h, d: S.day, x: h ? undefined : Sim.own(S, me)[0], n: h ? undefined : Sim.neighbours(S, me)[0], soft: !h && DATA.random[i].guard ? .5 : 1 }]; document.querySelector('#modes .on').click(); document.querySelector('#top #time .on')?.blur(); window.dispatchEvent(new Event('resize')); return !document.querySelector('#modal').hidden; }, [i, hist]); if (!ok) { found.set('событие не открылось ' + i, hist); continue; } await check(p, `событие ${hist ? 'h' : 'r'}${i}`, '#modal'); } } await p.close(); };
  const jobs = { a: () => play('kyz', [1, 8, 20]), b: () => play('alm', [4]), c: () => play('vko', [4]), x: () => extreme('kyz'), y: () => extreme('trk'), e: events };
  await Promise.all(Object.entries(jobs).filter(([k]) => !only || only.includes(k)).map(async ([k, f]) => { const t = Date.now(); try { await f(); } catch (e) { found.set('сбой ' + k + ': ' + e.message.slice(0, 300), k); } console.log(k, 'готово за', Math.round((Date.now() - t) / 1000), 'с'); }));
  for (const [k, v] of found) console.log(k, '   ', v); console.log(`Проверено экранов: ${seen}, плохих мест: ${found.size}`); await b.close(); process.exit(found.size ? 1 : 0);
})();
