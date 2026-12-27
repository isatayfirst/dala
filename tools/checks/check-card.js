// Корочка соперника по сети: два профиля с фото, партия вдвоём, отношения с областью друга. Сервер поднимает сама.
// Запуск: node tools/checks/check-card.js [папка для снимков] (нужен playwright). Код выхода 1, если что-то не так.
const { chromium } = require('playwright'), { spawn } = require('child_process'), path = require('path');
const PORT = 3982, URL0 = `http://localhost:${PORT}/`, shots = process.argv[2], bad = [], ok = (v, t) => { if (!v) bad.push(t); };
const SIZES = [[1280, 720], [1366, 650], [1536, 730], [1920, 945], [2560, 1080]];
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '../..', 'server.js')], { env: { ...process.env, PORT }, stdio: 'ignore' }); await new Promise(f => setTimeout(f, 1200)); const b = await chromium.launch();
  const open = async (name, id, col, hue, size = { width: 1536, height: 730 }, o = {}) => {
    const c = await b.newContext({ viewport: size, ...o }), p = await c.newPage(); p.on('pageerror', e => bad.push(`${name}: ${e.message}`));
    await p.goto(URL0); await p.evaluate(([name, id, col, hue]) => {
      const c = document.createElement('canvas'); c.width = 240; c.height = 300; const x = c.getContext('2d'); x.fillStyle = `hsl(${hue} 40% 65%)`; x.fillRect(0, 0, 240, 300); x.fillStyle = '#3a2a20'; x.beginPath(); x.arc(120, 120, 60, 0, 7); x.arc(120, 320, 130, 0, 7); x.fill();
      localStorage.setItem('dala.profiles', JSON.stringify([{ id, token: id.repeat(4), name, col, sign: '', photo: c.toDataURL('image/jpeg', .86), at: '27.12.2026' }]));
      localStorage.setItem('dala.rec.' + id, JSON.stringify([{ g: 'a', r: 'kyz', y: 2026, d: 900, w: 'econ', wr: 'kyz' }, { g: 'b', r: 'akm', y: 2026, d: 90 }])); localStorage.setItem('dala.opt', JSON.stringify({ snd: 0, mus: 0, guide: 0, anim: 0, g3d: 0 }));
    }, [name, id, col, hue]); await p.reload(); await p.waitForTimeout(600); await p.click('[data-m=multi]'); await p.waitForTimeout(1200); return p;
  };
  try {
    const a = await open('Исатай', 'aaaaaaaaaaaa', '#3f6fb5', 210), g = await open('Габи', 'bbbbbbbbbbbb', '#c1443c', 20);
    await a.fill('[data-f=create] input[name=name]', 'Проба'); await a.click('[data-f=create] button'); await a.waitForTimeout(800);
    await g.click('#rooms [data-n=want]'); await g.waitForTimeout(800);
    await a.selectOption('[data-c=pick]', 'trk'); await g.selectOption('[data-c=pick]', 'akt'); await g.click('[data-n=ready]'); await a.waitForTimeout(600); await a.click('[data-n=start]');
    await a.waitForFunction(() => Net.online, null, { timeout: 60000 }); await g.waitForFunction(() => Net.online, null, { timeout: 60000 }); await a.waitForTimeout(1500);
    const see = async (p, r) => { await p.keyboard.press('d'); await p.waitForTimeout(400); await p.click(`#panel [data-a=who][data-v=${r}]`); await p.waitForTimeout(900); };
    await see(a, 'akt'); await see(g, 'trk');
    for (const [p, who, other] of [[a, 'Габи', 'akt'], [g, 'Исатай', 'trk']]) {
      ok(await p.$('#panel .fp img'), `нет фото ${who} в отношениях`); ok((await p.textContent('#panel .cvr') || '').includes(who), `нет имени ${who}`);
      for (const [width, height] of SIZES) {
        await p.setViewportSize({ width, height }); await p.waitForTimeout(400);
        const over = await p.evaluate(() => [...document.querySelectorAll('#panel .bd, #panel section')].filter(e => e.scrollHeight > e.clientHeight + 1).map(e => `${e.className} +${e.scrollHeight - e.clientHeight}`));
        if (over.length) bad.push(`${width}x${height} панель не вмещается: ${over.join(', ')}`);
        if (shots && p === a) await p.screenshot({ path: `${shots}/panel-${width}x${height}.png` });
        await p.click('#panel .fp'); await p.waitForTimeout(500);
        const out = await p.evaluate(() => { const r = document.querySelector('.idc').getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1; }); ok(!out, `${width}x${height}: корочка не влезает`);
        ok(await p.$('.idc .lf .fc img'), 'в раскрытой корочке нет фото'); ok((await p.textContent('.idc .cnts')).replace(/\s/g, '') === '2партии1победа', 'счёт: ' + await p.textContent('.idc .cnts'));
        if (shots && p === a) await p.screenshot({ path: `${shots}/card-${width}x${height}.png` });
        await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.isHidden('#modal'), 'Esc не закрывает корочку');
      }
    }
    // живой игрок в списке: сосед только среди соседей, дальний в своей группе
    for (const [p, r] of [[a, 'akt'], [g, 'trk']]) { const q = await p.evaluate(r => { const L = [...document.querySelectorAll('.rstr > *')], at = L.map((e, i) => e.dataset.v === r ? i : -1).filter(i => i >= 0); let h = ''; for (const e of L.slice(0, at[0] + 1)) if (e.matches('h3')) h = e.textContent; return { n: at.length, h, near: Sim.neighbours(game.S, game.S.me || (r === 'akt' ? 'trk' : 'akt')).includes(r) }; }, r); ok(q.n === 1 && q.h === (q.near ? 'Граничат с нами' : 'Реальные игроки'), `группа живого игрока ${r}: ${JSON.stringify(q)}`); }
    // ИИ: всё как было
    await a.click('#panel [data-a=who][data-v=kos]').catch(() => { }); await a.waitForTimeout(500); ok(!await a.$('#panel .fp'), 'корочка у ИИ');
    // телефон: перезаход того же игрока
    await a.setViewportSize({ width: 390, height: 844 }); await a.reload(); await a.waitForTimeout(800); await a.click('[data-m=multi]'); await a.waitForTimeout(3000); await a.keyboard.press('d'); await a.waitForTimeout(500);
    await a.click('#panel [data-a=who][data-v=akt]'); await a.waitForTimeout(800); if (shots) await a.screenshot({ path: `${shots}/phone-panel.png` }); await a.click('#panel .fp'); await a.waitForTimeout(500); if (shots) await a.screenshot({ path: `${shots}/phone-card.png` });
    // чужому корочку не отдают, лишнее и не-картинку не принимают
    const h = { 'X-Token': 'c'.repeat(48), 'Content-Type': 'application/json' };
    ok(!(await (await fetch(URL0 + 'api/card?k=1', { headers: h })).json()).card, 'корочка видна постороннему');
    await fetch(URL0 + 'api/room/create', { method: 'POST', headers: h, body: JSON.stringify({ me: 'x', name: 'x' }) });
    for (const photo of ['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/jpeg;base64,/9j/"><img src=x>', 'data:image/jpeg;base64,/9j/' + 'A'.repeat(61000)]) ok(!(await (await fetch(URL0 + 'api/card', { method: 'POST', headers: h, body: JSON.stringify({ photo }) })).json()).ok, 'принято плохое фото: ' + photo.slice(0, 40));
  } catch (e) { bad.push(e.message.split('\n').slice(0, 4).join(' | ')); }
  await b.close(); srv.kill(); if (bad.length) { console.log([...new Set(bad)].join('\n')); process.exit(1); } console.log('Корочка соперника в порядке');
})();
