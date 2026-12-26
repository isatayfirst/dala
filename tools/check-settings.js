// Проверка страницы «Настройки»: вёрстка на ноутбуке и телефоне, каждый параметр действует и запоминается, переходы с главной и обратно.
// Запуск: node tools/check-settings.js [папка для снимков] (нужен playwright; сервер поднимает сама). Код выхода 1, если что-то не так.
const { chromium } = require('playwright'), { spawn } = require('child_process'), path = require('path');
const PORT = 3979, URL0 = `http://localhost:${PORT}/`, shots = process.argv[2], bad = [], ok = (v, t) => { if (!v) bad.push(t); };
function look() { // вылезшее из своей рамки или за край экрана
  const out = [], body = document.querySelector('.setup .body'), wide = innerWidth > 860 && innerHeight > 500; if (wide && body.scrollHeight > body.clientHeight + 1) out.push('страница прокручивается'); if (wide) { const r = document.querySelector('.sr').getBoundingClientRect(); if (r.left > innerWidth * .05 || innerWidth - r.right > innerWidth * .05) out.push('таблица не на всю ширину'); }
  for (const e of document.querySelectorAll('.setup .ph *,.opts h3,.sr,.sr *')) { const b = e.getBoundingClientRect(), n = e.textContent.trim().slice(0, 30); if (!b.width) continue; if (b.right > innerWidth + 1 || b.left < -1) out.push(`за краем: ${n}`); if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline') out.push(`не влезло: ${n}`); }
  return out;
}
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT }, stdio: 'ignore' }); await new Promise(f => setTimeout(f, 1000)); const b = await chromium.launch();
  const open = async (n, o, opt) => { const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => bad.push(`ошибка (${n}): ${e.message}`)); await p.addInitScript(v => { if (!localStorage.getItem('dala.opt')) localStorage.setItem('dala.opt', v); }, JSON.stringify(opt)); await p.goto(URL0); await p.waitForSelector('.tile'); await p.waitForTimeout(500); await p.click('[data-m=settings]'); await p.waitForTimeout(1500); return p; };
  const snap = (p, n) => shots ? p.screenshot({ path: `${shots}/${n}.png` }) : 0, touch = { hasTouch: true, isMobile: true };
  try {
    const p = await open('путь', { viewport: { width: 1366, height: 650 } }, { g3d: 0 }), opt = () => p.evaluate(() => JSON.parse(localStorage.getItem('dala.opt'))), snd = () => p.evaluate(() => Sound.settings()), on = q => p.locator(q).getAttribute('class');
    ok(await p.locator('.setup .sr').count() === 10, 'параметров не 10'); for (const t of await p.evaluate(look)) bad.push(`1366: ${t}`); await snap(p, 'l1366');
    await p.locator('[data-s=music]').fill('30'); ok(await p.locator('[data-s=music]+output').textContent() === '30%' && (await snd()).music === .3, 'громкость музыки не изменилась');
    await p.locator('[data-s=music]').press('ArrowRight'); ok((await snd()).music === .31, 'стрелка не двигает ползунок');
    const t0 = await p.evaluate(() => Sound.nowPlaying()); await p.click('[data-m=next]'); await p.waitForTimeout(200); const t1 = await p.evaluate(() => Sound.nowPlaying()); ok(t0 && t1 && t0 !== t1 && (await p.textContent('.opts')).includes(t1), `мелодия не сменилась: ${t0} / ${t1}`);
    await p.click('[data-m=sound][data-v="0"]'); ok((await snd()).muted && await p.locator('[data-s=music]').isDisabled(), 'звук не выключился'); await snap(p, 'bez-zvuka'); await p.click('[data-m=sound][data-v="1"]'); ok(!(await snd()).muted, 'звук не включился');
    await p.click('[data-m=full][data-v="1"]'); await p.waitForTimeout(500); ok(await p.evaluate(() => !!document.fullscreenElement) && /on/.test(await on('[data-m=full][data-v="1"]')), 'полный экран не включился'); await p.click('[data-m=full][data-v="0"]'); await p.waitForTimeout(500); ok(await p.evaluate(() => !document.fullscreenElement) && /on/.test(await on('[data-m=full][data-v="0"]')), 'полный экран не выключился');
    await p.click('[data-k=spd][data-v="4"]'); await p.click('[data-k=stop][data-v="1"]'); await p.click('[data-k=guide][data-v="0"]'); const o = await opt(); ok(o.spd === 4 && o.stop === 1 && o.guide === 0, 'параметры не записались');
    await p.keyboard.press('Escape'); await p.waitForTimeout(250); await snap(p, 'uhod'); await p.waitForFunction(() => document.getElementById('net').className === 'home' && !document.querySelector('.ghost'), null, { timeout: 8000 }).catch(() => bad.push('Esc не вернул на главную'));
    await p.reload(); await p.waitForSelector('.tile'); await p.waitForTimeout(500); await p.click('[data-m=settings]'); await p.waitForTimeout(450); await snap(p, 'prihod'); await p.waitForTimeout(1100); ok(/on/.test(await on('[data-k=spd][data-v="4"]')), 'после перезагрузки скорость не та');
    await p.click('[data-k=anim][data-v="0"]'); ok(await p.evaluate(() => document.documentElement.classList.contains('calm')), 'анимация не выключилась'); await p.click('.setup [data-back]'); await p.click('[data-m=single]'); await p.click('[data-a=play]'); await p.waitForSelector('#time .pl'); await p.waitForTimeout(600);
    ok(await p.locator('#guide').isHidden(), 'первые шаги видны'); await p.keyboard.press('Space'); await p.waitForTimeout(100); ok(/on/.test(await on('#time .sp[data-v="4"]')), 'партия пошла не на той скорости');
    const offer = () => p.evaluate(() => { const S = game.S, me = S.hum[0], a = Object.keys(S.r).find(r => r !== me && S.r[r].alive); S.ev = S.ev.filter(e => e.r !== me); S.of.push({ id: S.oid++, t: 'ally', a, b: me, e: S.day + 90 }); }), runs = () => p.evaluate(() => !document.querySelector('#time .pl').classList.contains('on'));
    await offer(); await p.waitForTimeout(1300); ok(!await runs(), 'время не встало на предложении');
  } catch (e) { bad.push('путь не дошёл до конца: ' + e.message.split('\n').slice(0, 4).join(' ')); }
  await Promise.all([['1280', 1280, 720], ['1024', 1024, 700], ['1536', 1536, 730], ['1920', 1920, 1080], ['phone', 390, 844, touch], ['small', 360, 640, touch], ['side', 844, 390, touch]].map(async ([n, width, height, x]) => { const p = await open(n, { viewport: { width, height }, ...x }, { g3d: 0, anim: 0 }); for (const t of await p.evaluate(look)) bad.push(`${n}: ${t}`); await snap(p, n); await p.close(); }));
  await b.close(); srv.kill(); console.log(bad.length ? [...new Set(bad)].join('\n') : 'Страница «Настройки» в порядке'); process.exit(bad.length ? 1 : 0);
})();
